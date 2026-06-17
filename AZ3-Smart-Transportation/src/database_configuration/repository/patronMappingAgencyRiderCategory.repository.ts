import {Transaction} from "sequelize";
import {PatronMappingAgencyRiderCategory, sequelize} from "../pg.db"
import {PatronMappingAgencyRiderCategoryDto} from "../../util/interface.utility";

export class PatronMappingAgencyRiderCategoryRepository {
    constructor() {
    }

    async findPatronMapping(whereCondition: Record<string, any>): Promise<PatronMappingAgencyRiderCategoryDto | null> {

        const patronMapping: PatronMappingAgencyRiderCategory | null = await PatronMappingAgencyRiderCategory.findOne(whereCondition);

        return patronMapping?.toJSON() as PatronMappingAgencyRiderCategoryDto ?? null;
    }

    async findPatronMappingByPK(patronMappingId: number, attributes: Array<string> = []): Promise<PatronMappingAgencyRiderCategoryDto | null> {
        if (attributes.length > 0) {
            const patronMapping: PatronMappingAgencyRiderCategory | null = await PatronMappingAgencyRiderCategory.findByPk(patronMappingId, {attributes: attributes});
            return patronMapping?.toJSON() as PatronMappingAgencyRiderCategoryDto ?? null;
        }
        const patronMapping: PatronMappingAgencyRiderCategory | null = await PatronMappingAgencyRiderCategory.findByPk(patronMappingId);
        return patronMapping?.toJSON() as PatronMappingAgencyRiderCategoryDto ?? null;
    }

    async findPatronMappings(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<PatronMappingAgencyRiderCategoryDto>> {
        const patronMappingList: Array<PatronMappingAgencyRiderCategory> = await PatronMappingAgencyRiderCategory.findAll(whereConditionPaginatedDtod);
        return patronMappingList.map(trip => trip.toJSON());
    }

    async deletePatronMapping(destroyCondition: Record<string, any>): Promise<number> {
        return await PatronMappingAgencyRiderCategory.destroy(destroyCondition)
    }

    async countPatronMappings(whereCondition: Record<string, any>): Promise<number> {
        return await PatronMappingAgencyRiderCategory.count(whereCondition);
    }

    async updatePatronMapping(patronMappingToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction): Promise<void> {
        await PatronMappingAgencyRiderCategory.update(patronMappingToUpdate, {where: whereCondition, ...(transaction && {transaction})});
    }

    async batchImportPatronMappings(patronMappingsBatchData: Array<Record<string, any>>): Promise<Array<Record<string, any>>> {
        if (!patronMappingsBatchData?.length) {
            return [];
        }
        const transaction = await sequelize.transaction();
        try {
            const createdPatronMappings: Array<any> = await PatronMappingAgencyRiderCategory.bulkCreate(patronMappingsBatchData, {
                // validate: true, fields: [],
                ignoreDuplicates: true,
                transaction,
                returning: ["patronMappingCategoryId", "patronFareCategory", "riderCategoryId", "agencyAccountId"]
            });
            await transaction.commit();
            return createdPatronMappings.map(patronMapping => ({
                patronMappingCategoryId: patronMapping.patronMappingCategoryId,
                patronFareCategory: patronMapping.patronFareCategory,
                riderCategoryId: patronMapping.riderCategoryId,
                agencyAccountId: patronMapping.agencyAccountId
            }));
        } catch (error: any) {
            await transaction.rollback();
            return [];
        }
    }

    async batchUpsertPatronMappings(
        patronMappingBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [], transaction: Transaction | null = null
    ): Promise<Map<string, Record<string, any>>> {
        if (!patronMappingBatchData.length) return new Map();

        let createdPatronMappings: Array<any> = [];

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }

            createdPatronMappings = await PatronMappingAgencyRiderCategory.bulkCreate(patronMappingBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true

            });
        } else {
            // Perform bulk create with duplicate ignoring
            createdPatronMappings = await PatronMappingAgencyRiderCategory.bulkCreate(patronMappingBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }

        return new Map(
            createdPatronMappings.map(patronMapping => [
                patronMapping.patronMappingCategoryId.toString(),
                {
                    id: patronMapping.patronMappingCategoryId,
                    agencyAccountId: patronMapping.agencyAccountId,
                    riderCategoryId: patronMapping.riderCategoryId,
                    patronFareCategory: patronMapping.patronFareCategory
                }
            ])
        );
    }
}