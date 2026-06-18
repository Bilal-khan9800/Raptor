import {TripDto, TripNodeAssociatedTripDto} from "../../util/interface.utility";
import {RaptorClientService, RaptorLeg} from "./raptorClient.service";
import {RaptorStopResolverService} from "./raptorStopResolver.service";

let syntheticIdCounter = -1;

export class RaptorSyntheticTripBuilder {
    private readonly stopResolver: RaptorStopResolverService;
    private readonly raptorClient: RaptorClientService;

    constructor(stopResolver?: RaptorStopResolverService, raptorClient?: RaptorClientService) {
        this.stopResolver = stopResolver ?? new RaptorStopResolverService();
        this.raptorClient = raptorClient ?? new RaptorClientService();
    }

    private async resolveStopCoords(
        stopId: string,
        agencyNodeId: number | null
    ): Promise<{latitude: number; longitude: number}> {
        const fromRaptor = await this.raptorClient.getStop(stopId);
        if (fromRaptor && Number.isFinite(fromRaptor.lat) && Number.isFinite(fromRaptor.lon)) {
            return {latitude: fromRaptor.lat, longitude: fromRaptor.lon};
        }
        if (agencyNodeId) {
            const resolved = await this.stopResolver.resolveFromAgencyNodeId(agencyNodeId);
            if (resolved && Number.isFinite(resolved.lat) && Number.isFinite(resolved.lon)) {
                return {latitude: resolved.lat, longitude: resolved.lon};
            }
        }
        return {latitude: 0, longitude: 0};
    }

    async buildFromLeg(leg: RaptorLeg, _serviceDate: string): Promise<TripDto> {
        const id = syntheticIdCounter--;
        const {operator, gtfsStopId: fromGtfs} = this.stopResolver.parseRaptorStopId(leg.from_stop_id);
        const {gtfsStopId: toGtfs} = this.stopResolver.parseRaptorStopId(leg.to_stop_id);

        const fromAgencyNodeId = await this.stopResolver.lookupAgencyNodeId(operator, fromGtfs);
        const toAgencyNodeId = await this.stopResolver.lookupAgencyNodeId(
            this.stopResolver.parseRaptorStopId(leg.to_stop_id).operator,
            toGtfs
        );

        const [fromCoords, toCoords] = await Promise.all([
            this.resolveStopCoords(leg.from_stop_id, fromAgencyNodeId),
            this.resolveStopCoords(leg.to_stop_id, toAgencyNodeId),
        ]);

        const tripNodes: TripNodeAssociatedTripDto[] = [
            {
                tripNodeId: id * 10 - 1,
                rank: 1,
                arrivalTime: leg.departure_time_hms,
                departureTime: leg.departure_time_hms,
                arrivalDay: 0,
                departureDay: 0,
                agencyNodeId: fromAgencyNodeId ?? 0,
                agencyNode: {
                    id: fromAgencyNodeId ?? 0,
                    agencyNodeId: fromGtfs,
                    agencyNodeName: leg.from_stop_id,
                    latitude: fromCoords.latitude,
                    longitude: fromCoords.longitude,
                } as any,
            } as TripNodeAssociatedTripDto,
            {
                tripNodeId: id * 10 - 2,
                rank: 2,
                arrivalTime: leg.arrival_time_hms,
                departureTime: leg.arrival_time_hms,
                arrivalDay: 0,
                departureDay: 0,
                agencyNodeId: toAgencyNodeId ?? 0,
                agencyNode: {
                    id: toAgencyNodeId ?? 0,
                    agencyNodeId: toGtfs,
                    agencyNodeName: leg.to_stop_id,
                    latitude: toCoords.latitude,
                    longitude: toCoords.longitude,
                } as any,
            } as TripNodeAssociatedTripDto,
        ];

        return {
            id,
            tripId: leg.gtfs_trip_id || String(leg.trip_id || `raptor-${id}`),
            tripName: leg.route_name || leg.route_id || "Transit",
            departureTime: leg.departure_time_hms,
            capacity: null,
            maxWait: null,
            status: "ACTIVE",
            fixedTrip: true,
            departureFlexibility: 0,
            headSign: leg.route_name || null,
            direction: null,
            serviceId: 0,
            shapeId: null,
            routeId: 0,
            route: {
                routeId: 0,
                routeShortName: leg.route_name || operator,
                routeLongName: leg.route_name || leg.route_id || operator,
                routeAccount: {
                    accountId: 0,
                    agencyAccountId: operator,
                    patronAccountId: null,
                },
            } as any,
            originNodeId: fromAgencyNodeId ?? 0,
            destinationNodeId: toAgencyNodeId ?? 0,
            tripNodes,
        };
    }

    async buildMapForGraphTrips(graphTrips: any[], serviceDate: string): Promise<Record<number, TripDto>> {
        const map: Record<number, TripDto> = {};
        for (const graphTrip of graphTrips) {
            const legs: RaptorLeg[] = graphTrip._raptorTransitLegs || [];
            const tripIds: number[] = graphTrip.tripIDs || [];
            for (let i = 0; i < tripIds.length; i++) {
                const tid = tripIds[i];
                if (tid >= 0 || map[tid]) continue;
                const leg = legs[i];
                if (!leg) continue;
                map[tid] = await this.buildFromLeg(leg, serviceDate);
            }
        }
        return map;
    }
}
