import pLimit from "p-limit";
import {Coordinate} from "../../util/interface.utility";
import {getTravelMetric} from "../../util/helper.utility";
import {RaptorClientService, RaptorNearestStop} from "./raptorClient.service";
import {RaptorStopResolverService} from "./raptorStopResolver.service";
import {
    RaptorGraphAdapterService,
    RaptorGraphTrip,
    RaptorSearchTaskContext,
} from "./raptorGraphAdapter.service";

export const RAPTOR_NEAREST_STATION_COUNT = 3;
/** Haversine pre-filter pool before OSRM ranks by actual walking distance. */
export const RAPTOR_STOP_CANDIDATE_POOL = 18;
export const RAPTOR_MAX_CANDIDATE_WALK_M = 3200;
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
        count = RAPTOR_NEAREST_STATION_COUNT,
        candidatePool = RAPTOR_STOP_CANDIDATE_POOL
    ): Promise<RaptorNearestStop[]> {
        const candidates = await this.client.findNearestStops(
            coordinates.latitude,
            coordinates.longitude,
            candidatePool,
            RAPTOR_MAX_CANDIDATE_WALK_M
        );
        if (!candidates.length) return [];

        const osrmLimit = pLimit(6);
        const ranked: RankedStopWalk[] = await Promise.all(
            candidates.map(stop =>
                osrmLimit(async () => {
                    const walk = await this.resolveFootWalkOnly(
                        coordinates,
                        {latitude: stop.lat, longitude: stop.lon}
                    );
                    return {
                        stop,
                        walkSeconds: walk?.walkSeconds ?? Number.POSITIVE_INFINITY,
                        walkMeters: walk?.walkDistanceMeters ?? stop.distance_m,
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

    async search(input: RaptorStationMatrixInput): Promise<RaptorStationMatrixResult> {
        const stationCount = input.nearestStationCount ?? RAPTOR_NEAREST_STATION_COUNT;
        const departureHms = RaptorGraphAdapterService.extractDepartureHms(input.departureDateTime);
        const flexSec = RaptorGraphAdapterService.flexibilityToSeconds(input.departureFlexibilityMinutes);
        const serviceDate = RaptorGraphAdapterService.extractServiceDate(input.departureDateTime);
        const addressSearch = input.useOriginAddressWalk || input.useDestinationAddressWalk;

        const [originStops, destinationStops] = await Promise.all([
            addressSearch
                ? this.rankStopsByWalkingDistance(input.originCoordinates, stationCount)
                : this.client.findNearestStops(
                    input.originCoordinates.latitude,
                    input.originCoordinates.longitude,
                    stationCount
                ),
            addressSearch
                ? this.rankStopsByWalkingDistance(input.destinationCoordinates, stationCount)
                : this.client.findNearestStops(
                    input.destinationCoordinates.latitude,
                    input.destinationCoordinates.longitude,
                    stationCount
                ),
        ]);

        if (!originStops.length || !destinationStops.length) {
            console.warn("[RaptorMatrix] No nearest GTFS stops for origin or destination");
            return {trips: [], originStops, destinationStops, pairSearches: 0, rawJourneyCount: 0};
        }

        console.log(
            "[RaptorMatrix] OSRM-ranked stops — origin:",
            originStops.map(s => `${s.stop_id} (${Math.round(s.distance_m)}m walk)`).join(", "),
            "| dest:",
            destinationStops.map(s => `${s.stop_id} (${Math.round(s.distance_m)}m walk)`).join(", ")
        );

        const originWalkByStop = new Map<string, AccessEgressMetrics>();
        const destWalkByStop = new Map<string, AccessEgressMetrics>();

        if (input.useOriginAddressWalk) {
            await Promise.all(originStops.map(async stop => {
                const m = await this.resolveFootWalkOnly(
                    input.originCoordinates,
                    {latitude: stop.lat, longitude: stop.lon},
                    input.rideOnDemandTriggerDistanceMiles
                );
                if (m) originWalkByStop.set(stop.stop_id, m);
            }));
        }
        if (input.useDestinationAddressWalk) {
            await Promise.all(destinationStops.map(async stop => {
                const m = await this.resolveFootWalkOnly(
                    {latitude: stop.lat, longitude: stop.lon},
                    input.destinationCoordinates,
                    input.rideOnDemandTriggerDistanceMiles
                );
                if (m) destWalkByStop.set(stop.stop_id, m);
            }));
        }

        const pairs: ScoredPair[] = [];
        for (const origin of originStops) {
            for (const destination of destinationStops) {
                const access = originWalkByStop.get(origin.stop_id);
                const egress = destWalkByStop.get(destination.stop_id);
                const accessWalkMin = access ? access.walkSeconds / 60 : 0;
                const egressWalkMin = egress ? egress.walkSeconds / 60 : 0;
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

        const searchLimit = pLimit(4);
        const allGraphTrips: RaptorGraphTrip[] = [];
        let rawJourneyCount = 0;
        let pairsSearched = 0;
        let foundDirect = false;
        let foundOneTransfer = false;

        for (const pair of pairs) {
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
                await this.refineTripAddressWalks(trip, input);
                allGraphTrips.push(trip);
            }

            const bestWalkMin = this.bestTotalWalkMinutes(allGraphTrips);
            if (bestWalkMin <= ACCEPTABLE_TOTAL_WALK_MIN && foundDirect) {
                console.log(`[RaptorMatrix] Early stop: acceptable direct walk (${bestWalkMin.toFixed(1)} min) after ${pairsSearched} pair(s)`);
                break;
            }

            if (foundDirect && !foundOneTransfer && pairsSearched >= pairs.length) {
                console.log("[RaptorMatrix] Direct routes found but no 1-transfer alternatives — skipping further expansion");
                break;
            }

            if (foundDirect && !foundOneTransfer && pair.totalWalkMin > LONG_TOTAL_WALK_MIN && pairsSearched < pairs.length) {
                continue;
            }

            if (foundDirect && foundOneTransfer) {
                const directWalk = this.bestWalkForClass(allGraphTrips, "Primary");
                const transferWalk = this.bestWalkForClass(allGraphTrips, "Secondary");
                if (directWalk > LONG_TOTAL_WALK_MIN && transferWalk < directWalk && bestWalkMin <= ACCEPTABLE_TOTAL_WALK_MIN) {
                    console.log("[RaptorMatrix] Early stop: 1-transfer improves long direct walk");
                    break;
                }
            }
        }

        const deduped = this.deduplicateByKey(allGraphTrips);

        console.log(
            `[RaptorMatrix] ${pairsSearched}/${pairs.length} pairs searched, ` +
            `${rawJourneyCount} raw journeys → ${deduped.length} unique routes (all transfer counts)`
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
                window_before_sec: ctx.flexSec,
                window_after_sec: ctx.flexSec,
                max_results: 25,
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
                accessWalkSeconds: originAccess?.walkSeconds ?? null,
                accessWalkMeters: originAccess?.walkDistanceMeters ?? null,
                egressWalkSeconds: destEgress?.walkSeconds ?? null,
                egressWalkMeters: destEgress?.walkDistanceMeters ?? null,
                offerPreTransitRideOnDemand: originAccess?.offerRideOnDemand ?? false,
                offerPostTransitRideOnDemand: destEgress?.offerRideOnDemand ?? false,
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

    /** OSRM walk from address to actual first/last transit boarding stops. */
    private async refineTripAddressWalks(trip: RaptorGraphTrip, input: RaptorStationMatrixInput): Promise<void> {
        const transitLegs = trip._raptorTransitLegs;
        if (!transitLegs?.length) return;

        if (input.useOriginAddressWalk) {
            const boardingCoord = await this.getStopCoordinate(transitLegs[0].from_stop_id);
            if (boardingCoord) {
                const access = await this.resolveFootWalkOnly(
                    input.originCoordinates,
                    boardingCoord,
                    input.rideOnDemandTriggerDistanceMiles
                );
                if (access) {
                    trip.walkDurations = trip.walkDurations ?? [0, 0];
                    trip.walkDistances = trip.walkDistances ?? [0, 0];
                    trip.walkDurations[0] = this.toWalkMinutes(access.walkSeconds);
                    trip.walkDistances[0] = access.walkDistanceMeters;
                    trip.offerPreTransitRideOnDemand = access.offerRideOnDemand;
                }
            }
        }

        if (input.useDestinationAddressWalk) {
            const alightCoord = await this.getStopCoordinate(
                transitLegs[transitLegs.length - 1].to_stop_id
            );
            if (alightCoord) {
                const egress = await this.resolveFootWalkOnly(
                    alightCoord,
                    input.destinationCoordinates,
                    input.rideOnDemandTriggerDistanceMiles
                );
                if (egress) {
                    trip.walkDurations = trip.walkDurations ?? [0, 0];
                    trip.walkDistances = trip.walkDistances ?? [0, 0];
                    trip.walkDurations[1] = this.toWalkMinutes(egress.walkSeconds);
                    trip.walkDistances[1] = egress.walkDistanceMeters;
                    trip.offerPostTransitRideOnDemand = egress.offerRideOnDemand;
                }
            }
        }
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

    /** Always record foot walk; ride-on-demand is a separate flag only. */
    private async resolveFootWalkOnly(
        from: Coordinate,
        to: Coordinate,
        rideOnDemandThresholdMiles?: number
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
        const offerRideOnDemand = rideOnDemandThresholdMiles != null
            && walkMiles > rideOnDemandThresholdMiles;

        return {
            walkSeconds: Math.round(walkSeconds),
            walkDistanceMeters: walkMeters,
            offerRideOnDemand,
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
