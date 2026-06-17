import {DateTime} from "luxon";
import {
    AgencyNodeDto,
    TripDto,
    TripNodeAssociatedTripDto,
} from "../../util/interface.utility";
import {TripRepository} from "../../database_configuration/repository/trip.repository";
import {Az3RaptorSearchResponse, RaptorJourney, RaptorLeg} from "./raptorClient.service";
import {RaptorStopResolverService} from "./raptorStopResolver.service";

export interface RaptorSearchTaskContext {
    depth: string;
    combination: number;
    originNodeId: number;
    destinationNodeId: number;
    originLat?: number;
    originLon?: number;
    destinationLat?: number;
    destinationLon?: number;
    anchorOriginToDepthOriginNodeDuration?: number | null;
    anchorOriginToDepthOriginNodeDistance?: number | null;
    depthDestinationNodeToAnchorDestinationDuration?: number | null;
    depthDestinationNodeToAnchorDestinationDistance?: number | null;
    /** OSRM walk address → boarding stop (preferred over anchor fields). */
    accessWalkSeconds?: number | null;
    accessWalkMeters?: number | null;
    egressWalkSeconds?: number | null;
    egressWalkMeters?: number | null;
    /** OSRM walk distance; use for display node selection on address search. */
    offerPreTransitRideOnDemand?: boolean;
    offerPostTransitRideOnDemand?: boolean;
    /** When true, prefer address-anchored walk over Raptor internal walk legs. */
    useAddressAnchoredWalk?: boolean;
    serviceDate: string;
}

export interface RaptorGraphTrip {
    tripClassification: "Primary" | "Secondary" | "Tertiary";
    tripIDs: number[];
    patternIDs: string[];
    stopRanks: number[];
    walkDurations: number[];
    walkDistances: number[];
    legTime: number[];
    transferTime: number[];
    transferWalkDurations: number[];
    transferWalkDistances: number[];
    riderSelectedAgencyNodes: number[];
    originDestinationPairSelected: number;
    originalDepartureArrivalDateTimes: string[];
    adjustedDepartureArrivalDateTimes: string[];
    legRiderDepartureDates: string[];
    tripDates: string[];
    addedDelay: number[];
    combination: number;
    searchDepthCode: string;
    offerPreTransitRideOnDemand: boolean;
    offerPostTransitRideOnDemand: boolean;
    tripKey: string;
    originalDepartureTime: string;
    originalArrivalTime: string;
    _raptorSourceStopId?: string;
    _raptorTargetStopId?: string;
    _raptorTransitLegs?: RaptorLeg[];
}

export class RaptorGraphAdapterService {
    private readonly stopResolver: RaptorStopResolverService;
    private readonly tripRepository: TripRepository;

    constructor(stopResolver?: RaptorStopResolverService) {
        this.stopResolver = stopResolver ?? new RaptorStopResolverService();
        this.tripRepository = new TripRepository();
    }

    async convertSearchResponse(
        response: Az3RaptorSearchResponse,
        context: RaptorSearchTaskContext
    ): Promise<RaptorGraphTrip[]> {
        const graphTrips: RaptorGraphTrip[] = [];

        for (const journey of response.journeys) {
            const graphTrip = await this.journeyToGraphTrip(journey, context, response);
            if (graphTrip) graphTrips.push(graphTrip);
        }

        return graphTrips;
    }

    private legDurationMinutes(leg: RaptorLeg): number {
        let durationSec = leg.arrival_time - leg.departure_time;
        if (durationSec < 0) durationSec += 86400;
        return Math.round((durationSec / 60) * 100) / 100;
    }

    private walkDistanceMeters(durationSec: number): number {
        const walkSpeedMps = 1.1;
        return Math.round(durationSec * walkSpeedMps);
    }

    private combineDateTime(serviceDate: string, hms: string): string {
        const time = hms.length === 5 ? `${hms}:00` : hms;
        return `${serviceDate}T${time}`;
    }

    private classificationFromTransfers(numTransfers: number): "Primary" | "Secondary" | "Tertiary" {
        if (numTransfers <= 0) return "Primary";
        if (numTransfers === 1) return "Secondary";
        return "Tertiary";
    }

    private async journeyToGraphTrip(
        journey: RaptorJourney,
        context: RaptorSearchTaskContext,
        response: Az3RaptorSearchResponse
    ): Promise<RaptorGraphTrip | null> {
        const legs = journey.legs || [];
        const transitLegs = legs.filter(l => l.type === "transit");
        if (!transitLegs.length) return null;

        const classification = this.classificationFromTransfers(journey.num_transfers);

        const firstLeg = legs[0];
        const lastLeg = legs[legs.length - 1];

        let originWalkMin = 0;
        let destWalkMin = 0;
        let originWalkM = 0;
        let destWalkM = 0;

        if (firstLeg?.type === "walk" && !context.useAddressAnchoredWalk) {
            const sec = firstLeg.arrival_time - firstLeg.departure_time;
            originWalkMin = this.legDurationMinutes(firstLeg);
            originWalkM = this.walkDistanceMeters(sec >= 0 ? sec : sec + 86400);
        } else if (context.accessWalkSeconds != null) {
            originWalkMin = Math.round((context.accessWalkSeconds / 60) * 100) / 100;
            originWalkM = context.accessWalkMeters ?? 0;
        } else if (context.anchorOriginToDepthOriginNodeDuration) {
            originWalkMin = Math.round((context.anchorOriginToDepthOriginNodeDuration / 60) * 100) / 100;
            originWalkM = context.anchorOriginToDepthOriginNodeDistance ?? 0;
        }

        if (lastLeg?.type === "walk" && !context.useAddressAnchoredWalk) {
            const sec = lastLeg.arrival_time - lastLeg.departure_time;
            destWalkMin = this.legDurationMinutes(lastLeg);
            destWalkM = this.walkDistanceMeters(sec >= 0 ? sec : sec + 86400);
        } else if (context.egressWalkSeconds != null) {
            destWalkMin = Math.round((context.egressWalkSeconds / 60) * 100) / 100;
            destWalkM = context.egressWalkMeters ?? 0;
        } else if (context.depthDestinationNodeToAnchorDestinationDuration) {
            destWalkMin = Math.round((context.depthDestinationNodeToAnchorDestinationDuration / 60) * 100) / 100;
            destWalkM = context.depthDestinationNodeToAnchorDestinationDistance ?? 0;
        }

        const transferWalkDurations: number[] = [];
        const transferWalkDistances: number[] = [];
        const transferTimes: number[] = [0];
        const legTimes: number[] = [];
        const patternIDs: string[] = [];
        const tripIdsForHydration: string[] = [];
        const stopPairs: Array<{fromStop: string; toStop: string}> = [];

        for (let i = 0; i < legs.length; i++) {
            const leg = legs[i];
            if (leg.type === "transit") {
                legTimes.push(this.legDurationMinutes(leg));
                patternIDs.push(String(leg.route_id || leg.route_name || "unknown"));
                tripIdsForHydration.push(leg.gtfs_trip_id || this.stopResolver.parseRaptorStopId(leg.trip_id || "").gtfsStopId);
                stopPairs.push({fromStop: leg.from_stop_id, toStop: leg.to_stop_id});

                const next = legs[i + 1];
                if (next?.type === "walk") {
                    const walkSec = next.arrival_time - next.departure_time;
                    transferWalkDurations.push(this.legDurationMinutes(next));
                    transferWalkDistances.push(this.walkDistanceMeters(walkSec >= 0 ? walkSec : walkSec + 86400));
                } else {
                    transferWalkDurations.push(0);
                    transferWalkDistances.push(0);
                }

                if (i + 2 < legs.length && legs[i + 2]?.type === "transit") {
                    const waitSec = legs[i + 2].departure_time - leg.arrival_time;
                    transferTimes.push(Math.max(0, Math.round(((waitSec >= 0 ? waitSec : waitSec + 86400) / 60) * 100) / 100));
                }
            }
        }

        while (transferTimes.length < transitLegs.length) {
            transferTimes.push(0);
        }

        const hydrated = await this.hydrateTrips(tripIdsForHydration, stopPairs);
        const tripIDs = hydrated.map(h => h.postgresTripId);
        const stopRanks = hydrated.flatMap(h => [h.originRank, h.destinationRank]);

        const originAgencyNode = await this.resolveAgencyNodeForStop(transitLegs[0].from_stop_id, context.originNodeId);
        const destAgencyNode = await this.resolveAgencyNodeForStop(
            transitLegs[transitLegs.length - 1].to_stop_id,
            context.destinationNodeId
        );

        const dateTimes: string[] = [];
        for (const leg of transitLegs) {
            dateTimes.push(this.combineDateTime(context.serviceDate, leg.departure_time_hms));
            dateTimes.push(this.combineDateTime(context.serviceDate, leg.arrival_time_hms));
        }

        const tripKey = [
            classification,
            context.depth,
            tripIDs.join("-"),
            dateTimes[0] ?? "",
        ].join("|");

        return {
            tripClassification: classification,
            tripIDs,
            patternIDs,
            stopRanks,
            walkDurations: [originWalkMin, destWalkMin],
            walkDistances: [originWalkM, destWalkM],
            legTime: legTimes,
            transferTime: transferTimes,
            transferWalkDurations,
            transferWalkDistances,
            riderSelectedAgencyNodes: [originAgencyNode, destAgencyNode],
            originDestinationPairSelected: 0,
            originalDepartureArrivalDateTimes: dateTimes,
            adjustedDepartureArrivalDateTimes: [...dateTimes],
            legRiderDepartureDates: transitLegs.map(() => context.serviceDate),
            tripDates: transitLegs.map(() => context.serviceDate),
            addedDelay: transitLegs.map(leg => (leg.delay_seconds ?? 0) / 60),
            combination: context.combination,
            searchDepthCode: context.depth,
            offerPreTransitRideOnDemand: Boolean(context.offerPreTransitRideOnDemand),
            offerPostTransitRideOnDemand: Boolean(context.offerPostTransitRideOnDemand),
            tripKey,
            originalDepartureTime: dateTimes[0] ?? "",
            originalArrivalTime: dateTimes[dateTimes.length - 1] ?? "",
            _raptorSourceStopId: response.source_stop_id,
            _raptorTargetStopId: response.target_stop_id,
            _raptorTransitLegs: transitLegs,
        };
    }

    private async resolveAgencyNodeForStop(raptorStopId: string, fallbackId: number): Promise<number> {
        const {operator, gtfsStopId} = this.stopResolver.parseRaptorStopId(raptorStopId);
        const lookedUp = await this.stopResolver.lookupAgencyNodeId(operator, gtfsStopId);
        return lookedUp ?? fallbackId;
    }

    private async hydrateTrips(
        gtfsTripIds: string[],
        stopPairs: Array<{fromStop: string; toStop: string}>
    ): Promise<Array<{postgresTripId: number; originRank: number; destinationRank: number}>> {
        const uniqueGtfsIds = [...new Set(gtfsTripIds.filter(Boolean))];
        if (!uniqueGtfsIds.length) {
            return gtfsTripIds.map((_, i) => ({
                postgresTripId: -(i + 1),
                originRank: 1,
                destinationRank: 2,
            }));
        }

        const dbTrips = await this.tripRepository.findTrips({
            where: {tripId: uniqueGtfsIds},
            include: [
                {
                    association: "tripNodes",
                    required: true,
                    attributes: ["rank", "agencyNodeId", "departureTime", "arrivalTime"],
                    include: [{
                        association: "agencyNode",
                        required: true,
                        attributes: ["id", "agencyNodeId", "agencyAccountId"],
                        include: [{
                            association: "agencyAccount",
                            attributes: ["clipperCode"],
                        }],
                    }],
                },
            ],
        });

        const tripByGtfsId = new Map<string, TripDto>();
        for (const trip of dbTrips) {
            tripByGtfsId.set(String(trip.tripId), trip);
        }

        const results: Array<{postgresTripId: number; originRank: number; destinationRank: number}> = [];

        for (let i = 0; i < gtfsTripIds.length; i++) {
            const gtfsId = gtfsTripIds[i];
            const pair = stopPairs[i];
            const dbTrip = tripByGtfsId.get(gtfsId);

            if (!dbTrip) {
                results.push({postgresTripId: -(i + 1000), originRank: 1, destinationRank: 2});
                continue;
            }

            const {operator: fromOp, gtfsStopId: fromGtfs} = this.stopResolver.parseRaptorStopId(pair.fromStop);
            const {operator: toOp, gtfsStopId: toGtfs} = this.stopResolver.parseRaptorStopId(pair.toStop);

            const originRank = this.findRankForStop(dbTrip, fromOp, fromGtfs);
            const destRank = this.findRankForStop(dbTrip, toOp, toGtfs);

            results.push({
                postgresTripId: dbTrip.id,
                originRank: originRank ?? 1,
                destinationRank: destRank ?? (dbTrip.tripNodes?.length ?? 2),
            });
        }

        return results;
    }

    private findRankForStop(trip: TripDto, operator: string, gtfsStopId: string): number | null {
        const nodes = trip.tripNodes as TripNodeAssociatedTripDto[] | undefined;
        if (!nodes?.length) return null;

        for (const node of nodes) {
            const agencyNode = node.agencyNode as AgencyNodeDto | undefined;
            if (!agencyNode) continue;
            const clipper = (agencyNode as any).agencyAccount?.clipperCode;
            if (String(agencyNode.agencyNodeId) === gtfsStopId) {
                if (!clipper || String(clipper).toUpperCase() === operator.toUpperCase()) {
                    return Number(node.rank);
                }
            }
        }
        return null;
    }

    static extractServiceDate(departureDateTime: string): string {
        const dt = DateTime.fromISO(departureDateTime, {zone: "America/Los_Angeles"});
        if (dt.isValid) return dt.toFormat("yyyy-MM-dd");
        return departureDateTime.slice(0, 10);
    }

    static extractDepartureHms(departureDateTime: string): string {
        const dt = DateTime.fromISO(departureDateTime, {zone: "America/Los_Angeles"});
        if (dt.isValid) return dt.toFormat("HH:mm:ss");
        const match = departureDateTime.match(/T(\d{2}:\d{2}:\d{2})/);
        return match?.[1] ?? "08:00:00";
    }

    static flexibilityToSeconds(minutes: number): number {
        return Math.max(0, Math.round(minutes * 60));
    }
}
