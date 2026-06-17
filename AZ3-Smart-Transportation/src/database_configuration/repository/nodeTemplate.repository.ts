import {AgencyAccount, NodeTemplate} from "../pg.db"
import {NodeTemplateDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class NodeTemplateRepository {


    constructor() {
    }

    async findNodeTemplates(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<NodeTemplateDto>> {
        const nodeTemplateList: Array<NodeTemplate> = await NodeTemplate.findAll(whereConditionPaginatedDtod);
        return nodeTemplateList.map((nodeTemplate: NodeTemplate) => nodeTemplate.toJSON());
    }

    async findNodeTemplate(whereCondition: Record<string, any>): Promise<NodeTemplateDto | null> {

        const nodeTemplate: NodeTemplate | null = await NodeTemplate.findOne(whereCondition);

        return nodeTemplate?.toJSON() as NodeTemplateDto ?? null;
    }

    async createNodeTemplate(nodeTemplateToCreate: Record<string, any>, associations: Record<string, any>): Promise<NodeTemplateDto> {
        const createdNodeTemplate: NodeTemplate | null = await NodeTemplate.create(nodeTemplateToCreate, associations);
        return createdNodeTemplate?.toJSON() as NodeTemplateDto ?? null;
    }

    async upsertNodeTemplate(nodeTemplateToCreate: Record<string, any>, transaction: Transaction | null = null): Promise<NodeTemplateDto> {
        const [createdNodeTemplate] = await AgencyAccount.upsert(
            nodeTemplateToCreate,
            {
                conflictFields: ["agency_account_id", "agency_node_type"],
                fields: ["description", "riderTransitTime", "driverTransitTime", "priority"],
                ...(transaction ? {transaction} : {}),
            }
        );
        return createdNodeTemplate?.toJSON() as NodeTemplateDto;
    }

    async updateNodeTemplate(nodeTemplateToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
        await NodeTemplate.update(nodeTemplateToUpdate, {where: whereCondition});
    }

    async deleteNodeTemplate(destroyCondition: Record<string, any>): Promise<number> {
        return await NodeTemplate.destroy(destroyCondition)
    }

    async batchImportNodeTemplates(nodeTemplateBatchData: Array<Record<string, any>>, options: Record<any, any>): Promise<void> {
        await NodeTemplate.bulkCreate(nodeTemplateBatchData, options);
    }

    async countNodeTemplates(whereCondition: Record<string, any>): Promise<number> {
        return await NodeTemplate.count(whereCondition);
    }

    async batchUpsertNodeTemplates(
        nodeTemplatesBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [], transaction: Transaction | null = null
    ): Promise<void> {
        if (!nodeTemplatesBatchData.length) return;

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }

            await NodeTemplate.bulkCreate(nodeTemplatesBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true

            });
        } else {
            // Perform bulk create with duplicate ignoring
            await NodeTemplate.bulkCreate(nodeTemplatesBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }
    }
}