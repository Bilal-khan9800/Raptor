import {FareRule} from "../pg.db"
import {FareRuleDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class FareRulesRepository {
    constructor() {
    }

    async findAllFareRules(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<FareRuleDto>> {
        const fareRulesList: FareRule[] = await FareRule.findAll(whereConditionPaginatedDtod);
        return fareRulesList.map(fareRules => fareRules.toJSON());
    }

    async createFareRules(fareRulesCreate: Record<string, any>, associations: Record<string, any>): Promise<FareRuleDto> {
        const createdFareRules: FareRule | null = await FareRule.create(fareRulesCreate, associations);
        return createdFareRules?.toJSON() as FareRuleDto ?? null;
    }

    async updateFareRules(rulesToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
        await FareRule.update(rulesToUpdate, {where: whereCondition});
    }

    async deleteFareRules(destroyCondition: Record<string, any>): Promise<number> {
        return await FareRule.destroy(destroyCondition)
    }

    async findFareRule(whereCondition: Record<string, any>): Promise<FareRuleDto | null> {
        const fareRules: FareRule | null = await FareRule.findOne(whereCondition);
        return fareRules?.toJSON() as FareRuleDto ?? null;
    }

    async countFareRules(whereCondition: Record<string, any>): Promise<number> {
        return await FareRule.count(whereCondition);
    }

    // async batchImportFareRules(fareRules: Array<Record<string, any>>): Promise<void> {
    //     const transaction = await sequelize.transaction();
    //     try {
    //         await FareRule.bulkCreate(fareRules, {
    //             transaction,
    //             returning: true, // Ensure Sequelize returns the inserted rows
    //         });
    //         await transaction.commit();
    //     } catch (error: any) {
    //         // console.log(error)
    //         await transaction.rollback();
    //         throw error; // Re-throw the error for higher-level handling
    //     }
    //}

    async batchImportFareRules(fareRules: Array<Record<string, any>>, transaction: Transaction | null = null): Promise<Record<string, any>[]> {
        if (!fareRules?.length) {
            return [];
        }
        const createdFareRules = await FareRule.bulkCreate(fareRules, {
            ...(transaction ? {transaction} : {}),
            returning: true, // Ensures Sequelize returns the inserted rows
        });

        //await transaction.commit();
        return createdFareRules; // Return the created fare rules

    }


}