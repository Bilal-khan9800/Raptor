import {AgencyNodeDto} from "../../util/interface.utility";
import {AgencyNodeRepository} from "../../database_configuration/repository/agencyNode.repository";
import {AgencyAccountRepository} from "../../database_configuration/repository/agencyAccount.repository";
import {RaptorClientService, RaptorNearestStop} from "./raptorClient.service";

export interface ResolvedRaptorStop {
    raptorStopId: string;
    gtfsStopId: string;
    operator: string;
    agencyNodeId: number | null;
    lat: number;
    lon: number;
    name: string;
    source: "agency_node" | "nearest_gtfs" | "coordinates";
}

export class RaptorStopResolverService {
    private readonly raptorClient: RaptorClientService;
    private clipperCodeByAgencyId: Map<string, string> | null = null;
    private agencyNodeByRaptorStopId: Map<string, number> | null = null;

    constructor(raptorClient?: RaptorClientService) {
        this.raptorClient = raptorClient ?? new RaptorClientService();
    }

    private async loadAgencyMappings(): Promise<void> {
        if (this.clipperCodeByAgencyId) return;

        const agencyRepo = new AgencyAccountRepository();
        const agencies = await agencyRepo.findAgencyAccounts({
            where: {isGtfs: true},
            attributes: ["agencyAccountId", "clipperCode"],
        });

        this.clipperCodeByAgencyId = new Map();
        for (const agency of agencies) {
            const code = String(agency.clipperCode || "").trim().toUpperCase();
            if (code) {
                this.clipperCodeByAgencyId.set(agency.agencyAccountId, code);
            }
        }
    }

    private buildRaptorStopId(operator: string, gtfsStopId: string): string {
        return `${operator.trim().toUpperCase()}:${gtfsStopId.trim()}`;
    }

    parseRaptorStopId(raptorStopId: string): {operator: string; gtfsStopId: string} {
        const [operator, gtfsStopId] = raptorStopId.split(":", 2);
        return {operator: operator || "", gtfsStopId: gtfsStopId || raptorStopId};
    }

    async resolveFromAgencyNode(agencyNode: AgencyNodeDto): Promise<ResolvedRaptorStop | null> {
        await this.loadAgencyMappings();

        const operator = this.clipperCodeByAgencyId?.get(agencyNode.agencyAccountId);
        if (!operator) {
            return this.resolveFromCoordinates(
                agencyNode.latitude,
                agencyNode.longitude,
                agencyNode.id
            );
        }

        const raptorStopId = this.buildRaptorStopId(operator, agencyNode.agencyNodeId);
        return {
            raptorStopId,
            gtfsStopId: agencyNode.agencyNodeId,
            operator,
            agencyNodeId: agencyNode.id,
            lat: agencyNode.latitude,
            lon: agencyNode.longitude,
            name: agencyNode.agencyNodeName || agencyNode.description || raptorStopId,
            source: "agency_node",
        };
    }

    async resolveFromAgencyNodeId(agencyNodeId: number): Promise<ResolvedRaptorStop | null> {
        const repo = new AgencyNodeRepository();
        const node = await repo.findAgencyNodeByPK(agencyNodeId, [], [
            {association: "agencyAccount", attributes: ["agencyAccountId", "clipperCode"]},
        ]);
        if (!node) return null;
        return this.resolveFromAgencyNode(node);
    }

    async resolveFromCoordinates(
        lat: number,
        lon: number,
        preferredAgencyNodeId: number | null = null
    ): Promise<ResolvedRaptorStop | null> {
        const nearest = await this.raptorClient.findNearestStops(lat, lon, 3);
        if (!nearest.length) return null;

        const best = nearest[0];
        const {operator, gtfsStopId} = this.parseRaptorStopId(best.stop_id);
        const agencyNodeId = preferredAgencyNodeId ?? await this.lookupAgencyNodeId(operator, gtfsStopId);

        return {
            raptorStopId: best.stop_id,
            gtfsStopId,
            operator,
            agencyNodeId,
            lat: best.lat,
            lon: best.lon,
            name: best.name,
            source: preferredAgencyNodeId ? "agency_node" : "nearest_gtfs",
        };
    }

    async lookupAgencyNodeId(operator: string, gtfsStopId: string): Promise<number | null> {
        await this.loadAgencyMappings();

        const agencyAccountId = [...(this.clipperCodeByAgencyId?.entries() || [])]
            .find(([, code]) => code === operator.toUpperCase())?.[0];

        if (!agencyAccountId) return null;

        const cacheKey = this.buildRaptorStopId(operator, gtfsStopId);
        if (!this.agencyNodeByRaptorStopId) {
            this.agencyNodeByRaptorStopId = new Map();
        }
        if (this.agencyNodeByRaptorStopId.has(cacheKey)) {
            return this.agencyNodeByRaptorStopId.get(cacheKey)!;
        }

        const repo = new AgencyNodeRepository();
        const nodes = await repo.findAgencyNodes({
            where: {
                agencyAccountId,
                agencyNodeId: gtfsStopId,
            },
            attributes: ["id"],
            limit: 1,
        });

        const id = nodes[0]?.id ?? null;
        if (id != null) {
            this.agencyNodeByRaptorStopId.set(cacheKey, id);
        }
        return id;
    }

    async pickBestNearest(
        lat: number,
        lon: number,
        candidates: RaptorNearestStop[]
    ): Promise<RaptorNearestStop | null> {
        if (!candidates.length) {
            return (await this.raptorClient.findNearestStops(lat, lon, 1))[0] ?? null;
        }
        return candidates[0];
    }
}
