import {
    AgencyNodeDto,
    ClassifiedTrip,
    Coordinate,
    MetricClassifiedTrip,
    SearchType,
    TripClassification,
    TripDto
} from "../../util/interface.utility";
import {
    getTravelMetric,
} from "../../util/helper.utility";
import {RaptorSearchService} from "../raptor/raptorSearch.service";
import {RaptorGraphAdapterService} from "../raptor/raptorGraphAdapter.service";
import {RaptorSyntheticTripBuilder} from "../raptor/raptorSyntheticTripBuilder.service";
import neo4j from "neo4j-driver";
import {getDistance} from "geolib";
import {GeolibInputCoordinates} from "geolib/es/types";
import {DBSummaryService} from "../dbsummary.service";
import {TripRepository} from "../../database_configuration/repository/trip.repository";
import path from "path";
import fsPromises from "fs/promises";

// ── Scoring weights for trip ranking ───────────────────────────────────────────
// Departure closeness is intentionally omitted: we want ALL distinct leg-1
// departure times within the flexibility window so riders see every starting-time
// option.  Trips sharing the same leg-1 trip (same departure) are deduplicated —
// only the best-scored variant is kept.
const TRIP_SCORE_WEIGHTS = {
    LEG1_DURATION: 0.30,   // shorter first-leg ride = better
    TOTAL_TRIP_DURATION: 0.35,   // shorter end-to-end time = better
    ORIGIN_WALK: 0.15,   // no walk best; shorter walk = better
    DESTINATION_WALK: 0.05,   // same logic, lower weight
    TRANSFER_WAIT: 0.10,   // less cumulative transfer waiting = better
    TRANSFER_COUNT: 0.05,   // fewer transfers = better
} as const;

// Set as false to bypass ALL scoring, deduplication, and filtering — every
// candidate trip will be returned as-is.  Useful for debugging.
const ENABLE_SCORING = false;

// Maximum distinct route patterns to keep after scoring.
// ALL leg-1 departure-time variants for each kept pattern are returned.
const MAX_ROUTE_PATTERNS = 10;

// Maximum distinct leg-1 stop combinations (origin→destination node pairs for
// the first leg).  If more unique leg-1 node pairs exist, keep only the best-scored ones.  All departure-time variants for each kept combo are preserved.
const MAX_LEG1_STOP_COMBOS = 3;

// Maximum distinct leg-2 route combinations to keep per leg-1 departure.
// e.g. same leg-1 bus but transferring at different stops / taking different
// second-leg routes.  Primary (direct) trips have no leg-2 so this only
// affects Secondary and Tertiary results.
const MAX_LEG2_COMBOS_PER_LEG1 = 3;

const SHORT_LEG_DURATION_MINUTES = 10;
const SHORT_LEG_DISTANCE_MILES = 0.5;

/**
 * Build a route-pattern key that groups trips following the same physical path
 * but at different departure times.
 *
 * Key components:
 *  - tripClassification  (Primary / Secondary / Tertiary)
 *  - patternIDs          (Neo4j pattern ids — uniquely identify each route)
 *  - riderSelectedAgencyNodes (origin + destination agency node)
 *
 * Using patternIDs ensures that different agencies/routes always produce
 * different pattern groups, while different departure times of the same
 * route share the same group (pattern_id is constant per route).
 */
function buildRoutePatternKey(trip: any, toNum: (v: any) => number): string {
    const classification = trip.tripClassification ?? "Primary";
    const agencyNodes = (trip.riderSelectedAgencyNodes || []).map(toNum).join(",");
    const patterns = (trip.patternIDs || []).map(toNum).join(",");

    return `${classification}|${agencyNodes}|${patterns}`;
}

/**
 * Build a key representing the leg-1 origin→destination node pair.
 * - Origin is always riderSelectedAgencyNodes[0] (rider's selected origin).
 * - Destination depends on trip type:
 *     Primary   → riderSelectedAgencyNodes[1] (direct destination = leg-1 end)
 *     Secondary → transferStops[0] (first transfer point = where leg-1 ends)
 *     Tertiary  → transferStops[0] (same — leg-1 ends at first transfer)
 */
function buildLeg1StopKey(trip: any, toNum: (v: any) => number): string {
    const origin = toNum((trip.riderSelectedAgencyNodes || [])[0]);
    const classification = trip.tripClassification ?? "Primary";
    let destination: number;
    if (classification === "Primary") {
        destination = toNum((trip.riderSelectedAgencyNodes || [])[1]);
    } else {
        // For transfer trips, leg-1 ends at the first transfer stop
        destination = toNum((trip.transferStops || [])[0]);
    }
    return `${origin}->${destination}`;
}

/**
 * Build a key that identifies the leg-2 (and leg-3 for Tertiary) **route**
 * combo — NOT the specific trip instance.  Uses `patternIDs` returned by
 * the Neo4j queries: same route on different departure times shares the
 * same pattern_id, while different agencies/routes have distinct pattern_ids.
 *
 * Key components:
 *   transferStop — where the rider transfers
 *   patternID    — Neo4j pattern_id for leg-2 (and leg-3 for Tertiary)
 *
 * Result:
 *   Primary   → "direct"
 *   Secondary → "transferStop|pattern_leg2"
 *   Tertiary  → "transferStop1|pattern_leg2|transferStop2|pattern_leg3"
 */
function buildLeg2ComboKey(trip: any, toNum: (v: any) => number): string {
    const classification = trip.tripClassification ?? "Primary";
    if (classification === "Primary") return "direct";

    const transfers = (trip.transferStops || []).map(toNum);
    const patterns = (trip.patternIDs || []).map(toNum);

    if (classification === "Secondary") {
        // transfer stop + which route (pattern) serves leg-2
        return `${transfers[0] ?? 0}|P${patterns[1] ?? 0}`;
    }
    // Tertiary: transfer stops + patterns for leg-2 AND leg-3
    return `${transfers[0] ?? 0}|P${patterns[1] ?? 0}|${transfers[1] ?? 0}|P${patterns[2] ?? 0}`;
}

/**
 * Score & rank trips, then deduplicate by leg-1 trip_id so each unique leg-1
 * departure time appears at most once (best scored variant wins).  Finally,
 * group the survivors by route pattern and keep the top MAX_ROUTE_PATTERNS
 * patterns — returning every distinct leg-1 departure time for them.
 *
 * Strategy:
 *  1. Score every trip on route-quality metrics (no departure-time penalty).
 *  2. Deduplicate: for trips sharing the same leg-1 trip_id keep only the
 *     best-scored one (avoids near-identical results that only differ in a
 *     minor transfer point).
 *  3. Group deduplicated trips by route-pattern key.
 *  4. Rank pattern groups by their best member's score.
 *  5. Keep the top MAX_ROUTE_PATTERNS groups.
 *  6. Return ALL remaining trips — one per distinct leg-1 departure time.
 */
function scoreAndRankTrips(trips: any[], _requestedDepartureTime: string, label: string = "All"): any[] {
    if (!ENABLE_SCORING) {
        console.log(`  [Scoring/${label}] SCORING DISABLED — returning all ${trips.length} candidate(s) unfiltered`);
        return trips;
    }

    if (trips.length <= 1) {
        console.log(`  [Scoring/${label}] ${trips.length} candidate(s) — skipping (too few to rank)`);
        return trips;
    }

    const timerLabel = `  [Scoring/${label}] filter time`;
    console.time(timerLabel);

    // ── Helper: Neo4j integer / float → JS number ──────────────────────────
    const n = (v: any): number => {
        if (v == null) return 0;
        if (typeof v === "number") return v;
        if (typeof v.toNumber === "function") return v.toNumber();
        return neo4j.Integer.toNumber(v);
    };

    // ── 1. Extract raw metrics for every trip ──────────────────────────────
    interface TripMetrics {
        leg1Duration: number;       // minutes
        totalDuration: number;      // minutes (departure leg1 → final arrival)
        originWalk: number;         // minutes
        destinationWalk: number;    // minutes
        transferWait: number;       // cumulative transfer wait minutes
        transferCount: number;      // 0 / 1 / 2
    }

    const metrics: TripMetrics[] = trips.map(t => {
        const legTimes: number[] = (t.legTime || []).map(n);
        const walkDurations: number[] = (t.walkDurations || []).map(n);
        const transferTimes: number[] = (t.transferTime || []).map(n);

        const leg1Duration = legTimes[0] ?? 0;
        const totalLegTime = legTimes.reduce((a: number, b: number) => a + b, 0);
        const totalTransferWait = transferTimes.reduce((a: number, b: number) => a + b, 0);
        const totalDuration = totalLegTime + totalTransferWait + walkDurations.reduce((a: number, b: number) => a + b, 0);

        const originWalk = walkDurations[0] ?? 0;
        const destinationWalk = walkDurations[1] ?? 0;

        let transferCount = 0;
        if (t.tripClassification === "Secondary") transferCount = 1;
        else if (t.tripClassification === "Tertiary") transferCount = 2;

        return {
            leg1Duration,
            totalDuration,
            originWalk,
            destinationWalk,
            transferWait: totalTransferWait,
            transferCount
        };
    });

    // ── 2. Min-max normalisation per metric ────────────────────────────────
    const keys: (keyof TripMetrics)[] = [
        "leg1Duration", "totalDuration", "originWalk", "destinationWalk",
        "transferWait", "transferCount"
    ];

    const mins: Record<string, number> = {};
    const maxs: Record<string, number> = {};
    for (const k of keys) {
        const vals = metrics.map(m => m[k]);
        mins[k] = Math.min(...vals);
        maxs[k] = Math.max(...vals);
    }

    const normalise = (val: number, key: string): number => {
        const range = maxs[key] - mins[key];
        if (range === 0) return 0;          // all identical → perfect score
        return (val - mins[key]) / range;   // 0 = best, 1 = worst
    };

    // ── 3. Composite score (lower = better) ────────────────────────────────
    const scored = trips.map((trip, idx) => {
        const m = metrics[idx];
        const score =
            TRIP_SCORE_WEIGHTS.LEG1_DURATION * normalise(m.leg1Duration, "leg1Duration") +
            TRIP_SCORE_WEIGHTS.TOTAL_TRIP_DURATION * normalise(m.totalDuration, "totalDuration") +
            TRIP_SCORE_WEIGHTS.ORIGIN_WALK * normalise(m.originWalk, "originWalk") +
            TRIP_SCORE_WEIGHTS.DESTINATION_WALK * normalise(m.destinationWalk, "destinationWalk") +
            TRIP_SCORE_WEIGHTS.TRANSFER_WAIT * normalise(m.transferWait, "transferWait") +
            TRIP_SCORE_WEIGHTS.TRANSFER_COUNT * normalise(m.transferCount, "transferCount");

        const patternKey = buildRoutePatternKey(trip, n);
        const leg1TripId = n(trip.tripIDs?.[0]);
        return {trip, score, patternKey, leg1TripId};
    });

    // ── 4. Per leg-1 trip_id, keep up to MAX_LEG2_COMBOS_PER_LEG1 different
    //        leg-2 route combos (best scored of each) ───────────────────────
    // Previously this kept only 1 variant per leg-1 trip.  Now we group by
    // leg-2 combo key within each leg-1, rank those subgroups by score, and
    // keep the top N.  Primary (direct) trips have only one "combo" so they
    // are unaffected.
    scored.sort((a, b) => a.score - b.score);  // best first

    // Group: leg1TripId → leg2ComboKey → best entry
    const leg1ToLeg2Groups = new Map<number, Map<string, typeof scored[0]>>();
    const deduplicated: typeof scored = [];
    let dupCount = 0;
    let leg2FilteredCount = 0;

    for (const entry of scored) {
        const leg2Key = buildLeg2ComboKey(entry.trip, n);

        let leg2Map = leg1ToLeg2Groups.get(entry.leg1TripId);
        if (!leg2Map) {
            leg2Map = new Map();
            leg1ToLeg2Groups.set(entry.leg1TripId, leg2Map);
        }

        if (leg2Map.has(leg2Key)) {
            // Same leg-1 + same leg-2 combo already seen with a better score → skip
            dupCount++;
            continue;
        }

        leg2Map.set(leg2Key, entry);
    }

    // For each leg-1, keep top MAX_LEG2_COMBOS_PER_LEG1 leg-2 combos
    for (const [, leg2Map] of leg1ToLeg2Groups) {
        const combos = Array.from(leg2Map.values())
            .sort((a, b) => a.score - b.score);

        const kept = combos.slice(0, MAX_LEG2_COMBOS_PER_LEG1);
        leg2FilteredCount += combos.length - kept.length;
        deduplicated.push(...kept);
    }

    // ── 5. Group deduplicated trips by route pattern ───────────────────────
    const patternGroups = new Map<string, { bestScore: number; trips: typeof scored }>();
    for (const entry of deduplicated) {
        const group = patternGroups.get(entry.patternKey);
        if (group) {
            group.trips.push(entry);
            if (entry.score < group.bestScore) group.bestScore = entry.score;
        } else {
            patternGroups.set(entry.patternKey, {bestScore: entry.score, trips: [entry]});
        }
    }

    // ── 6. Rank pattern groups by best score, keep top MAX_ROUTE_PATTERNS ──
    const rankedGroups = Array.from(patternGroups.entries())
        .sort(([, a], [, b]) => a.bestScore - b.bestScore)
        .slice(0, MAX_ROUTE_PATTERNS);

    // ── 7. Collect ALL trips from kept route-pattern groups ──────────────
    const keptFromPatterns: typeof scored = [];
    const keptPatterns = rankedGroups.length;
    const filteredOutPatterns = patternGroups.size - keptPatterns;

    for (const [, group] of rankedGroups) {
        group.trips.sort((a, b) => a.score - b.score);
        keptFromPatterns.push(...group.trips);
    }

    // ── 8. Limit to at most MAX_LEG1_STOP_COMBOS distinct leg-1 node pairs ─
    // Group by leg-1 origin→destination, rank by best score, keep top 3.
    // All departure-time variants for each kept combo are preserved.
    const leg1StopGroups = new Map<string, { bestScore: number; entries: typeof scored }>();
    for (const entry of keptFromPatterns) {
        const leg1Key = buildLeg1StopKey(entry.trip, n);
        const group = leg1StopGroups.get(leg1Key);
        if (group) {
            group.entries.push(entry);
            if (entry.score < group.bestScore) group.bestScore = entry.score;
        } else {
            leg1StopGroups.set(leg1Key, {bestScore: entry.score, entries: [entry]});
        }
    }

    const rankedLeg1Groups = Array.from(leg1StopGroups.entries())
        .sort(([, a], [, b]) => a.bestScore - b.bestScore)
        .slice(0, MAX_LEG1_STOP_COMBOS);

    const final: any[] = [];
    const keptLeg1Combos = rankedLeg1Groups.length;
    const filteredOutLeg1Combos = leg1StopGroups.size - keptLeg1Combos;

    for (const [, group] of rankedLeg1Groups) {
        group.entries.sort((a, b) => a.score - b.score);
        final.push(...group.entries.map(e => e.trip));
    }

    console.timeEnd(timerLabel);
    console.log(
        `  [Scoring/${label}] ${trips.length} candidates → deduped ${dupCount} exact-dupes` +
        `, kept ${deduplicated.length} (up to ${MAX_LEG2_COMBOS_PER_LEG1} leg-2 combos/leg-1` +
        (leg2FilteredCount > 0 ? `, filtered out ${leg2FilteredCount} excess leg-2 combos` : ``) +
        `)` +
        ` → ${patternGroups.size} patterns, kept top ${keptPatterns}` +
        (filteredOutPatterns > 0 ? `, filtered out ${filteredOutPatterns} patterns` : ``) +
        ` → ${leg1StopGroups.size} leg-1 stop combos, kept top ${keptLeg1Combos}` +
        (filteredOutLeg1Combos > 0 ? `, filtered out ${filteredOutLeg1Combos} combos` : ``) +
        ` → ${final.length} final results`
    );
    for (const [key, group] of rankedGroups) {
        console.log(`     pattern [${key}]: ${group.trips.length} departure time(s), best score ${group.bestScore.toFixed(4)}`);
    }
    for (const [key, group] of rankedLeg1Groups) {
        console.log(`     leg1-combo [${key}]: ${group.entries.length} trip(s), best score ${group.bestScore.toFixed(4)}`);
    }

    return final;
}

const METERS_PER_MILE = 1609.34;

type FilterAuditRow = {
    key: string;
    wasTruncated: boolean;
    searchDepth: string | null;
    odps: number | null;
    tripClassification: string;
    leg1TripId: number | null;
    leg2TripId: number | null;
    leg3TripId: number | null;
    leg1RouteId: number | null;
    leg2RouteId: number | null;
    leg3RouteId: number | null;
    leg1AgencyRouteId: string | null;
    leg2AgencyRouteId: string | null;
    leg3AgencyRouteId: string | null;
    leg1RouteLongName: string | null;
    leg2RouteLongName: string | null;
    leg3RouteLongName: string | null;
    leg1RouteShortName: string | null;
    leg2RouteShortName: string | null;
    leg3RouteShortName: string | null;
    leg1DurationMin: number;
    leg2DurationMin: number;
    leg3DurationMin: number;
    leg1DistanceMiles: number | null;
    leg2DistanceMiles: number | null;
    leg3DistanceMiles: number | null;
    leg1DistanceReason: string;
    leg2DistanceReason: string;
    leg3DistanceReason: string;
    qualityFactor: number | null;
    status: "Accepted" | "Rejected";
    rejectStage: "" | "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7" | "P8";
    notes: string;
    noOfSegments: number;
    segmentCost: number;
    walkCostPerMin: number;
    waitCostPerMin: number;
    originWalkTimeMin: number;
    destinationWalkTimeMin: number;
    transferWalk1TimeMin: number;
    transferWalk2TimeMin: number;
    driveLeg1TimeMin: number;
    driveLeg2TimeMin: number;
    driveLeg3TimeMin: number;
    wait1TimeMin: number;
    wait2TimeMin: number;
    totalWalkTimeMin: number;
    totalDriveTimeMin: number;
    waitTimeMin: number;
    cost: number | null;
};

type FilteringResult = {
    filteredTrips: any[];
    csvBaseFileName: string;
    stageSummary: {
        total: number;
        accepted: number;
        rejectedP1: number;
        rejectedP2: number;
        rejectedP3: number;
        rejectedP4: number;
        rejectedP5: number;
        rejectedP6: number;
        rejectedP7: number;
        rejectedP8: number;
    };
};

type CostBreakdown = {
    noOfSegments: number;
    segmentCost: number;
    walkCostPerMin: number;
    waitCostPerMin: number;
    originWalkTimeMin: number;
    destinationWalkTimeMin: number;
    transferWalk1TimeMin: number;
    transferWalk2TimeMin: number;
    driveLeg1TimeMin: number;
    driveLeg2TimeMin: number;
    driveLeg3TimeMin: number;
    wait1TimeMin: number;
    wait2TimeMin: number;
    totalWalkTimeMin: number;
    totalDriveTimeMin: number;
    waitTimeMin: number;
    cost: number | null;
};

const toNum = (v: any): number => {
    if (v == null) return 0;
    if (typeof v === "number") return v;
    if (typeof v.toNumber === "function") return v.toNumber();
    return neo4j.Integer.toNumber(v);
};

const toNumOrNull = (v: any): number | null => {
    if (v == null) return null;
    return toNum(v);
};

const getLegCount = (trip: any): number => {
    return Array.isArray(trip?.tripIDs) ? trip.tripIDs.length : 0;
};

const getLegDuration = (trip: any, legIndex: number): number => {
    if (!Array.isArray(trip?.legTime)) return 0;
    return toNum(trip.legTime[legIndex] ?? 0);
};

const getLegTripId = (trip: any, legIndex: number): number | null => {
    if (!Array.isArray(trip?.tripIDs)) return null;
    return toNumOrNull(trip.tripIDs[legIndex]);
};

const getLegRouteId = (trip: any, legIndex: number): number | null => {
    if (!Array.isArray(trip?.routeIDs)) return null;
    return toNumOrNull(trip.routeIDs[legIndex]);
};

const getTotalTripDurationMinutes = (trip: any): number => {
    const leg = Array.isArray(trip?.legTime) ? trip.legTime.reduce((acc: number, x: any) => acc + toNum(x), 0) : 0;
    const transfer = Array.isArray(trip?.transferTime) ? trip.transferTime.reduce((acc: number, x: any) => acc + toNum(x), 0) : 0;
    const walk = Array.isArray(trip?.walkDurations) ? trip.walkDurations.reduce((acc: number, x: any) => acc + toNum(x), 0) : 0;
    return leg + transfer + walk;
};

// const getLeg1StartEndTimes = (trip: any): { start: string; end: string } => {
//     const leg1EndRaw = trip?.adjustedArrivalTimes?.[0];
//     const leg1DurationMinutes = getLegDuration(trip, 0);
//
//     if (leg1EndRaw == null) {
//         return { start: "", end: "" };
//     }
//
//     const leg1End = String(leg1EndRaw);
//     const leg1EndMs = Date.parse(leg1End);
//
//     if (Number.isNaN(leg1EndMs)) {
//         return { start: "", end: leg1End };
//     }
//
//     const leg1StartMs = leg1EndMs - Math.round(leg1DurationMinutes * 60 * 1000);
//     const leg1Start = new Date(leg1StartMs).toISOString();
//
//     return { start: leg1Start, end: leg1End };
// };

// const buildDuplicateRouteKey = (trip: any): string => {
//     const leg1RouteId = getLegRouteId(trip, 0);
//     const { start: leg1Start, end: leg1End } = getLeg1StartEndTimes(trip);
//
//     // If timing fields are unavailable, use leg-1 trip id fallback to avoid over-rejecting.
//     if (!leg1Start || !leg1End) {
//         return `fallback::${leg1RouteId ?? ""}::${getLegTripId(trip, 0) ?? ""}`;
//     }
//
//     return `${leg1RouteId ?? ""}::${leg1Start}::${leg1End}`;
// };
//
// const getSecondLegTransferWaitMinutes = (trip: any): number => {
//     if (!Array.isArray(trip?.transferTime)) return Number.POSITIVE_INFINITY;
//     const wait = toNumOrNull(trip.transferTime[1]);
//     if (wait == null) return Number.POSITIVE_INFINITY;
//     return wait;
// };

// ============================================================================
// Advanced filtering helpers (shared by stages P1-P8 of newAdvancedFiltering)
// ============================================================================

type FilterStage = "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7" | "P8";
type FilterStatus = "Accepted" | "Rejected";
type TripClassificationLabel = "Primary" | "Secondary" | "Tertiary";

type FilteringState = {
    graphTrips: any[];
    tripKeys: string[];
    statusByIndex: FilterStatus[];
    rejectStageByIndex: Array<"" | FilterStage>;
    notesByIndex: string[];
};

const PER_LEG_ARRAY_FIELDS: readonly string[] = [
    "tripIDs",
    "routeIDs",
    "legTime",
    "patternIDs",
    "legRiderDepartureDates",
    "tripDates",
    "adjustedArrivalTimes",
    "addedDelay"
];

const classifyByLegCount = (legCount: number): TripClassificationLabel =>
    legCount <= 1 ? "Primary" : legCount === 2 ? "Secondary" : "Tertiary";

const buildRouteIdentityKey = (trip: any): string => {
    const joinIds = (arr: any[]): string =>
        arr.map((id: any) => String(toNumOrNull(id) ?? "")).join("|");

    if (Array.isArray(trip?.routeIDs) && trip.routeIDs.length > 0) {
        const key = joinIds(trip.routeIDs);
        if (key.replace(/\|/g, "").length > 0) return `route:${key}`;
    }
    if (Array.isArray(trip?.tripIDs) && trip.tripIDs.length > 0) {
        const key = joinIds(trip.tripIDs);
        if (key.replace(/\|/g, "").length > 0) return `trip:${key}`;
    }
    return "unknown";
};

const getTripQualityFactor = (trip: any, riderDirectDurationMinutes: number): number | null => {
    const raw = toNumOrNull(trip?.timeQuality);
    if (raw != null) return parseFloat(raw.toFixed(4));
    if (riderDirectDurationMinutes > 0) {
        return parseFloat((getTotalTripDurationMinutes(trip) / riderDirectDurationMinutes).toFixed(4));
    }
    return null;
};

const removeLegFromTripInPlace = (
    trip: any,
    legIndex: number,
    riderDirectDurationMinutes: number
): boolean => {
    const legCount = getLegCount(trip);
    if (legCount < 2 || legIndex < 0 || legIndex >= legCount) return false;

    for (const field of PER_LEG_ARRAY_FIELDS) {
        if (Array.isArray(trip?.[field])) trip[field].splice(legIndex, 1);
    }
    if (Array.isArray(trip?.stopRanks)) {
        trip.stopRanks.splice(legIndex * 2, 2);
    }
    if (Array.isArray(trip?.transferStops) && trip.transferStops.length > 0) {
        trip.transferStops.splice(legIndex === 0 ? 0 : legIndex - 1, 1);
    }
    if (Array.isArray(trip?.transferTime) && trip.transferTime.length > 1) {
        const waitIndex = legIndex === 0 ? 1 : legIndex;
        if (waitIndex >= 1 && waitIndex < trip.transferTime.length) {
            trip.transferTime.splice(waitIndex, 1);
        }
    }

    trip.tripClassification = classifyByLegCount(getLegCount(trip));
    if (riderDirectDurationMinutes > 0) {
        trip.timeQuality = parseFloat(
            (getTotalTripDurationMinutes(trip) / riderDirectDurationMinutes).toFixed(4)
        );
    }
    return true;
};

type MutableTruncationFlags = {
    _wasTruncated?: boolean;
    _truncatedFirstLeg?: boolean;
    _truncatedLastLeg?: boolean;
};

const rejectTripIn = (
    state: FilteringState,
    index: number,
    stage: FilterStage,
    note: string
): void => {
    state.statusByIndex[index] = "Rejected";
    state.rejectStageByIndex[index] = stage;
    state.notesByIndex[index] = note;
};

const isAcceptedIn = (state: FilteringState, index: number): boolean =>
    state.statusByIndex[index] === "Accepted";

const countLegTripIdsAt = (graphTrips: any[], legIndex: number): Map<number, number> => {
    const counts = new Map<number, number>();
    for (const trip of graphTrips) {
        const id = getLegTripId(trip, legIndex);
        if (id != null) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
};

interface NodeResult {
    smallestDistanceNode: AgencyNodeDto;
    smallestDistance: number;
}

export class RiderDriverRouteMatchingStrategy {
    private readonly finalClassifiedTrips: Array<ClassifiedTrip>;

    private tripRepository: TripRepository;
    private readonly raptorSearchService: RaptorSearchService;
    private readonly raptorSyntheticTripBuilder: RaptorSyntheticTripBuilder;

    private readonly tripNodeCumDistanceByRankCache: WeakMap<TripDto, Map<number, number | null>>;

    constructor() {
        this.finalClassifiedTrips = [];
        this.tripRepository = new TripRepository();
        this.raptorSearchService = new RaptorSearchService();
        this.raptorSyntheticTripBuilder = new RaptorSyntheticTripBuilder();
        this.tripNodeCumDistanceByRankCache = new WeakMap();
    }

    /**
     * Main method to get rider-driver trips with cleaner node handling
     */
    async getRiderDriverTrips(
        originCoordinates: Coordinate, destinationCoordinates: Coordinate,
        _riderOriginAddress: string, _riderDestinationAddress: string,
        departureDateTime: string, departureFlexibility: number, _sessionToken: string | undefined,
        _requestType: string, outputLog: string, _searchDepth: string,
        originSearchBasis: SearchType,
        destinationSearchBasis: SearchType,
        originNodeId: number | null = null, destinationNodeId: number | null = null
    ): Promise<MetricClassifiedTrip> {
        let nodeSearchTime: any = new Date().getTime();

        // Raptor-style: 3 nearest GTFS stops per side (no primary/hub/station depth matrix).
        const originStops = await this.raptorSearchService.findNearestStations(originCoordinates, 3, originNodeId == null);
        const destinationStops = await this.raptorSearchService.findNearestStations(destinationCoordinates, 3, destinationNodeId == null);

        if (!originStops.length) {
            throw new Error("Unable to find GTFS stops near the origin address");
        }
        if (!destinationStops.length) {
            throw new Error("Unable to find GTFS stops near the destination address");
        }

        const nearestOrigin = await this.raptorSearchService.buildNodeResultFromNearestStop(
            originStops[0], originNodeId
        );
        const nearestDestination = await this.raptorSearchService.buildNodeResultFromNearestStop(
            destinationStops[0], destinationNodeId
        );

        console.log("Trip Search Request (Raptor nearest stations):", {
            originSearchBasis: SearchType[originSearchBasis] ?? "Address",
            destinationSearchBasis: SearchType[destinationSearchBasis] ?? "Address",
            originStops: originStops.map(s => s.stop_id),
            destinationStops: destinationStops.map(s => s.stop_id),
            nearestOriginWalkM: originStops[0]?.distance_m,
            nearestDestWalkM: destinationStops[0]?.distance_m,
        });

        outputLog = outputLog.concat(
            `\nRaptor station matrix: ${originStops.length} origin × ${destinationStops.length} destination GTFS stops`
        );
        outputLog = outputLog.concat(`\nOrigin stops: ${originStops.map(s => `${s.stop_id} (${Math.round(s.distance_m)}m)`).join(", ")}`);
        outputLog = outputLog.concat(`\nDestination stops: ${destinationStops.map(s => `${s.stop_id} (${Math.round(s.distance_m)}m)`).join(", ")}`);
        outputLog = this.buildNearestStationLog(
            outputLog,
            departureDateTime,
            departureFlexibility,
            _riderOriginAddress,
            _riderDestinationAddress,
            nearestOrigin,
            nearestDestination
        );

        // Validate minimum distance between origin and destination
        if (
            this.isDistanceTooSmall(nearestOrigin.smallestDistanceNode, nearestDestination.smallestDistanceNode)
        ) {
            outputLog = outputLog.concat(`\nThe origin and destination stops are within 100m radius. This is not a valid distance\n`);
            return {
                classifiedTrips: [],
                riderTripDirectDuration: 0,
                riderTripDirectDistance: 0,
                originNode: nearestOrigin.smallestDistanceNode,
                destinationNode: nearestDestination.smallestDistanceNode,
                auxiliaryOriginStationNode: null,
                auxiliaryDestinationStationNode: null,
                auxiliaryOriginHubNode: null,
                auxiliaryDestinationHubNode: null,
                nodeSearchTime: 0,
                graphSearchTime: 0,
                dbTime: 0,
                outputLog
            };
        }

        nodeSearchTime = ((new Date().getTime()) - nodeSearchTime) / 1000;

        const {riderRouteDirectDistance, riderRouteDirectDuration, updatedOutputLog} = await this.calculateDirectRoute(
            nearestOrigin.smallestDistanceNode,
            nearestDestination.smallestDistanceNode,
            outputLog
        );

        const {
            graphSearchTime,
            dbTime,
            finalOutputLog,
            filteringCsvFileName,
            filterStageSummary,
            searchDepthExecutionSummary
        } = await this.performTripSearch(
            nearestOrigin,
            nearestDestination,
            departureDateTime,
            departureFlexibility,
            updatedOutputLog,
            _searchDepth,
            _requestType,
            riderRouteDirectDuration,
            {
                originCoordinates,
                destinationCoordinates,
                useOriginAddressWalk: originNodeId == null,
                useDestinationAddressWalk: destinationNodeId == null,
            }
        );

        return {
            classifiedTrips: this.finalClassifiedTrips,
            riderTripDirectDuration: riderRouteDirectDuration,
            riderTripDirectDistance: riderRouteDirectDistance,
            originNode: nearestOrigin.smallestDistanceNode,
            destinationNode: nearestDestination.smallestDistanceNode,
            auxiliaryOriginStationNode: null,
            auxiliaryDestinationStationNode: null,
            auxiliaryOriginHubNode: null,
            auxiliaryDestinationHubNode: null,
            nodeSearchTime,
            graphSearchTime,
            dbTime,
            outputLog: finalOutputLog,
            filteringCsvFileName,
            filterStageSummary,
            searchDepthExecutionSummary,
        };
    }

    /** Log nearest GTFS stops selected for address search (Raptor-style). */
    private buildNearestStationLog(
        outputLog: string,
        departureDateTime: string,
        departureFlexibility: number,
        riderOriginAddress: string,
        riderDestinationAddress: string,
        originNode: NodeResult,
        destinationNode: NodeResult,
    ): string {
        let log = outputLog;

        log = log.concat(`\nDeparture Time: ${departureDateTime}`);
        log = log.concat(`\nDeparture Flexibility: ${departureFlexibility}`);
        log = log.concat(`\n\nOrigin Address: ${riderOriginAddress}`);
        log = log.concat(`\nDestination Address: ${riderDestinationAddress}`);
        log = log.concat(`\n\nNearest origin stop: ${originNode.smallestDistanceNode.agencyNodeName} (${Math.round(originNode.smallestDistance * 1609.34)}m walk)`);
        log = log.concat(`\nNearest destination stop: ${destinationNode.smallestDistanceNode.agencyNodeName} (${Math.round(destinationNode.smallestDistance * 1609.34)}m walk)`);
        log = log.concat(`\nOrigin stop node id: ${originNode.smallestDistanceNode.id}`);
        log = log.concat(`\nDestination stop node id: ${destinationNode.smallestDistanceNode.id}`);

        return log;
    }

    /**
     * Helper method to check if distance between nodes is too small
     */
    private isDistanceTooSmall(originNode: AgencyNodeDto, destinationNode: AgencyNodeDto): boolean {
        return getDistance(
            {
                latitude: originNode.latitude,
                longitude: originNode.longitude
            } as GeolibInputCoordinates,
            {
                latitude: destinationNode.latitude,
                longitude: destinationNode.longitude
            } as GeolibInputCoordinates,
        ) < 100;
    }

    /**
     * Helper method to calculate direct route information
     */
    private async calculateDirectRoute(
        originNode: AgencyNodeDto,
        destinationNode: AgencyNodeDto,
        outputLog: string
    ): Promise<{
        riderRouteDirectDistance: number,
        riderRouteDirectDuration: number,
        updatedOutputLog: string
    }> {
        const directDistanceDuration = await getTravelMetric({
            origin: {longitude: originNode.longitude!, latitude: originNode.latitude!},
            destination: {longitude: destinationNode.longitude!, latitude: destinationNode.latitude!},
            mode: "car",
            provider: "osrm",
            snap: true,
            fallbackPolicy: "crow",
        });

        const riderRouteDirectDistance = parseFloat(((directDistanceDuration.distanceMeters ?? 0) / 1609.34).toFixed(1));
        const riderRouteDirectDuration = Math.round((directDistanceDuration.durationSeconds ?? 0) / 60);

        const updatedOutputLog = outputLog.concat(`\n\nDirect distance: ${riderRouteDirectDistance} mile(s). Direct duration: ${riderRouteDirectDuration} minute(s)\n`);

        return {
            riderRouteDirectDistance,
            riderRouteDirectDuration,
            updatedOutputLog
        };
    }

    private getLegDistanceInfoFromDb(
        trip: any,
        legIndex: number,
        dbTripsById: Record<number, TripDto>
    ): {
        miles: number | null;
        reason: string;
    } {
        const tripId = getLegTripId(trip, legIndex);
        if (tripId == null) {
            return {miles: null, reason: "missing_trip_id"};
        }

        const rankStart = toNumOrNull(trip?.stopRanks?.[legIndex * 2]);
        const rankEnd = toNumOrNull(trip?.stopRanks?.[(legIndex * 2) + 1]);
        if (rankStart == null || rankEnd == null) {
            return {miles: null, reason: "missing_stop_ranks"};
        }

        const dbTrip = dbTripsById[tripId];
        if (!dbTrip) {
            return {miles: null, reason: "trip_not_found_in_postgres"};
        }
        if (!dbTrip.tripNodes?.length) {
            return {miles: null, reason: "trip_nodes_missing"};
        }

        const rankStartNum = Number(rankStart);
        const rankEndNum = Number(rankEnd);

        const byRank = this.getTripNodeCumDistanceByRank(dbTrip);
        const fromCumDistance = byRank.get(rankStartNum);

        if (fromCumDistance == null) {
            return {miles: null, reason: "start_rank_cum_distance_missing"};
        }

        // stopRanks can occasionally carry an exclusive end rank; fallback to end-1.
        let toCumDistance = byRank.get(rankEndNum);
        if (toCumDistance == null && rankEndNum > rankStartNum) {
            toCumDistance = byRank.get(rankEndNum - 1) ?? null;
        }

        if (toCumDistance == null) {
            return {miles: null, reason: "end_rank_cum_distance_missing"};
        }

        const deltaMiles = Math.max(0, Number(toCumDistance) - Number(fromCumDistance));
        return {miles: deltaMiles, reason: "ok"};
    }

    private getTripNodeCumDistanceByRank(dbTrip: TripDto): Map<number, number | null> {
        const cached = this.tripNodeCumDistanceByRankCache.get(dbTrip);
        if (cached) return cached;

        const byRank = new Map<number, number | null>();
        for (const node of dbTrip.tripNodes ?? []) {
            const rank = Number(node?.rank);
            if (!Number.isFinite(rank)) continue;

            const cumDistance = node?.cumDistance;
            byRank.set(
                rank,
                cumDistance == null ? null : Number(cumDistance),
            );
        }

        this.tripNodeCumDistanceByRankCache.set(dbTrip, byRank);
        return byRank;
    }

    private getLegDistanceMilesFromDb(
        trip: any,
        legIndex: number,
        dbTripsById: Record<number, TripDto>
    ): number | null {
        return this.getLegDistanceInfoFromDb(trip, legIndex, dbTripsById).miles;
    }

    private getLegRouteMetadataFromDb(
        trip: any,
        legIndex: number,
        dbTripsById: Record<number, TripDto>
    ): {
        agencyRouteId: string | null;
        routeLongName: string | null;
        routeShortName: string | null;
    } {
        const tripId = getLegTripId(trip, legIndex);
        if (tripId == null) {
            return {
                agencyRouteId: null,
                routeLongName: null,
                routeShortName: null,
            };
        }

        const dbTrip = dbTripsById[tripId];
        const agencyRouteId = dbTrip?.route?.routeId;
        const routeLongName = dbTrip?.route?.routeLongName;
        const routeShortName = dbTrip?.route?.routeShortName;

        return {
            agencyRouteId: agencyRouteId == null ? null : String(agencyRouteId),
            routeLongName: routeLongName == null ? null : String(routeLongName),
            routeShortName: routeShortName == null ? null : String(routeShortName),
        };
    }

    private buildFilteringCsv(auditRows: FilterAuditRow[]): string {
        const csvEscape = (val: string | number | boolean | null | undefined) => {
            const str = val == null ? "-" : String(val);
            if (str.includes(",") || str.includes('"') || str.includes("\n")) {
                return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
        };

        const header = [
            "TripKey",
            "WasTruncated",
            "searchdepth",
            "odps",
            "TripClassification",
            "Leg1TripId", "Leg1RouteId", "Leg1AgencyRouteId", "Leg1RouteLongName", "Leg1RouteShortName", "Leg1DurationMin", "Leg1DistanceMiles", "Leg1DistanceReason",
            "Leg2TripId", "Leg2RouteId", "Leg2AgencyRouteId", "Leg2RouteLongName", "Leg2RouteShortName", "Leg2DurationMin", "Leg2DistanceMiles", "Leg2DistanceReason",
            "Leg3TripId", "Leg3RouteId", "Leg3AgencyRouteId", "Leg3RouteLongName", "Leg3RouteShortName", "Leg3DurationMin", "Leg3DistanceMiles", "Leg3DistanceReason",
            "QualityFactor",
            "Status", "RejectStage", "Notes",
            "NoOfSegments", "SegmentCost", "WalkCostPerMin", "WaitCostPerMin",
            "OriginWalkTimeMin", "DestinationWalkTimeMin", "TransferWalk1TimeMin", "TransferWalk2TimeMin",
            "DriveLeg1TimeMin", "DriveLeg2TimeMin", "DriveLeg3TimeMin",
            "Wait1TimeMin", "Wait2TimeMin",
            "TotalWalkTimeMin", "TotalDriveTimeMin", "WaitTimeMin",
            "Cost"
        ].join(",");

        const rows = auditRows.map(row => {
            return [
                row.key,
                row.wasTruncated,
                row.searchDepth,
                row.odps,
                row.tripClassification,
                row.leg1TripId, row.leg1RouteId, row.leg1AgencyRouteId, row.leg1RouteLongName, row.leg1RouteShortName, row.leg1DurationMin, row.leg1DistanceMiles, row.leg1DistanceReason,
                row.leg2TripId, row.leg2RouteId, row.leg2AgencyRouteId, row.leg2RouteLongName, row.leg2RouteShortName, row.leg2DurationMin, row.leg2DistanceMiles, row.leg2DistanceReason,
                row.leg3TripId, row.leg3RouteId, row.leg3AgencyRouteId, row.leg3RouteLongName, row.leg3RouteShortName, row.leg3DurationMin, row.leg3DistanceMiles, row.leg3DistanceReason,
                row.qualityFactor,
                row.status, row.rejectStage, row.notes,
                row.noOfSegments, row.segmentCost, row.walkCostPerMin, row.waitCostPerMin,
                row.originWalkTimeMin, row.destinationWalkTimeMin, row.transferWalk1TimeMin, row.transferWalk2TimeMin,
                row.driveLeg1TimeMin, row.driveLeg2TimeMin, row.driveLeg3TimeMin,
                row.wait1TimeMin, row.wait2TimeMin,
                row.totalWalkTimeMin, row.totalDriveTimeMin, row.waitTimeMin,
                row.cost
            ].map(csvEscape).join(",");
        });

        return `${header}\n${rows.join("\n")}\n`;
    }

    /**
     * Thin orchestrator for the multi-stage advanced filter.
     * Each stage is isolated in its own small method that mutates a shared state.
     */
    private async newAdvancedFiltering(
        graphTrips: any[],
        dbTripsById: Record<number, TripDto>,
        riderDirectDurationMinutes: number,
        afterP3P4Transform?: (state: FilteringState) => Promise<void>
    ): Promise<FilteringResult> {
        const state = this.initFilteringState(graphTrips);
        const dbSummaryService = new DBSummaryService();
        const timeQualityThreshold: number = (await dbSummaryService.getTimeQualityThreshold()).data.timeQualityThreshold;
        const maxLowestCostMatchingResults: number =
            (await dbSummaryService.getMaxLowestCostMatchingResults()).data.maxLowestCostMatchingResults;

        this.applyP1RejectShortDuplicatedLeg1(state);
        this.applyP2RejectShortDuplicatedLeg2(state);
        const transformedP3 = this.applyP3TruncateShortFirstLeg(state, dbTripsById, riderDirectDurationMinutes);
        const transformedP4 = this.applyP4TruncateShortLastLeg(state, dbTripsById, riderDirectDurationMinutes);
        if (afterP3P4Transform) {
            await afterP3P4Transform(state);
        }
        this.applyP5RouteIdentityDedup(state, riderDirectDurationMinutes);
        this.applyP6QualityThresholdWithRetries(state, riderDirectDurationMinutes, timeQualityThreshold);
        this.applyP7EnhanceTertiaryBalance(state, dbTripsById);
        this.applyP8MaxLowestCostMatchingResults(state, maxLowestCostMatchingResults);

        const filteredTrips = graphTrips.filter((_, i) => state.statusByIndex[i] === "Accepted");
        const stageSummary = this.summarizeFilterStages(state, filteredTrips.length, transformedP3, transformedP4);
        const auditRows = this.buildFilterAuditRows(state, dbTripsById, riderDirectDurationMinutes);
        const csvBaseFileName = await this.writeFilteringCsv(auditRows);
        this.logFilterStageSummary(stageSummary);

        return {filteredTrips, csvBaseFileName, stageSummary};
    }

    private applyP6QualityThresholdWithRetries(
        state: FilteringState,
        riderDirectDurationMinutes: number,
        baseTimeQualityThreshold: number
    ): void {
        console.log(`[ADV_FILTER][P6] Starting multi-pass quality filtering with base threshold=${baseTimeQualityThreshold.toFixed(2)}`);

        const baseStatusByIndex = [...state.statusByIndex];
        const baseRejectStageByIndex = [...state.rejectStageByIndex];
        const baseNotesByIndex = [...state.notesByIndex];

        let finalThreshold = baseTimeQualityThreshold;
        let finalAcceptedCount = 0;

        for (let attempt = 0; attempt < 5; attempt++) {
            const threshold = parseFloat((baseTimeQualityThreshold + (attempt * 0.25)).toFixed(2));
            finalThreshold = threshold;

            // Reset to the post-P5 baseline before each P6 pass.
            state.statusByIndex = [...baseStatusByIndex];
            state.rejectStageByIndex = [...baseRejectStageByIndex];
            state.notesByIndex = [...baseNotesByIndex];

            this.applyP6QualityThreshold(state, riderDirectDurationMinutes, threshold);

            let acceptedCount = 0;
            for (let i = 0; i < state.graphTrips.length; i++) {
                if (isAcceptedIn(state, i)) acceptedCount++;
            }
            finalAcceptedCount = acceptedCount;

            console.log(`[ADV_FILTER][P6] pass=${attempt + 1}/5 threshold=${threshold.toFixed(2)} accepted=${acceptedCount}`);

            if (acceptedCount >= 5) {
                console.log(`[ADV_FILTER][P6] stopping early at threshold=${threshold.toFixed(2)} (accepted=${acceptedCount})`);
                break;
            }
        }

        console.log(`[ADV_FILTER][P6] completed with threshold=${finalThreshold.toFixed(2)} finalAccepted=${finalAcceptedCount}`);
    }

    /**
     * P7: for accepted tertiary options sharing the same leg-3 trip id,
     * keep only top balanced options using leg1+leg2 distance.
     */
    private applyP7EnhanceTertiaryBalance(
        state: FilteringState,
        dbTripsById: Record<number, TripDto>
    ): void {
        const byLeg3TripId = new Map<number, number[]>();

        for (let i = 0; i < state.graphTrips.length; i++) {
            if (!isAcceptedIn(state, i)) continue;
            const trip = state.graphTrips[i];
            if (String(trip.tripClassification || "Primary") !== "Tertiary") continue;

            const leg3TripId = getLegTripId(trip, 2);
            if (leg3TripId == null) continue;

            const group = byLeg3TripId.get(leg3TripId);
            if (group) group.push(i);
            else byLeg3TripId.set(leg3TripId, [i]);
        }

        const keepPerLeg3 = 3;
        for (const [leg3TripId, indexes] of byLeg3TripId) {
            if (indexes.length <= keepPerLeg3) continue;

            const ranked = indexes
                .map((idx) => {
                    const trip = state.graphTrips[idx];
                    const leg1Distance = this.getLegDistanceMilesFromDb(trip, 0, dbTripsById) ?? 0;
                    const leg2Distance = this.getLegDistanceMilesFromDb(trip, 1, dbTripsById) ?? 0;
                    const earlyLegDistance = leg1Distance + leg2Distance;
                    const earlyLegDuration = getLegDuration(trip, 0) + getLegDuration(trip, 1);
                    return {idx, earlyLegDistance, earlyLegDuration};
                })
                .sort((a, b) =>
                    b.earlyLegDistance - a.earlyLegDistance ||
                    b.earlyLegDuration - a.earlyLegDuration
                );

            const keep = new Set(ranked.slice(0, keepPerLeg3).map((r) => r.idx));
            let rejectedCount = 0;
            for (const idx of indexes) {
                if (keep.has(idx)) continue;
                rejectTripIn(
                    state,
                    idx,
                    "P7",
                    `P7: same leg3 trip (${leg3TripId}), kept top ${keepPerLeg3} by leg1+leg2 distance`
                );
                rejectedCount++;
            }

            if (rejectedCount > 0) {
                console.log(`[ADV_FILTER][P7] leg3TripId=${leg3TripId} total=${indexes.length} kept=${keepPerLeg3} rejected=${rejectedCount}`);
            }
        }
    }

    /**
     * P8: after P1–P7, keep at most `maxLowestCostMatchingResults` accepted options
     * with lowest route cost (mixed classifications). 0 = disabled (no cap).
     */
    private applyP8MaxLowestCostMatchingResults(
        state: FilteringState,
        maxLowestCostMatchingResults: number
    ): void {
        if (!Number.isFinite(maxLowestCostMatchingResults) || maxLowestCostMatchingResults <= 0) {
            return;
        }

        const acceptedIndexes: number[] = [];
        for (let i = 0; i < state.graphTrips.length; i++) {
            if (isAcceptedIn(state, i)) acceptedIndexes.push(i);
        }
        if (acceptedIndexes.length <= maxLowestCostMatchingResults) {
            return;
        }

        const ranked = acceptedIndexes.map((idx) => {
            const cost = this.computeRouteOptionCost(state.graphTrips[idx]).cost;
            const sortCost = cost == null ? Number.POSITIVE_INFINITY : cost;
            return {idx, sortCost};
        });
        ranked.sort((a, b) => (a.sortCost !== b.sortCost ? a.sortCost - b.sortCost : a.idx - b.idx));

        const keep = new Set(ranked.slice(0, maxLowestCostMatchingResults).map(r => r.idx));
        let rejectedCount = 0;
        for (const idx of acceptedIndexes) {
            if (keep.has(idx)) continue;
            rejectTripIn(
                state,
                idx,
                "P8",
                `P8: exceeded max lowest-cost matching results (limit=${maxLowestCostMatchingResults}), kept top ${maxLowestCostMatchingResults} by route cost`
            );
            rejectedCount++;
        }
        if (rejectedCount > 0) {
            console.log(
                `[ADV_FILTER][P8] cap=${maxLowestCostMatchingResults} acceptedBefore=${acceptedIndexes.length} rejected=${rejectedCount}`
            );
        }
    }

    private initFilteringState(graphTrips: any[]): FilteringState {
        const now = Date.now();
        const tripKeys = graphTrips.map((_, idx) => `${now}-${idx}`);
        graphTrips.forEach((t, idx) => {
            t.tripKey = tripKeys[idx];
            t._wasTruncated = false;
        });
        return {
            graphTrips,
            tripKeys,
            statusByIndex: graphTrips.map(() => "Accepted"),
            rejectStageByIndex: graphTrips.map(() => ""),
            notesByIndex: graphTrips.map(() => "")
        };
    }

    /**
     * P1: reject an option whose short (<10 min) leg-1 is redundant -
     * its leg-2 trip also appears as some other option's leg-1.
     */
    private applyP1RejectShortDuplicatedLeg1(state: FilteringState): void {
        const leg1Counts = countLegTripIdsAt(state.graphTrips, 0);

        for (let i = 0; i < state.graphTrips.length; i++) {
            if (!isAcceptedIn(state, i)) continue;
            const trip = state.graphTrips[i];
            if (getLegCount(trip) < 2) continue;

            const leg1Id = getLegTripId(trip, 0);
            const leg2Id = getLegTripId(trip, 1);
            if (leg1Id == null || leg2Id == null) continue;
            if (getLegDuration(trip, 0) >= SHORT_LEG_DURATION_MINUTES) continue;

            const leg2Count = leg1Counts.get(leg2Id) ?? 0;
            if (leg2Count === 0) continue;
            if (leg2Id === leg1Id && leg2Count <= 1) continue;

            rejectTripIn(state, i, "P1", "P1: short leg1 duplicated as another option leg1");
        }
    }

    /** P2: mirror of P1 for leg-2/leg-3 on 3-leg trips. */
    private applyP2RejectShortDuplicatedLeg2(state: FilteringState): void {
        const leg2Counts = countLegTripIdsAt(state.graphTrips, 1);

        for (let i = 0; i < state.graphTrips.length; i++) {
            if (!isAcceptedIn(state, i)) continue;
            const trip = state.graphTrips[i];
            if (getLegCount(trip) < 3) continue;

            const leg2Id = getLegTripId(trip, 1);
            const leg3Id = getLegTripId(trip, 2);
            if (leg2Id == null || leg3Id == null) continue;
            if (getLegDuration(trip, 1) >= SHORT_LEG_DURATION_MINUTES) continue;

            const leg3Count = leg2Counts.get(leg3Id) ?? 0;
            if (leg3Count === 0) continue;
            if (leg3Id === leg2Id && leg3Count <= 1) continue;

            rejectTripIn(state, i, "P2", "P2: short leg2 duplicated as another option leg2");
        }
    }

    /**
     * Generic short + near leg truncation used by P3 (first leg) and P4 (last leg).
     * Returns true when the trip was mutated.
     */
    private tryTruncateShortNearLeg(
        state: FilteringState,
        dbTripsById: Record<number, TripDto>,
        riderDirectDurationMinutes: number,
        tripIndex: number,
        legIndex: number,
        stage: "P3" | "P4",
        note: string
    ): boolean {
        const trip = state.graphTrips[tripIndex];
        if (getLegDuration(trip, legIndex) >= SHORT_LEG_DURATION_MINUTES) return false;

        const distanceMiles = this.getLegDistanceMilesFromDb(trip, legIndex, dbTripsById);
        if (distanceMiles == null || distanceMiles >= SHORT_LEG_DISTANCE_MILES) return false;

        const beforeLegs = getLegCount(trip);
        const beforeClass = String(trip.tripClassification || "Primary");
        if (!removeLegFromTripInPlace(trip, legIndex, riderDirectDurationMinutes)) return false;

        const flags = trip as MutableTruncationFlags;
        flags._wasTruncated = true;
        if (legIndex === 0) flags._truncatedFirstLeg = true;
        if (legIndex === beforeLegs - 1) flags._truncatedLastLeg = true;
        state.notesByIndex[tripIndex] = note;
        console.log(
            `[ADV_FILTER][${stage}][TRANSFORM] idx=${tripIndex} removedLeg=${legIndex + 1} ` +
            `legs:${beforeLegs}->${getLegCount(trip)} class:${beforeClass}->${String(trip.tripClassification || "Primary")}`
        );
        return true;
    }

    /** P3: truncate the (short + near) first leg of 2+-leg trips. Does not reject. */
    private applyP3TruncateShortFirstLeg(
        state: FilteringState,
        dbTripsById: Record<number, TripDto>,
        riderDirectDurationMinutes: number
    ): number {
        let transformed = 0;
        for (let i = 0; i < state.graphTrips.length; i++) {
            if (!isAcceptedIn(state, i)) continue;
            if (getLegCount(state.graphTrips[i]) < 2) continue;

            if (this.tryTruncateShortNearLeg(
                state, dbTripsById, riderDirectDurationMinutes, i, 0,
                "P3", "P3: first leg eliminated (short duration + short distance)"
            )) {
                transformed++;
            }
        }
        return transformed;
    }

    /** P4: truncate the (short + near) last leg of 2+-leg trips. Does not reject. */
    private applyP4TruncateShortLastLeg(
        state: FilteringState,
        dbTripsById: Record<number, TripDto>,
        riderDirectDurationMinutes: number
    ): number {
        let transformed = 0;
        for (let i = 0; i < state.graphTrips.length; i++) {
            if (!isAcceptedIn(state, i)) continue;
            const legCount = getLegCount(state.graphTrips[i]);
            if (legCount < 2) continue;

            if (this.tryTruncateShortNearLeg(
                state, dbTripsById, riderDirectDurationMinutes, i, legCount - 1,
                "P4", "P4: last leg eliminated (short duration + short last-leg distance)"
            )) {
                transformed++;
            }
        }
        return transformed;
    }

    /**
     * P5: deduplicate accepted Primary/Secondary trips by route identity (preferring
     * non-truncated candidates). No depth or ODPS filtering — Raptor returns all routes.
     */
    private applyP5RouteIdentityDedup(
        state: FilteringState,
        _riderDirectDurationMinutes: number
    ): void {
        const groupedByClassification = this.collectAcceptedIndexesByClassification(state);

        this.dedupByRouteIdentity(
            state, "Primary", groupedByClassification.primary
        );
        this.dedupByRouteIdentity(
            state, "Secondary", groupedByClassification.secondary
        );
    }

    private collectAcceptedIndexesByClassification(
        state: FilteringState
    ): { primary: number[]; secondary: number[]; tertiary: number[] } {
        const primary: number[] = [];
        const secondary: number[] = [];
        const tertiary: number[] = [];

        for (let i = 0; i < state.graphTrips.length; i++) {
            if (!isAcceptedIn(state, i)) continue;
            const legCount = getLegCount(state.graphTrips[i]);
            if (legCount <= 1) primary.push(i);
            else if (legCount === 2) secondary.push(i);
            else tertiary.push(i);
        }
        return {primary, secondary, tertiary};
    }

    private dedupByRouteIdentity(
        state: FilteringState,
        label: "Primary" | "Secondary",
        indexes: number[],
    ): void {
        if (indexes.length <= 1) return;
        const nonTruncated: number[] = [];
        const truncated: number[] = [];
        const identityByIndex = new Map<number, string>();
        for (const i of indexes) {
            const key = buildRouteIdentityKey(state.graphTrips[i]);
            identityByIndex.set(i, key);
            if (state.graphTrips[i]?._wasTruncated === true) truncated.push(i);
            else nonTruncated.push(i);
        }

        if (nonTruncated.length === 0 || truncated.length === 0) return;

        let rejectedCount = 0;
        for (const originalIndex of nonTruncated) {
            const originalKey = identityByIndex.get(originalIndex);
            if (!originalKey) continue;

            for (const truncatedIndex of truncated) {
                if (!isAcceptedIn(state, truncatedIndex)) continue;
                if (identityByIndex.get(truncatedIndex) !== originalKey) continue;

                rejectTripIn(
                    state, truncatedIndex, "P5",
                    `P5 pre-dedup (${label}): removed truncated candidate matching original route identity ${originalKey}`
                );
                rejectedCount++;
            }
        }

        if (rejectedCount > 0) {
            console.log(`[ADV_FILTER][P5][PRE_DEDUP][${label}] rejected duplicates=${rejectedCount}`);
        }
    }

    /**
     * P6: quality factor threshold from global config.
     */
    private applyP6QualityThreshold(
        state: FilteringState,
        riderDirectDurationMinutes: number,
        timeQualityThreshold: number
    ): void {
        const qfThreshold = timeQualityThreshold;

        for (let i = 0; i < state.graphTrips.length; i++) {
            if (!isAcceptedIn(state, i)) continue;

            const qf = getTripQualityFactor(state.graphTrips[i], riderDirectDurationMinutes);
            if (qf == null) {
                rejectTripIn(state, i, "P6", `P6: quality factor unavailable >= ${qfThreshold}`);
            } else if (qf >= qfThreshold) {
                rejectTripIn(state, i, "P6", `P6: quality factor ${qf.toFixed(2)} >= ${qfThreshold}`);
            }
        }
    }

    private summarizeFilterStages(
        state: FilteringState,
        acceptedCount: number,
        transformedP3: number,
        transformedP4: number
    ): FilteringResult["stageSummary"] {
        const rejectCountByStage: Record<FilterStage, number> = {
            P1: 0, P2: 0, P3: 0, P4: 0, P5: 0, P6: 0, P7: 0, P8: 0
        };
        for (const stage of state.rejectStageByIndex) {
            if (stage !== "") rejectCountByStage[stage]++;
        }

        return {
            total: state.graphTrips.length,
            accepted: acceptedCount,
            rejectedP1: rejectCountByStage.P1,
            rejectedP2: rejectCountByStage.P2,
            rejectedP3: transformedP3,
            rejectedP4: transformedP4,
            rejectedP5: rejectCountByStage.P5,
            rejectedP6: rejectCountByStage.P6,
            rejectedP7: rejectCountByStage.P7,
            rejectedP8: rejectCountByStage.P8
        };
    }

    private computeRouteOptionCost(trip: any): CostBreakdown {
        const noOfSegments =
            trip.tripClassification === "Tertiary" ? 3 :
                trip.tripClassification === "Secondary" ? 2 : 1;
        const segmentCost = 10;
        const walkCostPerMin = 2;
        const waitCostPerMin = 2;

        const driveLeg1TimeMin = toNum(trip?.legTime?.[0] ?? 0);
        const driveLeg2TimeMin = toNum(trip?.legTime?.[1] ?? 0);
        const driveLeg3TimeMin = toNum(trip?.legTime?.[2] ?? 0);
        const totalDriveTime = driveLeg1TimeMin + driveLeg2TimeMin + driveLeg3TimeMin;

        const originWalkTimeMin = toNum(trip?.walkDurations?.[0] ?? 0);
        const destinationWalkTimeMin = toNum(trip?.walkDurations?.[1] ?? 0);
        const transferWalk1TimeMin = toNum(trip?.transferWalkDurations?.[0] ?? 0);
        const transferWalk2TimeMin = toNum(trip?.transferWalkDurations?.[1] ?? 0);

        const totalWalkTime = originWalkTimeMin + destinationWalkTimeMin + transferWalk1TimeMin + transferWalk2TimeMin;
        const wait1TimeMin = Math.max(0, toNum(trip?.transferTime?.[1] ?? 0) - transferWalk1TimeMin);
        const wait2TimeMin = Math.max(0, toNum(trip?.transferTime?.[2] ?? 0) - transferWalk2TimeMin);
        const waitTime = wait1TimeMin + wait2TimeMin;

        const cost = totalDriveTime > 0
            ? parseFloat(
                ((noOfSegments * segmentCost) +
                    (totalWalkTime * walkCostPerMin) +
                    (10 * Math.log(totalDriveTime)) +
                    (waitTime * waitCostPerMin)).toFixed(4)
            )
            : null;

        return {
            noOfSegments,
            segmentCost,
            walkCostPerMin,
            waitCostPerMin,
            originWalkTimeMin: parseFloat(originWalkTimeMin.toFixed(4)),
            destinationWalkTimeMin: parseFloat(destinationWalkTimeMin.toFixed(4)),
            transferWalk1TimeMin: parseFloat(transferWalk1TimeMin.toFixed(4)),
            transferWalk2TimeMin: parseFloat(transferWalk2TimeMin.toFixed(4)),
            driveLeg1TimeMin: parseFloat(driveLeg1TimeMin.toFixed(4)),
            driveLeg2TimeMin: parseFloat(driveLeg2TimeMin.toFixed(4)),
            driveLeg3TimeMin: parseFloat(driveLeg3TimeMin.toFixed(4)),
            wait1TimeMin: parseFloat(wait1TimeMin.toFixed(4)),
            wait2TimeMin: parseFloat(wait2TimeMin.toFixed(4)),
            totalWalkTimeMin: parseFloat(totalWalkTime.toFixed(4)),
            totalDriveTimeMin: parseFloat(totalDriveTime.toFixed(4)),
            waitTimeMin: parseFloat(waitTime.toFixed(4)),
            cost
        };
    }

    private buildFilterAuditRows(
        state: FilteringState,
        dbTripsById: Record<number, TripDto>,
        riderDirectDurationMinutes: number
    ): FilterAuditRow[] {
        const LEG_INDEXES: readonly number[] = [0, 1, 2];

        return state.graphTrips.map((trip, index) => {
            const [m1, m2, m3] = LEG_INDEXES.map(li => this.getLegRouteMetadataFromDb(trip, li, dbTripsById));
            const [d1, d2, d3] = LEG_INDEXES.map(li => this.getLegDistanceInfoFromDb(trip, li, dbTripsById));
            const costBreakdown = this.computeRouteOptionCost(trip);

            return {
                key: state.tripKeys[index],
                wasTruncated: trip?._wasTruncated === true,
                searchDepth: "RAPTOR",
                odps: null,
                tripClassification: trip.tripClassification || "Primary",
                leg1TripId: getLegTripId(trip, 0),
                leg2TripId: getLegTripId(trip, 1),
                leg3TripId: getLegTripId(trip, 2),
                leg1RouteId: getLegRouteId(trip, 0),
                leg2RouteId: getLegRouteId(trip, 1),
                leg3RouteId: getLegRouteId(trip, 2),
                leg1AgencyRouteId: m1.agencyRouteId,
                leg2AgencyRouteId: m2.agencyRouteId,
                leg3AgencyRouteId: m3.agencyRouteId,
                leg1RouteLongName: m1.routeLongName,
                leg2RouteLongName: m2.routeLongName,
                leg3RouteLongName: m3.routeLongName,
                leg1RouteShortName: m1.routeShortName,
                leg2RouteShortName: m2.routeShortName,
                leg3RouteShortName: m3.routeShortName,
                leg1DurationMin: getLegDuration(trip, 0),
                leg2DurationMin: getLegDuration(trip, 1),
                leg3DurationMin: getLegDuration(trip, 2),
                leg1DistanceMiles: d1.miles,
                leg2DistanceMiles: d2.miles,
                leg3DistanceMiles: d3.miles,
                leg1DistanceReason: d1.reason,
                leg2DistanceReason: d2.reason,
                leg3DistanceReason: d3.reason,
                qualityFactor: getTripQualityFactor(trip, riderDirectDurationMinutes),
                status: state.statusByIndex[index],
                rejectStage: state.rejectStageByIndex[index],
                notes: state.notesByIndex[index],
                noOfSegments: costBreakdown.noOfSegments,
                segmentCost: costBreakdown.segmentCost,
                walkCostPerMin: costBreakdown.walkCostPerMin,
                waitCostPerMin: costBreakdown.waitCostPerMin,
                originWalkTimeMin: costBreakdown.originWalkTimeMin,
                destinationWalkTimeMin: costBreakdown.destinationWalkTimeMin,
                transferWalk1TimeMin: costBreakdown.transferWalk1TimeMin,
                transferWalk2TimeMin: costBreakdown.transferWalk2TimeMin,
                driveLeg1TimeMin: costBreakdown.driveLeg1TimeMin,
                driveLeg2TimeMin: costBreakdown.driveLeg2TimeMin,
                driveLeg3TimeMin: costBreakdown.driveLeg3TimeMin,
                wait1TimeMin: costBreakdown.wait1TimeMin,
                wait2TimeMin: costBreakdown.wait2TimeMin,
                totalWalkTimeMin: costBreakdown.totalWalkTimeMin,
                totalDriveTimeMin: costBreakdown.totalDriveTimeMin,
                waitTimeMin: costBreakdown.waitTimeMin,
                cost: costBreakdown.cost
            };
        });
    }

    private async writeFilteringCsv(auditRows: FilterAuditRow[]): Promise<string> {
        const csvBaseFileName = `search_filtering_logs-${new Date().toISOString().replace(/[:.]/g, "-")}`;
        const csvPath = path.join(
            __dirname, "..", "..", "util", "logs", "tripSearchAlgorithmLogs",
            `${csvBaseFileName}.csv`
        );
        await fsPromises.writeFile(csvPath, this.buildFilteringCsv(auditRows), "utf8");
        return csvBaseFileName;
    }

    private logFilterStageSummary(summary: FilteringResult["stageSummary"]): void {
        console.log("[ADV_FILTER] total:", summary.total);
        console.log("[ADV_FILTER] rejected P1:", summary.rejectedP1);
        console.log("[ADV_FILTER] rejected P2:", summary.rejectedP2);
        console.log("[ADV_FILTER] rejected P3:", summary.rejectedP3);
        console.log("[ADV_FILTER] rejected P4:", summary.rejectedP4);
        console.log("[ADV_FILTER] rejected P5:", summary.rejectedP5);
        console.log("[ADV_FILTER] rejected P6:", summary.rejectedP6);
        console.log("[ADV_FILTER] rejected P7:", summary.rejectedP7);
        console.log("[ADV_FILTER] rejected P8:", summary.rejectedP8);
        console.log("[ADV_FILTER] accepted final:", summary.accepted);
    }

    /**
     * Helper method to perform trip search and database operations
     */
    private async performTripSearch(
        origin: NodeResult,
        destination: NodeResult,
        departureDateTime: string,
        departureFlexibility: number,
        outputLog: string, _searchDepth: string, _requestType: string,
        riderDirectDurationMinutes: number,
        addressSearchContext?: {
            originCoordinates: Coordinate,
            destinationCoordinates: Coordinate,
            useOriginAddressWalk: boolean,
            useDestinationAddressWalk: boolean,
        }
    ): Promise<{
        // combination: number,
        graphSearchTime: number,
        dbTime: number,
        finalOutputLog: string,
        filteringCsvFileName: string | null,
        filterStageSummary: {
            total: number,
            accepted: number,
            rejectedP1: number,
            rejectedP2: number,
            rejectedP3: number,
            rejectedP4: number,
            rejectedP5: number,
            rejectedP6: number,
            rejectedP7: number,
            rejectedP8: number,
        },
        searchDepthExecutionSummary: {
            totalCombinedBeforeFiltering: number,
            directFound: number,
            oneTransferFound: number,
            twoTransferFound: number,
        },
    }> {
        const rideOnDemandTriggerDistanceThresholdMiles: number =
            (await new DBSummaryService().getRideOnDemandTriggerDistanceThreshold()).data.rideOnDemandTriggerDistanceThreshold;
        let graphSearchTime: number = new Date().getTime();
        let graphPotentialValidTrips: any[] = [];
        let raptorDirectFound = 0;
        let raptorOneTransferFound = 0;
        let raptorTwoTransferFound = 0;

        const addressAccessCache: Map<string, {
            seconds: number | null,
            distanceMeters: number | null,
            mode: "foot" | "car",
            walkSeconds: number | null,
            walkDistanceMeters: number | null
        }> = new Map();
        const resolveAddressAccessDurationAndDistance = async (
            from: { latitude: number | null | undefined, longitude: number | null | undefined },
            to: { latitude: number | null | undefined, longitude: number | null | undefined }
        ): Promise<{
            seconds: number | null,
            distanceMeters: number | null,
            mode: "foot" | "car",
            walkSeconds: number | null,
            walkDistanceMeters: number | null
        } | null> => {
            if (!Number.isFinite(from?.latitude) || !Number.isFinite(from?.longitude)) return null;
            if (!Number.isFinite(to?.latitude) || !Number.isFinite(to?.longitude)) return null;

            const key = `${from.latitude},${from.longitude}|${to.latitude},${to.longitude}`;
            if (addressAccessCache.has(key)) {
                return addressAccessCache.get(key)!;
            }

            const walkDistanceDuration = await getTravelMetric({
                origin: {latitude: from.latitude as number, longitude: from.longitude as number},
                destination: {latitude: to.latitude as number, longitude: to.longitude as number},
                mode: "foot",
                provider: "osrm",
                snap: true,
                fallbackPolicy: "crow",
            });

            const walkSeconds = Number(walkDistanceDuration?.durationSeconds);
            const walkDistanceMeters = Number(walkDistanceDuration?.distanceMeters);
            const walkDistanceMiles = Number.isFinite(walkDistanceMeters) ? (walkDistanceMeters / METERS_PER_MILE) : null;

            const shouldUseDriveMode = walkDistanceMiles !== null
                && walkDistanceMiles > rideOnDemandTriggerDistanceThresholdMiles;

            let normalized = {
                seconds: Number.isFinite(walkSeconds) ? Math.max(0, Math.round(walkSeconds)) : null,
                distanceMeters: Number.isFinite(walkDistanceMeters) ? walkDistanceMeters : null,
                mode: "foot" as "foot" | "car",
                walkSeconds: Number.isFinite(walkSeconds) ? Math.max(0, Math.round(walkSeconds)) : null,
                walkDistanceMeters: Number.isFinite(walkDistanceMeters) ? walkDistanceMeters : null
            };

            if (shouldUseDriveMode) {
                const driveDistanceDuration = await getTravelMetric({
                    origin: {latitude: from.latitude as number, longitude: from.longitude as number},
                    destination: {latitude: to.latitude as number, longitude: to.longitude as number},
                    mode: "car",
                    provider: "osrm",
                    snap: true,
                    fallbackPolicy: "crow",
                });
                const driveSeconds = Number(driveDistanceDuration?.durationSeconds);
                const driveDistanceMeters = Number(driveDistanceDuration?.distanceMeters);
                normalized = {
                    seconds: Number.isFinite(driveSeconds) ? Math.max(0, Math.round(driveSeconds)) : null,
                    distanceMeters: Number.isFinite(driveDistanceMeters) ? driveDistanceMeters : null,
                    mode: "car",
                    walkSeconds: Number.isFinite(walkSeconds) ? Math.max(0, Math.round(walkSeconds)) : null,
                    walkDistanceMeters: Number.isFinite(walkDistanceMeters) ? walkDistanceMeters : null
                };
            }

            addressAccessCache.set(key, normalized);
            return normalized;
        };

        // Raptor 3×3 nearest-station matrix (standalone Raptor/backend behaviour).
        console.log("  -> Raptor 3×3 station matrix search");
        const matrixStart = Date.now();
        const matrixResult = await this.raptorSearchService.searchStationMatrix({
            originCoordinates: addressSearchContext?.originCoordinates ?? {
                latitude: origin.smallestDistanceNode.latitude,
                longitude: origin.smallestDistanceNode.longitude,
            },
            destinationCoordinates: addressSearchContext?.destinationCoordinates ?? {
                latitude: destination.smallestDistanceNode.latitude,
                longitude: destination.smallestDistanceNode.longitude,
            },
            originAgencyNodeId: origin.smallestDistanceNode.id,
            destinationAgencyNodeId: destination.smallestDistanceNode.id,
            departureDateTime,
            departureFlexibilityMinutes: departureFlexibility,
            useOriginAddressWalk: addressSearchContext?.useOriginAddressWalk ?? false,
            useDestinationAddressWalk: addressSearchContext?.useDestinationAddressWalk ?? false,
            rideOnDemandTriggerDistanceMiles: rideOnDemandTriggerDistanceThresholdMiles,
        });

        graphPotentialValidTrips = scoreAndRankTrips(matrixResult.trips, departureDateTime, "RaptorMatrix");
        console.log(
            `     (Raptor matrix ${matrixResult.pairSearches} pairs, ${matrixResult.rawJourneyCount} raw → ` +
            `${graphPotentialValidTrips.length} scored in ${Date.now() - matrixStart}ms)`
        );

        outputLog = outputLog.concat(
            `\nRaptor matrix: ${matrixResult.originStops.length}×${matrixResult.destinationStops.length} stop pairs, ` +
            `${matrixResult.rawJourneyCount} journeys before dedupe`
        );

        for (const trip of matrixResult.trips) {
            const cls = trip.tripClassification || "Primary";
            if (cls === "Primary") raptorDirectFound++;
            else if (cls === "Secondary") raptorOneTransferFound++;
            else raptorTwoTransferFound++;
        }

        graphSearchTime = (new Date().getTime() - graphSearchTime) / 1000;

        let dbTime: any = new Date().getTime();

        const dbPotentialValidTrips = (await this.tripRepository.findTrips({
            where: {
                id: [...new Set(
                    graphPotentialValidTrips.flatMap(graphPotentialValidTrip => graphPotentialValidTrip.tripIDs)
                        .map(id => neo4j.Integer.toNumber(id))
                        .filter(id => id > 0)
                )]
            },
            order: [['tripNodes', 'rank', 'ASC']],
            include: [
                {
                    association: "tripNodes",
                    required: true,
                    attributes: [
                        'tripNodeId', 'permutationId', 'arrivalTime', 'departureTime',
                        'maxWait', 'rank', 'capacity', 'capacityUsed',
                        'cumDistance', 'cumTime', 'status', 'timeToDestination',
                        'stopPenalty', 'agencyNodeId', 'arrivalDay', 'departureDay'
                    ],
                    include: [
                        {
                            association: "agencyNode",
                            required: true,
                            include: [
                                {
                                    association: "agencyAccount",
                                    attributes: ["agencyAccountId"],
                                    include: [
                                        {
                                            association: "account",
                                            attributes: ["accountId"],
                                        }
                                    ]
                                }
                            ]
                        }
                    ]
                },
                {
                    association: "route",
                    attributes: ["routeId", "routeLongName", "routeShortName"],
                    required: true,
                    include: [
                        {
                            association: "routeAccount",
                            attributes: ["accountId", "agencyAccountId", "patronAccountId"],
                            required: true
                        }
                    ]
                }
            ]
        })).reduce((acc, dbTrip) => {
            acc[dbTrip.id] = dbTrip;
            return acc;
        }, {} as Record<number, TripDto>);

        const syntheticTrips = await this.raptorSyntheticTripBuilder.buildMapForGraphTrips(
            graphPotentialValidTrips,
            RaptorGraphAdapterService.extractServiceDate(departureDateTime)
        );
        Object.assign(dbPotentialValidTrips, syntheticTrips);

        const toFiniteNumberOrNull = (value: any): number | null => {
            if (value === null || value === undefined) return null;
            if (typeof value === "number") return Number.isFinite(value) ? value : null;
            if (typeof value?.toNumber === "function") {
                const parsed = value.toNumber();
                return Number.isFinite(parsed) ? parsed : null;
            }
            const parsed = Number(value);
            return Number.isFinite(parsed) ? parsed : null;
        };

        const getTripNodeCoordinateByRank = (
            tripId: number | null,
            rank: number | null
        ): Coordinate | null => {
            if (tripId == null || rank == null) return null;
            const dbTrip = dbPotentialValidTrips[tripId];
            if (!dbTrip?.tripNodes?.length) return null;
            const tripNode = dbTrip.tripNodes.find(node => Number(node.rank) === Number(rank));
            const latitude = tripNode?.agencyNode?.latitude;
            const longitude = tripNode?.agencyNode?.longitude;
            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
            return {latitude: Number(latitude), longitude: Number(longitude)};
        };

        const getStartCoordinateForLeg = (graphTrip: any, legIndex: number): Coordinate | null => {
            const tripId = toFiniteNumberOrNull(graphTrip?.tripIDs?.[legIndex]);
            const startRank = toFiniteNumberOrNull(graphTrip?.stopRanks?.[legIndex * 2]);
            return getTripNodeCoordinateByRank(tripId, startRank);
        };

        const getEndCoordinateForLeg = (graphTrip: any, legIndex: number): Coordinate | null => {
            const tripId = toFiniteNumberOrNull(graphTrip?.tripIDs?.[legIndex]);
            const endRank = toFiniteNumberOrNull(graphTrip?.stopRanks?.[(legIndex * 2) + 1]);
            return getTripNodeCoordinateByRank(tripId, endRank);
        };

        const toMinutesRounded = (seconds: number | null | undefined): number => {
            if (!Number.isFinite(Number(seconds))) return 0;
            return Math.round((Number(seconds) / 60) * 100) / 100;
        };

        const toMetersRounded = (meters: number | null | undefined): number => {
            if (!Number.isFinite(Number(meters))) return 0;
            return Math.round(Number(meters) * 100) / 100;
        };

        const applyResolvedAccessOnSide = (
            graphTrip: any,
            side: "origin" | "destination",
            resolved: {
                seconds: number | null,
                distanceMeters: number | null,
                mode: "foot" | "car",
                walkSeconds: number | null,
                walkDistanceMeters: number | null
            } | null,
            allowRideOnDemand: boolean
        ): void => {
            if (!resolved) return;
            if (!Array.isArray(graphTrip.walkDurations)) graphTrip.walkDurations = [0, 0];
            if (!Array.isArray(graphTrip.walkDistances)) graphTrip.walkDistances = [0, 0];
            const index = side === "origin" ? 0 : 1;

            const selectedSeconds = allowRideOnDemand
                ? resolved.seconds
                : (resolved.walkSeconds ?? resolved.seconds);
            const selectedDistanceMeters = allowRideOnDemand
                ? resolved.distanceMeters
                : (resolved.walkDistanceMeters ?? resolved.distanceMeters);

            graphTrip.walkDurations[index] = toMinutesRounded(selectedSeconds);
            graphTrip.walkDistances[index] = toMetersRounded(selectedDistanceMeters);

            if (side === "origin") {
                graphTrip.offerPreTransitRideOnDemand = allowRideOnDemand && resolved.mode === "car";
            } else {
                graphTrip.offerPostTransitRideOnDemand = allowRideOnDemand && resolved.mode === "car";
            }
        };

        const recomputeAccessMetricsAfterTruncation = async (acceptedTrips: any[]): Promise<void> => {
            for (const graphTrip of acceptedTrips) {
                const wasTruncated = graphTrip?._wasTruncated === true;
                const truncatedFirst = graphTrip?._truncatedFirstLeg === true;
                const truncatedLast = graphTrip?._truncatedLastLeg === true;
                if (!wasTruncated || (!truncatedFirst && !truncatedLast)) continue;

                if (truncatedFirst) {
                    const firstLegStart = getStartCoordinateForLeg(graphTrip, 0);
                    const originAnchor = addressSearchContext?.useOriginAddressWalk
                        ? addressSearchContext.originCoordinates
                        : {
                            latitude: origin.smallestDistanceNode?.latitude,
                            longitude: origin.smallestDistanceNode?.longitude,
                        } as { latitude: number | null | undefined, longitude: number | null | undefined };

                    if (firstLegStart) {
                        const resolvedOrigin = await resolveAddressAccessDurationAndDistance(originAnchor, firstLegStart);
                        applyResolvedAccessOnSide(
                            graphTrip,
                            "origin",
                            resolvedOrigin,
                            Boolean(addressSearchContext?.useOriginAddressWalk)
                        );
                    }
                }

                if (truncatedLast) {
                    const lastLegIndex = getLegCount(graphTrip) - 1;
                    const lastLegEnd = getEndCoordinateForLeg(graphTrip, lastLegIndex);
                    const destinationAnchor = addressSearchContext?.useDestinationAddressWalk
                        ? addressSearchContext.destinationCoordinates
                        : {
                            latitude: destination.smallestDistanceNode?.latitude,
                            longitude: destination.smallestDistanceNode?.longitude,
                        } as { latitude: number | null | undefined, longitude: number | null | undefined };

                    if (lastLegEnd) {
                        const resolvedDestination = await resolveAddressAccessDurationAndDistance(lastLegEnd, destinationAnchor);
                        applyResolvedAccessOnSide(
                            graphTrip,
                            "destination",
                            resolvedDestination,
                            Boolean(addressSearchContext?.useDestinationAddressWalk)
                        );
                    }
                }
            }
        };

        const refreshDerivedMetricsAfterAccessRecompute = (acceptedTrips: any[]): void => {
            for (const trip of acceptedTrips) {
                if (riderDirectDurationMinutes > 0) {
                    trip.timeQuality = parseFloat(
                        (getTotalTripDurationMinutes(trip) / riderDirectDurationMinutes).toFixed(4)
                    );
                }
                const refreshedCost = this.computeRouteOptionCost(trip).cost;
                if (refreshedCost != null) {
                    trip.cost = refreshedCost;
                }
            }
        };

        let finalOutputLog = outputLog;

        const filteringResult = await this.newAdvancedFiltering(
            graphPotentialValidTrips,
            dbPotentialValidTrips,
            riderDirectDurationMinutes,
            async (state: FilteringState) => {
                const acceptedAfterP3P4 = state.graphTrips.filter((_, i) => state.statusByIndex[i] === "Accepted");
                await recomputeAccessMetricsAfterTruncation(acceptedAfterP3P4);
                refreshDerivedMetricsAfterAccessRecompute(acceptedAfterP3P4);
            }
        );
        graphPotentialValidTrips = filteringResult.filteredTrips;
        finalOutputLog = finalOutputLog.concat(`\n\nAdvanced filtering summary: total=${filteringResult.stageSummary.total}, accepted=${filteringResult.stageSummary.accepted}, rejectedP1=${filteringResult.stageSummary.rejectedP1}, rejectedP2=${filteringResult.stageSummary.rejectedP2}, rejectedP3=${filteringResult.stageSummary.rejectedP3}, rejectedP4=${filteringResult.stageSummary.rejectedP4}, rejectedP5=${filteringResult.stageSummary.rejectedP5}, rejectedP6=${filteringResult.stageSummary.rejectedP6}, rejectedP7=${filteringResult.stageSummary.rejectedP7}, rejectedP8=${filteringResult.stageSummary.rejectedP8}`);

        // Process trips
        graphPotentialValidTrips.forEach(graphPotentialValidTrip => {
            const originalDepartureArrivalDateTimes: string[] = Array.isArray(graphPotentialValidTrip.originalDepartureArrivalDateTimes)
                ? graphPotentialValidTrip.originalDepartureArrivalDateTimes
                : [];

            const adjustedDepartureArrivalDateTimes: string[] = Array.isArray(graphPotentialValidTrip.adjustedDepartureArrivalDateTimes)
                ? graphPotentialValidTrip.adjustedDepartureArrivalDateTimes
                : [];

            const getOriginalDateTime = (legIndex: number, type: "departure" | "arrival"): string | null => {
                const indexFromCombinedArray = legIndex * 2 + (type === "arrival" ? 1 : 0);
                const fromCombinedArray = originalDepartureArrivalDateTimes[indexFromCombinedArray];
                return fromCombinedArray ?? null;
            };

            const getAdjustedDateTime = (legIndex: number, type: "departure" | "arrival"): string | null => {
                const indexFromCombinedArray = legIndex * 2 + (type === "arrival" ? 1 : 0);
                const fromCombinedArray = adjustedDepartureArrivalDateTimes[indexFromCombinedArray];
                return fromCombinedArray ?? null;
            };

            // Helper function to extract seconds from Neo4j Duration object
            const extractDelaySeconds = (delayObj: any): number => {
                if (!delayObj) return 0;
                // Neo4j Duration object has seconds, nanoseconds properties
                // Total seconds = seconds + (nanoseconds / 1000000000)
                const seconds = neo4j.Integer.toNumber(delayObj.seconds || 0);
                const nanoseconds = neo4j.Integer.toNumber(delayObj.nanoseconds || 0);
                return seconds + (nanoseconds / 1000000000);
            };

            const extractNumeric = (value: any, fallback: number = 0): number => {
                if (value === null || value === undefined) return fallback;
                if (typeof value === "number") {
                    return Number.isFinite(value) ? value : fallback;
                }
                if (typeof value?.toNumber === "function") {
                    const parsed = value.toNumber();
                    return Number.isFinite(parsed) ? parsed : fallback;
                }
                const parsed = Number(value);
                return Number.isFinite(parsed) ? parsed : fallback;
            };
            const metersToMiles = (value: any): number => {
                const meters = extractNumeric(value, 0);
                return parseFloat((meters / METERS_PER_MILE).toFixed(2));
            };

            let classifiedTrip = {
                originNodeWalkDuration: extractNumeric(graphPotentialValidTrip.walkDurations?.[0]),
                destinationNodeWalkDuration: extractNumeric(graphPotentialValidTrip.walkDurations?.[1]),
                originNodeWalkDistance: metersToMiles(graphPotentialValidTrip.walkDistances?.[0]),
                destinationNodeWalkDistance: metersToMiles(graphPotentialValidTrip.walkDistances?.[1]),
                riderOriginAgencyNode: extractNumeric(graphPotentialValidTrip.riderSelectedAgencyNodes?.[0]),
                riderDestinationAgencyNode: extractNumeric(graphPotentialValidTrip.riderSelectedAgencyNodes?.[1]),
                originDestinationPairSelected: 0,
                offerPreTransitRideOnDemand: Boolean(graphPotentialValidTrip.offerPreTransitRideOnDemand),
                offerPostTransitRideOnDemand: Boolean(graphPotentialValidTrip.offerPostTransitRideOnDemand),
                searchDepthCode: "RAPTOR",
                tripKey: graphPotentialValidTrip.tripKey,
                originalDepartureTime: graphPotentialValidTrip.originalDepartureTime ?? undefined,
                originalArrivalTime: graphPotentialValidTrip.originalArrivalTime ?? undefined,
                classifiedTripLeg: {
                    classification: TripClassification.Primary,
                    confirmedDepartureDate: graphPotentialValidTrip.legRiderDepartureDates?.[0]
                        ?? getOriginalDateTime(0, "departure")?.slice(0, 10)
                        ?? null,
                    tripOriginalDate: graphPotentialValidTrip.tripDates?.[0]
                        ?? getOriginalDateTime(0, "departure")?.slice(0, 10)
                        ?? null,
                    driverTrip: dbPotentialValidTrips[extractNumeric(graphPotentialValidTrip.tripIDs?.[0])],
                    riderOriginRank: extractNumeric(graphPotentialValidTrip.stopRanks?.[0]),
                    riderDestinationRank: extractNumeric(graphPotentialValidTrip.stopRanks?.[1]),
                    transferWaitTime: Math.max(0, extractNumeric(graphPotentialValidTrip.transferTime?.[1])),
                    transferWalkDuration: extractNumeric(graphPotentialValidTrip.transferWalkDurations?.[0]),
                    transferWalkDistance: metersToMiles(graphPotentialValidTrip.transferWalkDistances?.[0]),
                    riderCumulativeDuration: extractNumeric(graphPotentialValidTrip.legTime?.[0]),
                    combination: extractNumeric(graphPotentialValidTrip.combination),
                    adjustedDepartureArrivalDateTimes: [
                        getAdjustedDateTime(0, "departure"),
                        getAdjustedDateTime(0, "arrival")
                    ].filter((x): x is string => !!x),
                    addedDelay: extractDelaySeconds(graphPotentialValidTrip.addedDelay[0]),
                }
            } as ClassifiedTrip;

            if (graphPotentialValidTrip.tripClassification === "Secondary" || graphPotentialValidTrip.tripClassification === "Tertiary") {
                classifiedTrip.classifiedTripLeg.intersectingTrip = {
                    classification: TripClassification.Secondary,
                    confirmedDepartureDate: graphPotentialValidTrip.legRiderDepartureDates?.[1]
                        ?? getOriginalDateTime(1, "departure")?.slice(0, 10)
                        ?? null,
                    tripOriginalDate: graphPotentialValidTrip.tripDates?.[1]
                        ?? getOriginalDateTime(1, "departure")?.slice(0, 10)
                        ?? null,
                    driverTrip: dbPotentialValidTrips[extractNumeric(graphPotentialValidTrip.tripIDs?.[1])],
                    riderOriginRank: extractNumeric(graphPotentialValidTrip.stopRanks?.[2]),
                    riderDestinationRank: extractNumeric(graphPotentialValidTrip.stopRanks?.[3]),
                    transferWaitTime: Math.max(0, extractNumeric(graphPotentialValidTrip.transferTime?.[2])),
                    transferWalkDuration: extractNumeric(graphPotentialValidTrip.transferWalkDurations?.[1]),
                    transferWalkDistance: metersToMiles(graphPotentialValidTrip.transferWalkDistances?.[1]),
                    riderCumulativeDuration: extractNumeric(graphPotentialValidTrip.legTime?.[1]),
                    adjustedDepartureArrivalDateTimes: [
                        getAdjustedDateTime(1, "departure"),
                        getAdjustedDateTime(1, "arrival")
                    ].filter((x): x is string => !!x),
                    addedDelay: extractDelaySeconds(graphPotentialValidTrip.addedDelay[1])
                };

                if (graphPotentialValidTrip.tripClassification === "Tertiary") {
                    classifiedTrip.classifiedTripLeg.intersectingTrip.intersectingTrip = {
                        classification: TripClassification.Tertiary,
                        confirmedDepartureDate: graphPotentialValidTrip.legRiderDepartureDates?.[2]
                            ?? getOriginalDateTime(2, "departure")?.slice(0, 10)
                            ?? null,
                        tripOriginalDate: graphPotentialValidTrip.tripDates?.[2]
                            ?? getOriginalDateTime(2, "departure")?.slice(0, 10)
                            ?? null,
                        driverTrip: dbPotentialValidTrips[extractNumeric(graphPotentialValidTrip.tripIDs?.[2])],
                        riderOriginRank: extractNumeric(graphPotentialValidTrip.stopRanks?.[4]),
                        riderDestinationRank: extractNumeric(graphPotentialValidTrip.stopRanks?.[5]),
                        transferWaitTime: NaN,
                        riderCumulativeDuration: extractNumeric(graphPotentialValidTrip.legTime?.[2]),
                        adjustedDepartureArrivalDateTimes: [
                            getAdjustedDateTime(2, "departure"),
                            getAdjustedDateTime(2, "arrival")
                        ].filter((x): x is string => !!x),
                        addedDelay: extractDelaySeconds(graphPotentialValidTrip.addedDelay[2])
                    };
                }
            }
            this.finalClassifiedTrips.push(classifiedTrip);
        });

        dbTime = ((new Date().getTime()) - dbTime) / 1000;

        return {
            graphSearchTime,
            dbTime,
            finalOutputLog,
            filteringCsvFileName: filteringResult.csvBaseFileName,
            filterStageSummary: filteringResult.stageSummary,
            searchDepthExecutionSummary: {
                totalCombinedBeforeFiltering: graphPotentialValidTrips.length,
                directFound: raptorDirectFound,
                oneTransferFound: raptorOneTransferFound,
                twoTransferFound: raptorTwoTransferFound,
            },
        };
    }
}