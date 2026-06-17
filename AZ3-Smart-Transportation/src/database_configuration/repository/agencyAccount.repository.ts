import {AgencyAccount, sequelize} from "../pg.db"
import {AgencyAccountDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class AgencyAccountRepository {
    constructor() {
    }

    async findAgencyAccounts(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<AgencyAccountDto>> {
        const agencyAccountList: AgencyAccount[] = await AgencyAccount.findAll(whereConditionPaginatedDtod);
        return agencyAccountList.map(agencyAccount => agencyAccount.toJSON());
    }

    async findAgencyAccountByPK(agencyAccountId: string, attributes: Array<string> = []): Promise<AgencyAccountDto | null> {
        if (attributes.length > 0) {
            const agencyAccount: AgencyAccount | null = await AgencyAccount.findByPk(agencyAccountId, {attributes: attributes});
            return agencyAccount?.toJSON() as AgencyAccountDto ?? null;
        }
        const agencyAccount: AgencyAccount | null = await AgencyAccount.findByPk(agencyAccountId);
        return agencyAccount?.toJSON() as AgencyAccountDto ?? null;
    }

    async createAgencyAccount(agencyAccountToCreate: Record<string, any>, associations: Record<string, any>): Promise<AgencyAccountDto> {
        const createdAgencyAccount: AgencyAccount | null = await AgencyAccount.create(agencyAccountToCreate, associations);
        return createdAgencyAccount?.toJSON() as AgencyAccountDto ?? null;
    }

    async upsertAgencyAccount(agencyAccountToCreate: Record<string, any>, transaction: Transaction | null = null): Promise<AgencyAccountDto> {
        const [createdAgencyAccount] = await AgencyAccount.upsert(
            agencyAccountToCreate,
            {
                conflictFields: ["agency_account_id"],
                fields: ["timeZone", "agencyName", "phoneNumber", "lastUpdatedDate", "isGtfs"],
                ...(transaction ? {transaction} : {}),

            }
        );
        return createdAgencyAccount?.toJSON() as AgencyAccountDto;
    }

    async updateAgencyAccount(agencyAccountToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction | null = null): Promise<number> {
        const [affectedRows] = await AgencyAccount.update(agencyAccountToUpdate, {
            where: whereCondition,
            ...(transaction ? {transaction} : {})
        });
        return affectedRows;
    }

    async deleteAgencyAccount(destroyCondition: Record<string, any>): Promise<number> {
        return await AgencyAccount.destroy(destroyCondition)
    }

    async findAgencyAccount(whereCondition: Record<string, any>): Promise<AgencyAccountDto | null> {
        const agencyAccount: AgencyAccount | null = await AgencyAccount.findOne(whereCondition);
        return agencyAccount?.toJSON() as AgencyAccountDto ?? null;
    }

    async countAgencyAccounts(whereCondition: Record<string, any>): Promise<number> {
        return await AgencyAccount.count(whereCondition);
    }

    async batchImportAgencyAccounts(agencyAccountBatchData: Array<Record<string, any>>): Promise<boolean> {
        if (!agencyAccountBatchData?.length) {
            return false;
        }
        const transaction = await sequelize.transaction();
        try {
            await AgencyAccount.bulkCreate(agencyAccountBatchData, {
                validate: true,
                transaction,
            });
            await transaction.commit();
            return true;
        } catch (error: any) {
            await transaction.rollback();
            return false;
        }
    }
}