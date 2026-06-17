import {FareAttribute, sequelize} from "../pg.db"
import {FareAttributeDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class FareAttributesRepository {
    constructor() {
    }

    async findAllFareAttributes(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<FareAttributeDto>> {
        const fareAttributeList: FareAttribute[] = await FareAttribute.findAll(whereConditionPaginatedDtod);
        return fareAttributeList.map(fareAttribute => fareAttribute.toJSON());
    }

    async createFareAttributes(fareRulesCreate: Record<string, any>, associations: Record<string, any>): Promise<FareAttributeDto> {
        const createdFareAttributes: FareAttribute | null = await FareAttribute.create(fareRulesCreate, associations);
        return createdFareAttributes?.toJSON() as FareAttributeDto ?? null;
    }

    async updateFareAttributes(rulesToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
        await FareAttribute.update(rulesToUpdate, {where: whereCondition});
    }

    async deleteFareAttributes(destroyCondition: Record<string, any>): Promise<number> {
        return await FareAttribute.destroy(destroyCondition)
    }

    async findFareRule(whereCondition: Record<string, any>): Promise<FareAttributeDto | null> {
        const fareAttributes: FareAttribute | null = await FareAttribute.findOne(whereCondition);
        return fareAttributes?.toJSON() as FareAttributeDto ?? null;
    }

    async countFareAttributes(whereCondition: Record<string, any>): Promise<number> {
        return await FareAttribute.count(whereCondition);
    }

    async batchImportFareAttributes(fareAttributes: Array<Record<string, any>>): Promise<Array<any>> {
        if (!fareAttributes?.length) {
            return [];
        }
        const transaction = await sequelize.transaction();
        try {
            const createdFareIds: Array<any> = await FareAttribute.bulkCreate(fareAttributes, {
                transaction,
                returning: ["fareId"],
            });
            await transaction.commit();
            return createdFareIds.map(fare => fare.fareId);
        } catch (error: any) {
            await transaction.rollback();
            return [];
        }
    }

    async batchUpsertFareAttributes(
        fareAttributeBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [], transaction: Transaction | null = null
    ): Promise<void> {
        if (!fareAttributeBatchData.length) return;

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }
            await FareAttribute.bulkCreate(fareAttributeBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        } else {
            // Perform bulk create with duplicate ignoring
            await FareAttribute.bulkCreate(fareAttributeBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }
    }
}