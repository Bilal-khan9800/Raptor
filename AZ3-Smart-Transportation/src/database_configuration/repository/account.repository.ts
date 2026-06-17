import {Account, sequelize} from "../pg.db"
import {AccountDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class AccountRepository {


    constructor() {
    }

    async findAccounts(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<AccountDto>> {
        const accountList: Array<Account> = await Account.findAll(whereConditionPaginatedDtod);
        return accountList.map((account: Account) => account.toJSON());
    }

    async findAccount(whereCondition: Record<string, any>): Promise<AccountDto | null> {

        const account: Account | null = await Account.findOne(whereCondition);

        return account?.toJSON() as AccountDto ?? null;
    }

    async findOrCreate(whereCondition: Record<string, any>, defaults: Record<string, any>, transaction: Transaction | null = null): Promise<[AccountDto, boolean]> {
        const [account, created] = await Account.findOrCreate({
            where: whereCondition,
            defaults: defaults,
            ...(transaction ? {transaction} : {}),

        });
        return [account.toJSON() as AccountDto, created];
    }

    async createAccount(accountToCreate: Record<string, any>, associations: Record<string, any>): Promise<AccountDto> {
        const createdAccount: Account | null = await Account.create(accountToCreate, associations);
        return createdAccount?.toJSON() as AccountDto ?? null;
    }

    async updateAccount(accountToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
        await Account.update(accountToUpdate, {where: whereCondition});
    }

    async deleteAccount(destroyCondition: Record<string, any>): Promise<number> {
        return await Account.destroy(destroyCondition)
    }

    async batchImportAccounts(accountBatchData: Array<Record<string, any>>, options: Record<any, any>): Promise<void> {
        await Account.bulkCreate(accountBatchData, options);
    }

    async countAccounts(whereCondition: Record<string, any>): Promise<number> {
        return await Account.count(whereCondition);
    }

    async batchCreateAccounts(AccountBatchData: Array<Record<string, any>>): Promise<Array<Record<string, any>>> {
        const transaction = await sequelize.transaction();
        try {
            const accountIdList: Array<any> = await Account.bulkCreate(AccountBatchData, {
                validate: true,
                // fields: [],
                transaction,
                returning: ["accountId", "agencyAccountId", "patronAccountId"]
            });
            await transaction.commit();
            return accountIdList.map((account: Record<string, any>) => {
                return {
                    accountId: account.accountId,
                    agencyAccountId: account.agencyAccountId,
                    patronAccountId: account.patronAccountId
                }
            });
        } catch (error: any) {
            await transaction.rollback();
            return [];
        }
    }
}