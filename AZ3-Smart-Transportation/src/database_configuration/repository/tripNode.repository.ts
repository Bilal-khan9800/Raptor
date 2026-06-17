import {Trip, TripNode} from "../pg.db"
import {TripNodeAssociatedTripDto} from "../../util/interface.utility";
import {Transaction} from "sequelize"

export class TripNodeRepository {
    constructor() {
    }

    async createTripNode(tripNodeToCreate: Record<string, any>, associations: Record<string, any>): Promise<TripNodeAssociatedTripDto> {
        const createdTripNode: TripNode | null = await TripNode.create(tripNodeToCreate, associations);
        return createdTripNode?.toJSON() as TripNodeAssociatedTripDto ?? null;
    }

    async findTripNodes(whereConditionPaginatedDtod: Record<string, any>): Promise<TripNodeAssociatedTripDto[]> {
        const tripNodeList: TripNode[] = await TripNode.findAll(whereConditionPaginatedDtod);

        return tripNodeList.map(tripNode => tripNode.toJSON());
    }

    async findTripNode(whereCondition: Record<string, any>): Promise<TripNodeAssociatedTripDto | null> {
        const tripNode: TripNode | null = await TripNode.findOne(whereCondition);

        return tripNode?.toJSON() ?? null;
    }

    async findTripNodeByPK(tripNodeId: number, attributes: Array<string> = []): Promise<TripNodeAssociatedTripDto | null> {
        if (attributes.length > 0) {
            const tripNode: TripNode | null = await TripNode.findByPk(tripNodeId, {attributes: attributes});
            return tripNode?.toJSON() as TripNodeAssociatedTripDto ?? null;
        }
        const tripNode: Trip | null = await Trip.findByPk(tripNodeId);
        return tripNode?.toJSON() as TripNodeAssociatedTripDto ?? null;
    }

    async deleteTripNode(destroyCondition: Record<string, any>): Promise<number> {
        return await TripNode.destroy(destroyCondition);
    }

    async bulkCreateTripNode(tripNodesToUpdate: Array<Record<string, any>>, options: Record<string, any>): Promise<void> {
        await TripNode.bulkCreate(tripNodesToUpdate, options);
    }

    async updateTripNode(tripNodeToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction): Promise<void> {
        await TripNode.update(tripNodeToUpdate, {where: whereCondition, transaction});
    }

    async countTripNodes(whereCondition: Record<string, any>): Promise<number> {
        return await TripNode.count(whereCondition);
    }

    async batchImportTripNodes(tripNodeBatchData: Array<Record<string, any>>, _opType: string | null = null): Promise<Array<Record<string, any>>> {
        if (!tripNodeBatchData?.length) {
            return [];
        }
        try {
            let options: any = {
                returning: ["tripNodeId", "rank", "tripId", "agencyNodeId"]
            }

            const createdTripNodesIds: Array<any> = await TripNode.bulkCreate(tripNodeBatchData, options);

            return createdTripNodesIds.map(tripNode => ({
                tripNodeId: tripNode.tripNodeId,
                agencyNodeId: tripNode.agencyNodeId,
                rank: tripNode.rank,
                tripId: tripNode.tripId
            }));

        } catch (error: any) {
            return [];
        }
    }

    async batchUpsertTripNodes(
        tripNodeBatchData: Array<Record<string, any>>,
        isInsert: boolean = false,
        conflictAttributes: string[] = [],
        updateAttributes: string[] = [],
        returnAttributes: string[] = [],
        transaction: Transaction | null = null
    ): Promise<Array<Record<string, any>>> {
        if (!tripNodeBatchData.length) return [];

        let createdTripNodes: Array<any> = [];

        if (!isInsert) {

            createdTripNodes = await TripNode.bulkCreate(tripNodeBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        } else {
            // Perform bulk create with duplicate ignoring
            createdTripNodes = await TripNode.bulkCreate(tripNodeBatchData, {
                ...(transaction ? {transaction} : {}),
                // ignoreDuplicates: true,
                // conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }

        // Map the created trip nodes to the desired structure
        return createdTripNodes.map(tripNode => ({
            tripNodeId: tripNode.tripNodeId,
            rank: tripNode.rank,
            tripId: tripNode.tripId,
            agencyNodeId: tripNode.agencyNodeId
        }));
    }


}