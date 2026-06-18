import pLimit from "p-limit";
import {Coordinate} from "../../util/interface.utility";
import {getTravelMetric} from "../../util/helper.utility";
import {
    ACCESS_EGRESS_RIDE_ON_DEMAND_MILES,
    MAX_INTER_TRANSFER_WALK_MINUTES,
} from "../../util/shared/travel.constants";
import {RaptorClientService, RaptorNearestStop} from "./raptorClient.service";
import {RaptorStopResolverService} from "./raptorStopResolver.service";
import {
    RaptorGraphAdapterService,
    RaptorGraphTrip,
    RaptorSearchTaskContext,
} from "./raptorGraphAdapter.service";

export const RAPTOR_NEAREST_STATION_COUNT = 6;
/** Max stops per side used in the station matrix (address). */
export const RAPTOR_ADDRESS_MAX_STATION_COUNT = 12;
/** Max stops per side when anchoring on an agency node (fallback to nearby stops). */
export const RAPTOR_AGENCY_NODE_STATION_COUNT = 10;
/** Haversine pre-filter pool before OSRM ranks by actual walking distance (address search). */
export const RAPTOR_ADDRESS_CANDIDATE_POOL = 50;
/** Pool for agency-node nearby stop discovery. */
export const RAPTOR_AGENCY_NODE_CANDIDATE_POOL = 32;
/** Max search radius from a street address to candidate GTFS stops (~5 mi). */
export const RAPTOR_ADDRESS_ACCESS_MAX_WALK_M = 8047;
/** Wider fallback radius if the first pass finds no routes (~10 mi). */
export const RAPTOR_ADDRESS_EXPANDED_WALK_M = 16093;
/** Radius around an agency node to try alternate boarding/alighting stops (~2 mi). */
export const RAPTOR_AGENCY_NODE_MAX_WALK_M = 3200;
/** Wider agency-node fallback if the selected node has no route (~3 mi). */
export const RAPTOR_AGENCY_NODE_EXPANDED_WALK_M = 5000;
/** @deprecated use RAPTOR_ADDRESS_ACCESS_MAX_WALK_M */
export const RAPTOR_MAX_CANDIDATE_WALK_M = RAPTOR_ADDRESS_ACCESS_MAX_WALK_M;
/** Keep searching stop pairs until at least this many unique routes (if possible). */
const MIN_ROUTES_BEFORE_EARLY_STOP = 5;
/** Total access+egress walk (minutes) considered acceptable without trying transfers. */
const ACCEPTABLE_TOTAL_WALK_MIN = 10;
/** Total access+egress walk (minutes) above which 1-transfer alternatives are preferred. */
const LONG_TOTAL_WALK_MIN = 15;

export interface RaptorStationMatrixInput {
    originCoordinates: Coordinate;
    destinationCoordinates: Coordinate;
    originAgencyNodeId: number;
    destinationAgencyNodeId: number;
    departureDateTime: string;
    departureFlexibilityMinutes: number;
    useOriginAddressWalk: boolean;
    useDestinationAddressWalk: boolean;
    rideOnDemandTriggerDistanceMiles: number;
    nearestStationCount?: number;
}

export interface RaptorStationMatrixResult {
    trips: RaptorGraphTrip[];
    originStops: RaptorNearestStop[];
    destinationStops: RaptorNearestStop[];
    pairSearches: number;
    rawJourneyCount: number;
}

interface AccessEgressMetrics {
    walkSeconds: number;
    walkDistanceMeters: number;
    offerRideOnDemand: boolean;
    /** Shown in UI and trip totals — car OSRM when ride-on-demand, else walk. */
    displaySeconds: number;
    displayDistanceMeters: number;
}

interface RankedStopWalk {
    stop: RaptorNearestStop;
    walkSeconds: number;
    walkMeters: number;
}

interface ScoredPair {
    origin: RaptorNearestStop;
    destination: RaptorNearestStop;
    accessWalkMin: number;
    egressWalkMin: number;
    totalWalkMin: number;
}

export class RaptorStationMatrixSearch {
    private readonly client: RaptorClientService;
    private readonly stopResolver: RaptorStopResolverService;
    private readonly graphAdapter: RaptorGraphAdapterService;
    private readonly stopCoordCache = new Map<string, Coordinate>();

    constructor(
        client?: RaptorClientService,
        stopResolver?: RaptorStopResolverService,
        graphAdapter?: RaptorGraphAdapterService
    ) {
        this.client = client ?? new RaptorClientService();
        this.stopResolver = stopResolver ?? new RaptorStopResolverService(this.client);
        this.graphAdapter = graphAdapter ?? new RaptorGraphAdapterService(this.stopResolver);
    }

    /** Rank GTFS stops by OSRM walking distance (not straight-line). */
    async rankStopsByWalkingDistance(
        coordinates: Coordinate,
        count: number,
        candidatePool = RAPTOR_ADDRESS_CANDIDATE_POOL,
        maxWalkM = RAPTOR_ADDRESS_ACCESS_MAX_WALK_M,
        forceRideshareRanking = false
    ): Promise<RaptorNearestStop[]> {
        const candidates = await this.client.findNearestStops(
            coordinates.latitude,
            coordinates.longitude,
            candidatePool,
            maxWalkM
        );
        if (!candidates.length) return [];

        const osrmLimit = pLimit(8);
        const ranked: RankedStopWalk[] = await Promise.all(
            candidates.map(stop =>
                osrmLimit(async () => {
                    const walk = await this.resolveAddressAccessMetrics(
                        coordinates,
                        {latitude: stop.lat, longitude: stop.lon},
                        undefined,
                        forceRideshareRanking
                    );
                    return {
                        stop,
                        walkSeconds: walk?.displaySeconds ?? Number.POSITIVE_INFINITY,
                        walkMeters: walk?.displayDistanceMeters ?? stop.distance_m,
                    };
                })
            )
        );

        ranked.sort((a, b) => a.walkSeconds - b.walkSeconds);

        return ranked
            .filter(r => Number.isFinite(r.walkSeconds))
            .slice(0, count)
            .map(r => ({
                ...r.stop,
                distance_m: r.walkMeters,
                walk_seconds: Math.round(r.walkSeconds),
            }));
    }

    /** Collect candidate boarding/alighting stops for one side of the trip. */
    private async collectStopsForSide(
        coordinates: Coordinate,
        isAddress: boolean
    ): Promise<RaptorNearestStop[]> {
        if (isAddress) {
            return this.rankStopsByWalkingDistance(
                coordinates,
                RAPTOR_ADDRESS_MAX_STATION_COUNT,
                RAPTOR_ADDRESS_CANDIDATE_POOL,
                RAPTOR_ADDRESS_ACCESS_MAX_WALK_M,
                true
            );
        }
        return this.rankStopsByWalkingDistance(
            coordinates,
            RAPTOR_AGENCY_NODE_STATION_COUNT,
            RAPTOR_AGENCY_NODE_CANDIDATE_POOL,
            RAPTOR_AGENCY_NODE_MAX_WALK_M,
            false
        );
    }

    private mergeStops(...lists: RaptorNearestStop[][]): RaptorNearestStop[] {
        const byId = new Map<string, RaptorNearestStop>();
        for (const list of lists) {
            for (const stop of list) {
                if (!byId.has(stop.stop_id)) {
                    byId.set(stop.stop_id, stop);
                }
            }
        }
        return [...byId.values()].sort((a, b) => a.distance_m - b.distance_m);
    }

    private pairKey(originId: string, destId: string): string {
        return `${originId}|${destId}`;
    }

    async search(input: RaptorStationMatrixInput): Promise<RaptorStationMatrixResult> {
        const departureHms = RaptorGraphAdapterService.extractDepartureHms(input.departureDateTime);
        const flexSec = RaptorGraphAdapterService.flexibilityToSeconds(input.departureFlexibilityMinutes);
        const serviceDate = RaptorGraphAdapterService.extractServiceDate(input.departureDateTime);
        const rideOnDemandMiles =
            input.rideOnDemandTriggerDistanceMiles > 0
                ? input.rideOnDemandTriggerDistanceMiles
                : ACCESS_EGRESS_RIDE_ON_DEMAND_MILES;

        let originStops = await this.collectStopsForSide(
            input.originCoordinates,
            input.useOriginAddressWalk
        );
        let destinationStops = await this.collectStopsForSide(
            input.destinationCoordinates,
            input.useDestinationAddressWalk
        );

        if (!originStops.length || !destinationStops.length) {
            console.warn("[RaptorMatrix] No nearest GTFS stops for origin or destination");
            return {trips: [], originStops, destinationStops, pairSearches: 0, rawJourneyCount: 0};
        }

        const searchLimit = pLimit(6);
        const allGraphTrips: RaptorGraphTrip[] = [];
        const searchedPairs = new Set<string>();
        let rawJourneyCount = 0;
        let pairsSearched = 0;

        const runMatrixPass = async (
            origins: RaptorNearestStop[],
            destinations: RaptorNearestStop[],
            label: string
        ): Promise<void> => {
            console.log(
                `[RaptorMatrix] ${label} — origin:`,
                origins.map(s => `${s.stop_id} (${Math.round(s.distance_m)}m)`).join(", "),
                "| dest:",
                destinations.map(s => `${s.stop_id} (${Math.round(s.distance_m)}m)`).join(", ")
            );

            const originWalkByStop = new Map<string, AccessEgressMetrics>();
            const destWalkByStop = new Map<string, AccessEgressMetrics>();

            await Promise.all(origins.map(async stop => {
                const m = await this.resolveAddressAccessMetrics(
                    input.originCoordinates,
                    {latitude: stop.lat, longitude: stop.lon},
                    rideOnDemandMiles,
                    input.useOriginAddressWalk
                );
                if (m) originWalkByStop.set(stop.stop_id, m);
            }));
            await Promise.all(destinations.map(async stop => {
                const m = await this.resolveAddressAccessMetrics(
                    {latitude: stop.lat, longitude: stop.lon},
                    input.destinationCoordinates,
                    rideOnDemandMiles,
                    input.useDestinationAddressWalk
                );
                if (m) destWalkByStop.set(stop.stop_id, m);
            }));

            const pairs: ScoredPair[] = [];
            for (const origin of origins) {
                for (const destination of destinations) {
                    const key = this.pairKey(origin.stop_id, destination.stop_id);
                    if (searchedPairs.has(key)) continue;
                    const access = originWalkByStop.get(origin.stop_id);
                    const egress = destWalkByStop.get(destination.stop_id);
                    const accessWalkMin = access ? access.displaySeconds / 60 : 0;
                    const egressWalkMin = egress ? egress.displaySeconds / 60 : 0;
                    pairs.push({
                        origin,
                        destination,
                        accessWalkMin,
                        egressWalkMin,
                        totalWalkMin: accessWalkMin + egressWalkMin,
                    });
                }
            }
            pairs.sort((a, b) => a.totalWalkMin - b.totalWalkMin);

            let foundDirect = false;
            let foundOneTransfer = false;

            for (const pair of pairs) {
                const key = this.pairKey(pair.origin.stop_id, pair.destination.stop_id);
                if (searchedPairs.has(key)) continue;
                searchedPairs.add(key);
                pairsSearched++;

                const pairTrips = await searchLimit(() =>
                    this.searchPair(pair, input, {
                        departureHms,
                        flexSec,
                        serviceDate,
                        originWalkByStop,
                        destWalkByStop,
                    })
                );

                rawJourneyCount += pairTrips.rawCount;
                if (pairTrips.trips.some(t => t.tripClassification === "Primary")) foundDirect = true;
                if (pairTrips.trips.some(t => t.tripClassification === "Secondary")) foundOneTransfer = true;

                for (const trip of pairTrips.trips) {
                    await this.refineTripAccessEgress(trip, input);
                    if (this.hasAcceptableTransferWalks(trip)) {
                        allGraphTrips.push(trip);
                    }
                }

                const routeCount = this.uniqueTripCount(allGraphTrips);
                const bestWalkMin = this.bestTotalWalkMinutes(allGraphTrips);

                // Never stop early while we still have zero routes — keep trying farther stops.
                if (routeCount === 0) {
                    continue;
                }

                if (
                    bestWalkMin <= ACCEPTABLE_TOTAL_WALK_MIN
                    && foundDirect
                    && routeCount >= MIN_ROUTES_BEFORE_EARLY_STOP
                    && pairsSearched >= Math.min(4, pairs.length)
                ) {
                    console.log(
                        `[RaptorMatrix] Early stop (${label}): ${routeCount} routes, ` +
                        `best access+egress ${bestWalkMin.toFixed(1)} min after ${pairsSearched} pair(s)`
                    );
                    return;
                }

                if (foundDirect && foundOneTransfer && routeCount >= MIN_ROUTES_BEFORE_EARLY_STOP) {
                    const directWalk = this.bestWalkForClass(allGraphTrips, "Primary");
                    const transferWalk = this.bestWalkForClass(allGraphTrips, "Secondary");
                    if (
                        directWalk > LONG_TOTAL_WALK_MIN
                        && transferWalk < directWalk
                        && bestWalkMin <= ACCEPTABLE_TOTAL_WALK_MIN
                    ) {
                        console.log(`[RaptorMatrix] Early stop (${label}): 1-transfer improves long direct walk`);
                        return;
                    }
                }
            }
        };

        await runMatrixPass(originStops, destinationStops, "initial pass");

        const isAddressSearch = input.useOriginAddressWalk || input.useDestinationAddressWalk;
        if (this.uniqueTripCount(allGraphTrips) === 0 && isAddressSearch) {
            console.log("[RaptorMatrix] No routes yet — expanding address stop radius (~10 mi)");
            const [expandedOrigin, expandedDest] = await Promise.all([
                input.useOriginAddressWalk
                    ? this.rankStopsByWalkingDistance(
                        input.originCoordinates,
                        RAPTOR_ADDRESS_MAX_STATION_COUNT,
                        RAPTOR_ADDRESS_CANDIDATE_POOL,
                        RAPTOR_ADDRESS_EXPANDED_WALK_M,
                        true
                    )
                    : originStops,
                input.useDestinationAddressWalk
                    ? this.rankStopsByWalkingDistance(
                        input.destinationCoordinates,
                        RAPTOR_ADDRESS_MAX_STATION_COUNT,
                        RAPTOR_ADDRESS_CANDIDATE_POOL,
                        RAPTOR_ADDRESS_EXPANDED_WALK_M,
                        true
                    )
                    : destinationStops,
            ]);
            originStops = this.mergeStops(originStops, expandedOrigin);
            destinationStops = this.mergeStops(destinationStops, expandedDest);
            await runMatrixPass(originStops, destinationStops, "expanded address pass");
        }

        if (this.uniqueTripCount(allGraphTrips) === 0) {
            const needsNodeExpansion = !input.useOriginAddressWalk || !input.useDestinationAddressWalk;
            if (needsNodeExpansion) {
                console.log("[RaptorMatrix] No routes yet — expanding nearby stops around agency node(s)");
                const [expandedOrigin, expandedDest] = await Promise.all([
                    !input.useOriginAddressWalk
                        ? this.rankStopsByWalkingDistance(
                            input.originCoordinates,
                            RAPTOR_AGENCY_NODE_STATION_COUNT,
                            RAPTOR_AGENCY_NODE_CANDIDATE_POOL,
                            RAPTOR_AGENCY_NODE_EXPANDED_WALK_M,
                            false
                        )
                        : originStops,
                    !input.useDestinationAddressWalk
                        ? this.rankStopsByWalkingDistance(
                            input.destinationCoordinates,
                            RAPTOR_AGENCY_NODE_STATION_COUNT,
                            RAPTOR_AGENCY_NODE_CANDIDATE_POOL,
                            RAPTOR_AGENCY_NODE_EXPANDED_WALK_M,
                            false
                        )
                        : destinationStops,
                ]);
                originStops = this.mergeStops(originStops, expandedOrigin);
                destinationStops = this.mergeStops(destinationStops, expandedDest);
                await runMatrixPass(originStops, destinationStops, "expanded node pass");
            }
        }

        if (this.uniqueTripCount(allGraphTrips) === 0) {
            console.log(
                `[RaptorMatrix] No routes after ${pairsSearched} pair(s) — tried all nearby stops`
            );
        }

        const deduped = this.deduplicateByKey(allGraphTrips);

        console.log(
            `[RaptorMatrix] ${pairsSearched} pairs searched, ` +
            `${rawJourneyCount} raw journeys → ${deduped.length} unique routes`
        );

        return {
            trips: deduped.sort((a, b) => this.tripScore(a) - this.tripScore(b)),
            originStops,
            destinationStops,
            pairSearches: pairsSearched,
            rawJourneyCount,
        };
    }

    private async searchPair(
        pair: ScoredPair,
        input: RaptorStationMatrixInput,
        ctx: {
            departureHms: string;
            flexSec: number;
            serviceDate: string;
            originWalkByStop: Map<string, AccessEgressMetrics>;
            destWalkByStop: Map<string, AccessEgressMetrics>;
        }
    ): Promise<{trips: RaptorGraphTrip[]; rawCount: number}> {
        const {origin, destination} = pair;
        try {
            const response = await this.client.searchJourneys({
                source_stop_id: origin.stop_id,
                target_stop_id: destination.stop_id,
                departure_time: ctx.departureHms,
                window_before_sec: Math.max(ctx.flexSec, 7200),
                window_after_sec: Math.max(ctx.flexSec, 7200),
                max_results: 50,
            });

            const rawCount = response.journeys?.length ?? 0;
            const originAccess = ctx.originWalkByStop.get(origin.stop_id) ?? null;
            const destEgress = ctx.destWalkByStop.get(destination.stop_id) ?? null;

            const originAgencyNodeId = await this.resolveAgencyNodeIdForStop(origin, input.originAgencyNodeId);
            const destinationAgencyNodeId = await this.resolveAgencyNodeIdForStop(
                destination, input.destinationAgencyNodeId
            );

            const taskContext: RaptorSearchTaskContext = {
                depth: "RAPTOR",
                combination: 0,
                originNodeId: originAgencyNodeId,
                destinationNodeId: destinationAgencyNodeId,
                originLat: input.originCoordinates.latitude,
                originLon: input.originCoordinates.longitude,
                destinationLat: input.destinationCoordinates.latitude,
                destinationLon: input.destinationCoordinates.longitude,
                accessWalkSeconds: originAccess?.displaySeconds ?? null,
                accessWalkMeters: originAccess?.displayDistanceMeters ?? null,
                egressWalkSeconds: destEgress?.displaySeconds ?? null,
                egressWalkMeters: destEgress?.displayDistanceMeters ?? null,
                offerPreTransitRideOnDemand: input.useOriginAddressWalk || (originAccess?.offerRideOnDemand ?? false),
                offerPostTransitRideOnDemand: input.useDestinationAddressWalk || (destEgress?.offerRideOnDemand ?? false),
                useAddressAnchoredWalk: input.useOriginAddressWalk || input.useDestinationAddressWalk,
                serviceDate: ctx.serviceDate,
            };

            const graphTrips = await this.graphAdapter.convertSearchResponse(response, taskContext);
            return {trips: graphTrips, rawCount};
        } catch (err: any) {
            console.error(
                `[RaptorMatrix] ${origin.stop_id} → ${destination.stop_id} failed:`,
                err?.message || err
            );
            return {trips: [], rawCount: 0};
        }
    }

    /** OSRM access/egress from origin/destination to actual boarding/alighting stops. */
    private async refineTripAccessEgress(trip: RaptorGraphTrip, input: RaptorStationMatrixInput): Promise<void> {
        const transitLegs = trip._raptorTransitLegs;
        if (!transitLegs?.length) return;

        const rideOnDemandMiles =
            input.rideOnDemandTriggerDistanceMiles > 0
                ? input.rideOnDemandTriggerDistanceMiles
                : ACCESS_EGRESS_RIDE_ON_DEMAND_MILES;

        if (input.useOriginAddressWalk) {
            const boardingCoord = await this.getStopCoordinate(transitLegs[0].from_stop_id);
            if (boardingCoord) {
                const access = await this.resolveAddressAccessMetrics(
                    input.originCoordinates,
                    boardingCoord,
                    rideOnDemandMiles,
                    true
                );
                if (access) {
                    trip.walkDurations = trip.walkDurations ?? [0, 0];
                    trip.walkDistances = trip.walkDistances ?? [0, 0];
                    trip.walkDurations[0] = this.toWalkMinutes(access.displaySeconds);
                    trip.walkDistances[0] = access.displayDistanceMeters;
                    trip.offerPreTransitRideOnDemand = access.offerRideOnDemand;
                }
            }
        }

        if (input.useDestinationAddressWalk) {
            const alightCoord = await this.getStopCoordinate(
                transitLegs[transitLegs.length - 1].to_stop_id
            );
            if (alightCoord) {
                const egress = await this.resolveAddressAccessMetrics(
                    alightCoord,
                    input.destinationCoordinates,
                    rideOnDemandMiles,
                    true
                );
                if (egress) {
                    trip.walkDurations = trip.walkDurations ?? [0, 0];
                    trip.walkDistances = trip.walkDistances ?? [0, 0];
                    trip.walkDurations[1] = this.toWalkMinutes(egress.displaySeconds);
                    trip.walkDistances[1] = egress.displayDistanceMeters;
                    trip.offerPostTransitRideOnDemand = egress.offerRideOnDemand;
                }
            }
        }
    }

    /** Reject journeys where walking between transit legs exceeds the transfer walk cap. */
    private hasAcceptableTransferWalks(trip: RaptorGraphTrip): boolean {
        const walks = trip.transferWalkDurations ?? [];
        return walks.every(w => (w ?? 0) <= MAX_INTER_TRANSFER_WALK_MINUTES);
    }

    private async getStopCoordinate(stopId: string): Promise<Coordinate | null> {
        const cached = this.stopCoordCache.get(stopId);
        if (cached) return cached;

        const info = await this.client.getStop(stopId);
        if (info && Number.isFinite(info.lat) && Number.isFinite(info.lon)) {
            const coord = {latitude: info.lat, longitude: info.lon};
            this.stopCoordCache.set(stopId, coord);
            return coord;
        }
        return null;
    }

    private async resolveAgencyNodeIdForStop(
        stop: RaptorNearestStop,
        fallbackId: number
    ): Promise<number> {
        const {operator, gtfsStopId} = this.stopResolver.parseRaptorStopId(stop.stop_id);
        const lookedUp = await this.stopResolver.lookupAgencyNodeId(operator, gtfsStopId);
        return lookedUp ?? fallbackId;
    }

    /**
     * Foot OSRM for ranking; car OSRM for trip totals when rideshare applies.
     * When forceRideshare is true (address search), always use drive time/distance for access/egress.
     */
    private async resolveAddressAccessMetrics(
        from: Coordinate,
        to: Coordinate,
        rideOnDemandThresholdMiles?: number,
        forceRideshare = false
    ): Promise<AccessEgressMetrics | null> {
        const walk = await getTravelMetric({
            origin: from,
            destination: to,
            mode: "foot",
            provider: "osrm",
            snap: true,
            fallbackPolicy: "crow",
        });

        const walkSeconds = Number(walk?.durationSeconds);
        const walkMeters = Number(walk?.distanceMeters);
        if (!Number.isFinite(walkSeconds) || !Number.isFinite(walkMeters)) {
            return null;
        }

        const walkMiles = walkMeters / 1609.34;
        const offerRideOnDemand = forceRideshare
            || (rideOnDemandThresholdMiles != null && walkMiles > rideOnDemandThresholdMiles);

        let displaySeconds = Math.round(walkSeconds);
        let displayDistanceMeters = walkMeters;

        if (offerRideOnDemand) {
            const drive = await getTravelMetric({
                origin: from,
                destination: to,
                mode: "car",
                provider: "osrm",
                snap: true,
                fallbackPolicy: "crow",
            });
            const driveSeconds = Number(drive?.durationSeconds);
            const driveMeters = Number(drive?.distanceMeters);
            if (Number.isFinite(driveSeconds)) {
                displaySeconds = Math.max(0, Math.round(driveSeconds));
            }
            if (Number.isFinite(driveMeters)) {
                displayDistanceMeters = driveMeters;
            }
        }

        return {
            walkSeconds: Math.round(walkSeconds),
            walkDistanceMeters: walkMeters,
            offerRideOnDemand,
            displaySeconds,
            displayDistanceMeters,
        };
    }

    private deduplicateByKey(trips: RaptorGraphTrip[]): RaptorGraphTrip[] {
        const bestByKey = new Map<string, RaptorGraphTrip>();
        for (const trip of trips) {
            const key = trip.tripKey || JSON.stringify([
                trip.tripClassification,
                trip.tripIDs,
                trip.originalDepartureTime,
                trip.patternIDs,
            ]);
            const existing = bestByKey.get(key);
            if (!existing || this.tripScore(trip) < this.tripScore(existing)) {
                bestByKey.set(key, trip);
            }
        }
        return [...bestByKey.values()];
    }

    private uniqueTripCount(trips: RaptorGraphTrip[]): number {
        return this.deduplicateByKey(trips).length;
    }

    private totalWalkMinutes(t: RaptorGraphTrip): number {
        return (t.walkDurations?.[0] ?? 0) + (t.walkDurations?.[1] ?? 0);
    }

    private bestTotalWalkMinutes(trips: RaptorGraphTrip[]): number {
        if (!trips.length) return Number.POSITIVE_INFINITY;
        return Math.min(...trips.map(t => this.totalWalkMinutes(t)));
    }

    private bestWalkForClass(trips: RaptorGraphTrip[], cls: "Primary" | "Secondary" | "Tertiary"): number {
        const filtered = trips.filter(t => t.tripClassification === cls);
        if (!filtered.length) return Number.POSITIVE_INFINITY;
        return Math.min(...filtered.map(t => this.totalWalkMinutes(t)));
    }

    private toWalkMinutes(seconds: number): number {
        return Math.round((seconds / 60) * 100) / 100;
    }

    /** Lower is better: walking dominates, then duration, then transfers. */
    private tripScore(t: RaptorGraphTrip): number {
        const accessWalk = t.walkDurations?.[0] ?? 0;
        const egressWalk = t.walkDurations?.[1] ?? 0;
        const transit = (t.legTime ?? []).reduce((a, b) => a + b, 0);
        const transferWait = (t.transferTime ?? []).reduce((a, b) => a + b, 0);
        const transfers =
            t.tripClassification === "Tertiary" ? 2 :
                t.tripClassification === "Secondary" ? 1 : 0;
        return accessWalk * 8 + egressWalk * 8 + transit + transferWait + transfers * 5;
    }
}
