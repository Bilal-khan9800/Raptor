import {sequelize, SystemNode} from "../pg.db"
import {SystemNodeDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class SystemNodeRepository {
    constructor() {
    }

    async createSystemNode(systemNodeToCreate: Record<string, any>, options?: Record<string, any>, transaction: Transaction | null = null): Promise<SystemNodeDto> {
        const createdSystemNode: SystemNode | null = await SystemNode.create(systemNodeToCreate, {
            ...options, ...(transaction ? {transaction} : {}),
        });
        return createdSystemNode as unknown as SystemNodeDto;
    }

    async findSystemNodes(whereConditionPaginated: Record<string, any>): Promise<SystemNodeDto[]> {
        try {
            const systemNodeList: SystemNode[] = await SystemNode.findAll(whereConditionPaginated);
            return systemNodeList.map(systemNode => systemNode.toJSON());
        } catch (error: any) {
            throw error;
        }
    }

    async findSystemNodeByPK(systemNodeId: string, options: Record<string, any> = {}): Promise<SystemNodeDto | null> {
        // if (attributes.length > 0) {
        const systemNode: SystemNode | null = await SystemNode.findByPk(systemNodeId, {...options});
        return systemNode?.toJSON() as SystemNodeDto ?? null;
        // }
        // const systemNode: SystemNode | null = await SystemNode.findByPk(systemNodeId);
        // return systemNode?.toJSON() as SystemNodeDto ?? null;
    }

    async updateSystemNode(
        systemNodeToUpdate: Record<string, any>, whereCondition: Record<string, any>,
        options?: Record<string, any>): Promise<void> {
        await SystemNode.update(systemNodeToUpdate, {where: whereCondition, ...options});
    }

    async countSystemNodes(whereCondition: Record<string, any>): Promise<number> {
        return await SystemNode.count(whereCondition);
    }

    async deleteSystemNode(destroyCondition: Record<string, any>, transaction: Transaction | null = null): Promise<number> {
        return await SystemNode.destroy({...destroyCondition, ...(transaction && {transaction: transaction})});
    }

    async findDistinctGroupByDtod(distinctGroupByConditionDtod: Record<string, any>): Promise<Array<SystemNodeDto>> {
        const distinctList: Array<SystemNode> = await SystemNode.findAll(distinctGroupByConditionDtod);
        return distinctList.map(distinctSystemNode => distinctSystemNode.toJSON());
    }

    async batchImportSystemNodes(systemNodeBatchData: Array<Record<string, any>>): Promise<boolean> {
        if (!systemNodeBatchData?.length) {
            return false;
        }
        const transaction = await sequelize.transaction();
        try {
            await SystemNode.bulkCreate(systemNodeBatchData, {
                validate: true,
                transaction
            });
            await transaction.commit();
            return true;
        } catch (error: any) {
            await transaction.rollback();
            return false;
        }
    }

    async batchUpsertSystemNodes(
        systemNodesBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [], transaction: Transaction | null = null
    ): Promise<void> {
        if (!systemNodesBatchData.length) return;

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }

            await SystemNode.bulkCreate(systemNodesBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true

            });
        } else {
            // Perform bulk create with duplicate ignoring
            await SystemNode.bulkCreate(systemNodesBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }
    }


    async AssociateNodeServiceToSystemNode(systemNodeId: number, serviceId: number): Promise<void> {

        await sequelize.models.systemNodes_nodeServices.create({
            systemNodeSystemNodeId: systemNodeId,
            nodeServiceNodeServiceId: serviceId
        })
    }

    async removeAssociatedNodeServiceFromSystemNode(systemNodeId: number, logoId: number): Promise<number> {

        return await sequelize.models.systemNodes_nodeServices.destroy({
            where: {
                systemNodeSystemNodeId: systemNodeId,
                nodeServiceNodeServiceId: logoId
            }
        })
    }

}