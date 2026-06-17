import {FareRiderCategory, sequelize} from "../pg.db"
import {FareRiderCategoryDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class FareRiderCategoryRepository {
    constructor() {
    }

    async findAllFareRiderCategories(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<FareRiderCategoryDto>> {
        const fareRiderCategoryList: FareRiderCategory[] = await FareRiderCategory.findAll(whereConditionPaginatedDtod);
        return fareRiderCategoryList.map(fareRiderCategory => fareRiderCategory.toJSON());
    }

    async findAllFareRiderCategoriesRaw(options: any): Promise<any[]> {
        return FareRiderCategory.findAll(options); // raw: true must be passed from caller
    }

    async createFareRiderCategories(fareRulesCreate: Record<string, any>, associations: Record<string, any>): Promise<FareRiderCategoryDto> {
        const createdFareRiderCategories: FareRiderCategory | null = await FareRiderCategory.create(fareRulesCreate, associations);
        return createdFareRiderCategories?.toJSON() as FareRiderCategoryDto ?? null;
    }

    async updateFareRiderCategories(rulesToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
        await FareRiderCategory.update(rulesToUpdate, {where: whereCondition});
    }

    async deleteFareRiderCategories(destroyCondition: Record<string, any>): Promise<number> {
        return await FareRiderCategory.destroy(destroyCondition)
    }

    async findFareRule(whereCondition: Record<string, any>): Promise<FareRiderCategoryDto | null> {
        const fareRiderCategories: FareRiderCategory | null = await FareRiderCategory.findOne(whereCondition);
        return fareRiderCategories?.toJSON() as FareRiderCategoryDto ?? null;
    }

    async countFareRiderCategories(whereCondition: Record<string, any>): Promise<number> {
        return await FareRiderCategory.count(whereCondition);
    }

    async batchImportFareRiderCategories(fareRiderCategories: Array<Record<string, any>>): Promise<Array<any>> {
        if (!fareRiderCategories?.length) {
            return [];
        }
        const transaction = await sequelize.transaction();
        try {
            const createdFareIds: Array<any> = await FareRiderCategory.bulkCreate(fareRiderCategories, {
                transaction,
                returning: ["fareCategoryId"],
            });
            await transaction.commit();
            return createdFareIds.map(fare => fare.fareId);
        } catch (error: any) {
            await transaction.rollback();
            return [];
        }
    }

    async batchUpsertFareRiderCategories(
        fareRiderCategoryBatchData: Array<Record<string, any>>,
        isUpsert: boolean = false,
        conflictAttributes: string[] = [],
        updateAttributes: string[] = [],
        returnAttributes: string[] = [],
        transaction: Transaction | null = null
    ): Promise<Map<string, Record<string, any>>> {
        if (!fareRiderCategoryBatchData.length) return new Map();

        let createdFareRiderCategories: Array<any> = [];

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }

            createdFareRiderCategories = await FareRiderCategory.bulkCreate(fareRiderCategoryBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        } else {
            // Perform bulk create with duplicate ignoring
            createdFareRiderCategories = await FareRiderCategory.bulkCreate(fareRiderCategoryBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }

        return new Map(
            createdFareRiderCategories.map(fareRiderCategory => [
                `${fareRiderCategory.riderCategoryId}_${fareRiderCategory.fareId}`, // Composite Key
                {fareCategoryId: fareRiderCategory.fareCategoryId}
            ])
        );
    }

}