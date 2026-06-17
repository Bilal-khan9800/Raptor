// import {UserRepository} from "../database_configuration/repository/user.repository";
import {AgencyAccountRepository} from "../database_configuration/repository/agencyAccount.repository";
import {UserRepository} from "../database_configuration/repository/user.repository";
import {AgencyAccountDto, CustomError} from "../util/interface.utility";
import {getAgencyMeta} from "../util/helper.utility";
import ProcessSocket from "../util/socketProcess.utility";
import {sequelize} from "../database_configuration/pg.db";


export class AgencyAccountService {

    private agencyAccountRepository: AgencyAccountRepository;
    private userRepository: UserRepository;

    // private userRepository: UserRepository;


    constructor() {
        this.agencyAccountRepository = new AgencyAccountRepository();
        this.userRepository = new UserRepository();
        // this.userRepository = new UserRepository();
    }

    async listAgencyAccounts(pageNumber: number, listOutOfServiceAccounts: boolean): Promise<any> {
        const agencyAccountList: AgencyAccountDto[] = await this.agencyAccountRepository.findAgencyAccounts({
            where: {
                ...(listOutOfServiceAccounts && {isOutOfService: listOutOfServiceAccounts})

            }, include: [{
                association: "account",
                attributes: ["accountId", "timeZone"],
                include: [{
                    association: "users",
                    attributes: ["userId", "email"]
                }]
            }], order: [["agencyAccountId", "ASC"]], limit: 10, offset: (pageNumber - 1) * 10
        });

        if (agencyAccountList.length < 1) {
            throw new CustomError("No Agency Account Found", 404);
        }

        return {status: 200, data: {agencyAccounts: agencyAccountList}};
    }

    async toggleAgencyServiceStatus(agencyAccountId: string): Promise<Record<string, any>> {

        if (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")) {
            // return { status: 422, data: { message: "Another import process already running" } }
            throw new CustomError("Can't toggle status while sync graph process is already running", 422);
        }

        const agencyAccount: AgencyAccountDto | null = await this.agencyAccountRepository.findAgencyAccountByPK(agencyAccountId, ["isOutOfService"]);

        if (!agencyAccount) {
            throw new CustomError("No Agency Found", 404);
        }

        const affectedRows = await this.agencyAccountRepository.updateAgencyAccount({
            isOutOfService: !agencyAccount.isOutOfService
        }, {
            agencyAccountId: agencyAccountId
        });

        if (affectedRows === 0) {
            throw new CustomError("Failed to toggle service status", 500);
        }

        // const utilProcessFile = process.env.IS_PROD === 'true' ? "graphSync.process.js" : "graphSync.process.ts";
        // ProcessSocket.getInstance().forkProcess(
        //     path.join(__dirname, "../", "util", "process", utilProcessFile),
        //     "graphSyncProcess", "", ""
        // );

        return {status: 200, data: {message: "Agency Status changed"}};
    }

    async listAgencyAccountMeta(fetchName: boolean, fetchIdentifier: boolean, fetchAgencyType: boolean, fetchMapping: boolean, fetchColor: boolean, fetchGTFSOnly: boolean): Promise<any> {
        const agencyMeta: Record<string, string> = await getAgencyMeta(fetchName, fetchIdentifier, fetchColor, fetchMapping, fetchAgencyType)

        let filteredAgencyMeta: { [p: string]: string } = agencyMeta;

        filteredAgencyMeta = Object.fromEntries(
            Object.entries(agencyMeta).filter(([_, meta]: [string, any]) => meta.isGtfs !== fetchGTFSOnly)
        );
        return {status: 200, data: {agencyAccountNameList: filteredAgencyMeta}};
    }

    async getAgencyAccountCount(listOutOfServiceAccounts: boolean): Promise<any> {
        let agencyAccountsCount: number;

        agencyAccountsCount = await this.agencyAccountRepository.countAgencyAccounts({
            where: {
                ...(listOutOfServiceAccounts && {isOutOfService: listOutOfServiceAccounts})
            }
        });

        return {status: 200, data: {agencyAccountsCount: agencyAccountsCount}};
    }

    async updateAgencyLogo(agencyAccountId: string, logo: string | null | undefined): Promise<Record<string, any>> {
        const agency: AgencyAccountDto | null = await this.agencyAccountRepository.findAgencyAccountByPK(agencyAccountId);

        if (!agency) {
            throw new CustomError("Agency does not exist", 404);
        }

        if (logo === undefined) {
            throw new CustomError("No logo data provided", 400);
        }

        const affectedRows = await this.agencyAccountRepository.updateAgencyAccount({
            agencyLogo: logo ?? null
        }, {
            agencyAccountId: agencyAccountId
        });

        if (affectedRows === 0) {
            throw new CustomError("Failed to update agency logo - no records updated", 500);
        }

        return {status: 200, data: {message: "Agency logo Updated Successfully"}}
    }

    async updateAgencyDetails(
        agencyAccountId: string,
        requestBody: { phoneNumber?: string; email?: string; isOutOfService?: boolean }
    ): Promise<Record<string, any>> {
        const transaction = await sequelize.transaction();

        try {
            const agency: AgencyAccountDto | null = await this.agencyAccountRepository.findAgencyAccount({
                where: {agencyAccountId},
                include: [{
                    association: "account",
                    attributes: ["accountId"],
                    include: [{
                        association: "users",
                        attributes: ["userId", "email"]
                    }]
                }]
            });

            if (!agency) {
                throw new CustomError("No Agency Found", 404);
            }

            if (agency.isGtfs) {
                throw new CustomError("Editing is only allowed for non GTFS agencies", 403);
            }

            const nextPhoneNumber = requestBody.phoneNumber;
            const nextEmail = requestBody.email;
            const nextIsOutOfService = requestBody.isOutOfService;

            const agencyUpdates: Record<string, any> = {};

            if (typeof nextPhoneNumber === "string" && nextPhoneNumber !== agency.phoneNumber) {
                agencyUpdates.phoneNumber = nextPhoneNumber;
            }

            if (typeof nextIsOutOfService === "boolean" && nextIsOutOfService !== agency.isOutOfService) {
                agencyUpdates.isOutOfService = nextIsOutOfService;
            }

            if (nextEmail) {
                const currentUser = agency.account?.users?.[0];
                if (!currentUser) {
                    throw new CustomError("Agency user account not found", 404);
                }

                if (nextEmail !== currentUser.email) {
                    const emailOwner = await this.userRepository.findUser({where: {email: nextEmail}});
                    if (emailOwner && emailOwner.userId !== currentUser.userId) {
                        throw new CustomError("Email already exists", 409);
                    }

                    await this.userRepository.updateUser(
                        {email: nextEmail},
                        {userId: currentUser.userId},
                        transaction
                    );
                }
            }

            if (Object.keys(agencyUpdates).length > 0) {
                const affectedRows = await this.agencyAccountRepository.updateAgencyAccount(
                    agencyUpdates,
                    {agencyAccountId},
                    transaction
                );

                if (affectedRows === 0) {
                    await transaction.rollback();
                    throw new CustomError("Failed to update agency details", 500);
                }
            }

            await transaction.commit();

            return {status: 200, data: {message: "Agency details updated successfully"}};
        } catch (error: any) {
            await transaction.rollback();
            if (error instanceof CustomError) {
                throw error;
            }
            throw error;
        }
    }

    // async listAgencyAccounts(pageNumber: number): Promise<any> {
    //     const agencyAccountList: AgencyAccountDto[] = await this.agencyAccountRepository.findAgencyAccounts({
    //         where: {},
    //         include:[
    //             {
    //                 association: "account",
    //                 attributes: ["accountId"]
    //             }
    //         ],
    //         order: [["agencyAccountId", "ASC"]],
    //         limit: 10,
    //         offset: (pageNumber - 1) * 10
    //     });
    //
    //     if (agencyAccountList.length < 1) {
    //         throw new CustomError("No AgencyAccount Found", 404);
    //     }
    //
    //     return { status: 200, data: { agencyAccounts: agencyAccountList } };
    // }
    //
    // async createAgencyAccount(agencyAccountFormData: AgencyTransitAccountForm): Promise<void> {
    //
    //     const existingUser: UserDto | null = await this.userRepository.findUser(
    //         {
    //             where: {
    //                 email: agencyAccountFormData.email,
    //             }
    //         });
    //     if (existingUser) {
    //         throw new CustomError("User already exists", 409);
    //     } else {
    //         await this.agencyAccountRepository.createAgencyAccount({
    //             companyName: agencyAccountFormData.companyName,
    //             businessAddress: agencyAccountFormData.businessAddress,
    //             clipperCode: agencyAccountFormData.clipperCode,
    //             ratePlanId: agencyAccountFormData.ratePlanId,
    //             account: {
    //                 users: [
    //                     {
    //                         email: agencyAccountFormData.email,
    //                         password: await generatePasswordHash(agencyAccountFormData.password ?? ""),
    //                         profilePicture: agencyAccountFormData.profilePicture,
    //                         roleId: 4
    //                     }
    //                 ]
    //             }
    //         }, {
    //             include: [{
    //                 association: "account",
    //                 include: [{
    //                     association: "users"
    //                 }]
    //             }],
    //             fields: ["companyName", "businessAddress", "clipperCode", "ratePlanId"]
    //         });
    //     }
    // }
    //
    // async updateAgencyAccount(agencyAccountId: number, agencyAccountFormData: AgencyTransitAccountForm): Promise<void> {
    //     const agencyAccountToUpdate: AgencyAccountDto | null = await this.agencyAccountRepository.findAgencyAccount({
    //         where: {
    //             agencyAccountId: agencyAccountId
    //         }
    //     });
    //     if (!agencyAccountToUpdate) {
    //         throw new CustomError("No AgencyAccount exists with this id", 404);
    //     }
    //
    //     await this.agencyAccountRepository.updateAgencyAccount(agencyAccountFormData, {
    //         agencyAccountId: agencyAccountId
    //     });
    // }
    //
    // async getAgencyAccountCount(): Promise<Record<string, any>> {
    //     let agencyAccountsCount: number;
    //
    //     agencyAccountsCount = await this.agencyAccountRepository.countAgencyAccounts({});
    //
    //     return { status: 200, data: { agencyAccountsCount: Math.ceil(agencyAccountsCount) } };
    // }
    //
    // async deleteAgencyAccountById(agencyAccountId: number): Promise<Record<string, any>> {
    //     const agencyAccountToDelete: AgencyAccountDto | null = await this.agencyAccountRepository.findAgencyAccount({
    //         where: {
    //             agencyAccountId: agencyAccountId
    //         }
    //     });
    //     if (!agencyAccountToDelete) {
    //         throw new CustomError("No AgencyAccount exists with this id", 404);
    //     }
    //
    //     const deletedAgencyAccountCount: number = await this.agencyAccountRepository.deleteAgencyAccount({
    //         where: {
    //             agencyAccountId: agencyAccountId
    //         }
    //     });
    //     if (deletedAgencyAccountCount) {
    //         return { status: 200, data: { message: "AgencyAccount Deleted Successfully" } };
    //     } else {
    //         throw new CustomError("No AgencyAccount exists with this id", 404);
    //     }
    // }
}