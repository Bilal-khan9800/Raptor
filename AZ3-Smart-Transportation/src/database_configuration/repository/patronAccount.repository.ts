import {PatronAccount} from "../pg.db"
import {PatronAccountDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class PatronAccountRepository {
    constructor() {
    }

    async createPatronAccount(patronToCreate: Record<string, any>, associations: Record<string, any>): Promise<PatronAccountDto> {
        const createdPatron: PatronAccount | null = await PatronAccount.create(patronToCreate, associations);
        return createdPatron?.toJSON() as PatronAccountDto ?? null;
    }

    async deletePatronAccount(destroyCondition: Record<string, any>): Promise<number> {
        return await PatronAccount.destroy(destroyCondition);
    }

    async findPatronAccounts(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<PatronAccountDto>> {
        const patronAccountList: PatronAccount[] = await PatronAccount.findAll(whereConditionPaginatedDtod);
        return patronAccountList.map(patronAccount => patronAccount.toJSON());
    }

    async updatePatronAccount(patronAccountToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction | null = null): Promise<void> {
        await PatronAccount.update(patronAccountToUpdate, {
            where: whereCondition,
            ...(transaction ? {transaction} : {}),
        });
    }

    async findPatronAccount(whereCondition: Record<string, any>): Promise<PatronAccountDto | null> {
        const patronAccount: PatronAccount | null = await PatronAccount.findOne(whereCondition);
        return patronAccount?.toJSON() as PatronAccountDto ?? null;
    }

    async countPatronAccounts(whereCondition: Record<string, any>): Promise<number> {
        return await PatronAccount.count(whereCondition);
    }
}