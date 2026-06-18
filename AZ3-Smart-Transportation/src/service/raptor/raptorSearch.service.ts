import {AgencyNodeDto, Coordinate} from "../../util/interface.utility";
import {AgencyNodeRepository} from "../../database_configuration/repository/agencyNode.repository";
import {RaptorClientService, RaptorNearestStop} from "./raptorClient.service";
import {RaptorStopResolverService} from "./raptorStopResolver.service";
import {RaptorGraphTrip} from "./raptorGraphAdapter.service";
import {
    RaptorStationMatrixSearch,
    RaptorStationMatrixInput,
    RaptorStationMatrixResult,
    RAPTOR_NEAREST_STATION_COUNT,
    RAPTOR_ADDRESS_MAX_STATION_COUNT,
    RAPTOR_AGENCY_NODE_STATION_COUNT,
    RAPTOR_ADDRESS_ACCESS_MAX_WALK_M,
    RAPTOR_AGENCY_NODE_MAX_WALK_M,
    RAPTOR_ADDRESS_CANDIDATE_POOL,
    RAPTOR_AGENCY_NODE_CANDIDATE_POOL,
} from "./raptorStationMatrixSearch.service";
export interface NodeResultLike {
    smallestDistanceNode: AgencyNodeDto;
    smallestDistance: number;
}

export class RaptorSearchService {
    private readonly client: RaptorClientService;
    private readonly stopResolver: RaptorStopResolverService;
    private readonly matrixSearch: RaptorStationMatrixSearch;

    constructor() {
        this.client = new RaptorClientService();
        this.stopResolver = new RaptorStopResolverService(this.client);
        this.matrixSearch = new RaptorStationMatrixSearch(this.client, this.stopResolver);
    }

    async searchStationMatrix(input: RaptorStationMatrixInput): Promise<RaptorStationMatrixResult> {
        return this.matrixSearch.search(input);
    }

    async findNearestStations(
        coordinates: Coordinate,
        count = RAPTOR_NEAREST_STATION_COUNT,
        useOsrmWalkRanking = false
    ): Promise<RaptorNearestStop[]> {
        if (useOsrmWalkRanking) {
            return this.matrixSearch.rankStopsByWalkingDistance(
                coordinates,
                RAPTOR_ADDRESS_MAX_STATION_COUNT,
                RAPTOR_ADDRESS_CANDIDATE_POOL,
                RAPTOR_ADDRESS_ACCESS_MAX_WALK_M,
                true
            );
        }
        return this.matrixSearch.rankStopsByWalkingDistance(
            coordinates,
            count || RAPTOR_AGENCY_NODE_STATION_COUNT,
            RAPTOR_AGENCY_NODE_CANDIDATE_POOL,
            RAPTOR_AGENCY_NODE_MAX_WALK_M,
            false
        );
    }

    /** Build AZ3 node result from the closest Raptor GTFS stop. */
    async buildNodeResultFromNearestStop(
        stop: RaptorNearestStop,
        fallbackNodeId: number | null
    ): Promise<NodeResultLike> {
        const {operator, gtfsStopId} = this.stopResolver.parseRaptorStopId(stop.stop_id);
        const agencyNodeId = await this.stopResolver.lookupAgencyNodeId(operator, gtfsStopId);

        if (agencyNodeId != null) {
            const repo = new AgencyNodeRepository();
            const node = await repo.findAgencyNodeByPK(agencyNodeId);
            if (node) {
                return {
                    smallestDistanceNode: node,
                    smallestDistance: stop.distance_m / 1609.34,
                };
            }
        }

        if (fallbackNodeId != null) {
            const repo = new AgencyNodeRepository();
            const node = await repo.findAgencyNodeByPK(fallbackNodeId);
            if (node) {
                return {
                    smallestDistanceNode: node,
                    smallestDistance: stop.distance_m / 1609.34,
                };
            }
        }

        const synthetic: AgencyNodeDto = {
            id: agencyNodeId ?? fallbackNodeId ?? 0,
            agencyNodeId: gtfsStopId,
            agencyNodeName: stop.name,
            description: stop.stop_id,
            latitude: stop.lat,
            longitude: stop.lon,
            agencyNodeType: "STATION",
            agencyAccountId: stop.agency_id,
            agencyParentNodeId: null,
            systemParentNodeId: null,
            zoneId: null,
            isOutOfService: false,
            nodeTemplateId: "",
        };

        return {
            smallestDistanceNode: synthetic,
            smallestDistance: stop.distance_m / 1609.34,
        };
    }

    async resolveStopForNode(node: AgencyNodeDto) {
        return this.stopResolver.resolveFromAgencyNode(node);
    }
}

export type {RaptorGraphTrip, RaptorStationMatrixInput, RaptorStationMatrixResult, RaptorNearestStop};
