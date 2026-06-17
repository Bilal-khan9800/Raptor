import {AgencyNode, sequelize} from "../pg.db"
import {AgencyNodeDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class AgencyNodeRepository {
    constructor() {
    }

    async createAgencyNode(agencyNodeToCreate: Record<string, any>, associations: Record<string, any>): Promise<AgencyNodeDto> {
        const createdAgencyNode: AgencyNode | null = await AgencyNode.create(agencyNodeToCreate, associations);
        return createdAgencyNode as unknown as AgencyNodeDto;
    }

    async findAgencyNodes(whereConditionPaginated: Record<string, any>, options: Record<string, any> = {}): Promise<AgencyNodeDto[]> {
        const agencyNodeList: AgencyNode[] = await AgencyNode.findAll({...whereConditionPaginated, ...options});
        return agencyNodeList.map(agencyNode => agencyNode.toJSON());
    }

    async findAgencyNodeByPK(agencyNodeId: number, attributes: Array<string> = [], associations: Record<string, any> = []): Promise<AgencyNodeDto | null> {
        if (attributes.length > 0) {
            const agencyNode: AgencyNode | null = await AgencyNode.findByPk(agencyNodeId, {
                attributes: attributes,
                include: associations
            });
            return agencyNode?.toJSON() as AgencyNodeDto ?? null;
        }
        const agencyNode: AgencyNode | null = await AgencyNode.findByPk(agencyNodeId);
        return agencyNode?.toJSON() as AgencyNodeDto ?? null;
    }

    async updateAgencyNode(agencyNodeToUpdate: Record<string, any>, whereCondition: Record<string, any>, options: Record<string, any> = {}, transaction: Transaction | null = null): Promise<void> {
        await AgencyNode.update(agencyNodeToUpdate, {where: whereCondition, ...options, ...(transaction && {transaction: transaction})});
    }

    async countAgencyNodes(whereCondition: Record<string, any>): Promise<number> {
        return await AgencyNode.count(whereCondition);
    }

    async deleteAgencyNode(destroyCondition: Record<string, any>, options: Record<string, any> = {}): Promise<number> {
        return await AgencyNode.destroy({where: destroyCondition, ...options})
    }

    async findDistinctGroupByDtod(distinctGroupByConditionDtod: Record<string, any>): Promise<Array<AgencyNodeDto>> {
        const distinctList: Array<AgencyNode> = await AgencyNode.findAll(distinctGroupByConditionDtod);
        return distinctList.map(distinctAgencyNode => distinctAgencyNode.toJSON());
    }

    async batchImportAgencyNodes(agencyNodes: Array<Record<string, any>>): Promise<Map<string, Record<string, any>>> {
        if (!agencyNodes?.length) {
            return new Map();
        }
        const transaction = await sequelize.transaction();

        try {
            // Perform bulk insertion and return inserted rows
            const insertedNodes: Array<any> = await AgencyNode.bulkCreate(agencyNodes, {
                transaction,
                returning: ["id", "agencyNodeId"]
            });

            await transaction.commit();
            return new Map(
                insertedNodes.map(createdNode => [
                    createdNode.agencyNodeId,
                    {
                        id: createdNode.id,
                    }
                ])
            );
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    }

    async batchUpsertAgencyNodes(
        agencyNodeBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [],
        fields: string[] = [],
        transaction: Transaction | null = null,
    ): Promise<Map<string, Record<string, any>>> {
        if (!agencyNodeBatchData.length) return new Map();

        let createdNodes: Array<any> = [];

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }
            createdNodes = await AgencyNode.bulkCreate(agencyNodeBatchData, {
                ...(transaction ? {transaction} : {}),
                ...(fields.length ? {fields} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        } else {
            // Perform bulk create with duplicate ignoring
            createdNodes = await AgencyNode.bulkCreate(agencyNodeBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }

        return new Map(
            createdNodes.map(createdNode => [
                createdNode.agencyNodeId,
                {
                    id: createdNode.id,
                }
            ])
        );
    }

    // async AssociateServiceToAgencyNode(agencyNodeId: number, serviceId: number): Promise<void> {
    //     await sequelize.models.agencyNodes_nodeServices.create({
    //         agencyNodeAgencyNodeId: agencyNodeId,
    //         nodeServiceNodeServiceId: serviceId
    //     })
    // }
    //
    // async removeAssociatedServiceFromAgencyNode(agencyNodeId: number, serviceId: number): Promise<number> {
    //     return await sequelize.models.agencyNodes_nodeServices.destroy({
    //         where: {
    //             agencyNodeAgencyNodeId: agencyNodeId,
    //             nodeServiceNodeServiceId: serviceId
    //         }
    //     })
    // }
}