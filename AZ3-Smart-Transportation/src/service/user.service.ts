import {UserRepository} from "../database_configuration/repository/user.repository";
import {CustomError, LoginForm, UserDto} from "../util/interface.utility";
import {comparePasswordHash, generatePasswordHash, generateRandomToken} from "../util/helper.utility";
import {SessionService} from "./session.service";
import {SessionRepository} from "../database_configuration/repository/session.repository";
import {Op, Sequelize} from "sequelize";
// import {AccountRepository} from "../database_configuration/repository/account.repository";
// import {RouteRepository} from "../database_configuration/repository/route.repository";
// import {RiderTripRepository} from "../database_configuration/repository/riderTrip.repository";

export class UserService {

    private userRepository: UserRepository;
    private sessionService: SessionService;
    // private sessionRepository: SessionRepository;
    // private accountRepository: AccountRepository;
    // private routeRepository: RouteRepository;
    // private riderTripRepository: RiderTripRepository;

    constructor() {
        this.userRepository = new UserRepository();
        this.sessionService = new SessionService();
        // this.sessionRepository = new SessionRepository();
        // this.accountRepository = new AccountRepository();
        // this.accountRepository = new AccountRepository();
        // this.routeRepository = new RouteRepository();
        // this.riderTripRepository = new RiderTripRepository();

    }

    async authenticateUser(loginFormData: LoginForm, userSessionToken?: string, apnToken?: string): Promise<Record<string, any>> {
        try {
            await this.sessionService.destroyExpiredSessions();
        } catch (error: any) {
        }

        if (userSessionToken !== null && (await (new SessionRepository()).findSession({
            where: {
                sessionToken: userSessionToken ? userSessionToken : ""
            }
        })) !== null) {
            throw new CustomError("Already authorized", 400);
        }

        const user: UserDto | null = await this.userRepository.findUser({
            where: {
                email: loginFormData.email
            },
            include: [
                {
                    association: "role"
                }
            ]
        });

        if (!user) {
            throw new CustomError("Email not found", 404);
        }
        if (!["SuperAdmin", "Admin", "AgencyAdmin", "Agency"].includes(user.role?.roleType.trim() as string)) {
            throw new CustomError("Admin not found with expected role", 401);
        }
        if (!await comparePasswordHash(loginFormData.password, user.password ?? "")) {
            throw new CustomError("Invalid password", 401);
        }
        const sessionExpireAt: Date = new Date(Date.now() + 21600000);
        const sessionToken: string = generateRandomToken(32);

        await this.sessionService.createSession({
            userId: user.userId,
            sessionToken: sessionToken,
            sessionExpireTimestamp: sessionExpireAt,
            apnToken: apnToken
        }, {
            fields: ["userId", "sessionToken", "sessionExpireTimestamp", "apnToken"]
        });

        // console.log("Admin Session Created (Login):", {
        //     userId: user.userId,
        //     sessionToken,
        //     apnToken
        // });

        return {
            status: 200,
            data: {message: "Login successful", sessionToken: {token: sessionToken, expireTime: sessionExpireAt}}
        };
    }

    async logoutUser(sessionToken?: string): Promise<any> {
        try {
            await this.sessionService.destroyExpiredSessions();
        } catch (error: any) {
        }

        if (await (new SessionRepository()).deleteSession({
            where: {
                sessionToken: sessionToken
            }
        })) {
            return {status: 200, data: {message: "User logged out"}};
        }
        throw new CustomError("User not logged in", 401)
    }

    async listUsers(pageNumber: number, accountId: number | null, accountType: string | null): Promise<any> {
        let whereCondition: Record<string, any>;

        if (accountType === "agency") {
            whereCondition = {
                "$account.account_id$": accountId,
            }
        } else if (accountType === "patron") {
            whereCondition = {
                "$account.patron_account_id$": accountId
            }
        } else {
            whereCondition = {}
        }


        const userList: UserDto[] = await this.userRepository.findUsers({
            where: whereCondition,
            order: [
                [
                    Sequelize.literal(`CASE 
                        WHEN role.role_type = 'SuperAdmin' THEN 1
                        WHEN role.role_type = 'Admin' THEN 2
                        WHEN role.role_type = 'AgencyAdmin' THEN 3
                        WHEN role.role_type = 'PatronAdmin' THEN 4
                        ELSE 5
                    END`),
                    "ASC"
                ],
                ["userId", "ASC"]
            ],
            limit: 10,
            offset: (pageNumber - 1) * 10,
            attributes: ["email", "userId"],
            include: [
                {
                    association: "role",
                    required: true,
                    attributes: ["roleType"]
                },
                {
                    association: "account",
                    attributes: ["accountId"],
                    include: [
                        {
                            association: "patronAccount",
                            attributes: ["profilePicture"]
                        },
                        {
                            association: "agencyAccount",
                            attributes: ["agencyLogo"]
                        }
                    ],
                }
            ],
        });

        if (userList.length < 1) {
            throw new CustomError("No User Found", 404);
        }

        return {status: 200, data: {users: userList}};
    }

    async getUserCount(accountId: number | null, accountType: string | null): Promise<Record<string, any>> {
        let usersCount: number;
        let whereCondition: Record<string, any> = {
            include: [
                {
                    association: "account"
                }
            ]
        }

        if (accountType === "agency") {
            whereCondition["where"] = {
                "$account.account_id$": accountId,
            }
        } else if (accountType === "patron") {
            whereCondition["where"] = {
                "$account.patron_account_id$": accountId
            }
        } else {
            whereCondition = {}
        }
        usersCount = await this.userRepository.countUsers(whereCondition);

        return {status: 200, data: {usersCount: Math.ceil(usersCount)}};
    }

    async createAdmin(email: string, password: string): Promise<Record<string, any>> {
        // Check if email already exists
        const existingUser: UserDto | null = await this.userRepository.findUser({
            where: {
                email: email
            }
        });
        if (existingUser) {
            throw new CustomError("Email already exists", 409);
        }

        const hashedPassword = await generatePasswordHash(password);

        // roleId: 1 is 'Admin' as seeded in 20250324100126-addAdminData.js
        const createdUser: UserDto = await this.userRepository.createUser(
            {
                email: email,
                password: hashedPassword,
                roleId: 1
            },
            {
                fields: [
                    "email",
                    "password",
                    "roleId"
                ]
            }
        );

        return {
            status: 201,
            data: {
                message: "Admin created successfully",
                userId: createdUser.userId,
                email: createdUser.email
            }
        };
    }

    async updateAdminPassword(userId: number, newPassword: string): Promise<Record<string, any>> {
        const user: UserDto | null = await this.userRepository.findUser({
            where: {userId},
            include: [
                {
                    association: "role",
                    attributes: ["roleType"]
                }
            ]
        });

        if (!user) {
            throw new CustomError("User not found", 404);
        }

        if (!user.role || user.role.roleType.trim() !== "Admin") {
            throw new CustomError("Only Admin users' passwords can be changed", 403);
        }

        const hashedPassword = await generatePasswordHash(newPassword);

        await this.userRepository.updateUser(
            {password: hashedPassword},
            {userId}
        );

        return {
            status: 200,
            data: {
                message: "Admin password updated successfully"
            }
        };
    }

    async deleteAdmin(userId: number): Promise<Record<string, any>> {
        // Find the user to delete
        const userToDelete: UserDto | null = await this.userRepository.findUser({
            where: {
                userId: userId
            },
            include: [
                {
                    association: "role",
                    attributes: ["roleType"]
                }
            ]
        });

        if (!userToDelete) {
            throw new CustomError("User not found", 404);
        }

        // Only allow deletion of Admin users (not SuperAdmin)
        if (!userToDelete.role || userToDelete.role.roleType.trim() !== "Admin") {
            throw new CustomError("Only Admin users can be deleted", 403);
        }

        // Delete all sessions for this user
        await this.sessionService.destroyExpiredSessions();
        const sessionRepository = new SessionRepository();
        await sessionRepository.deleteSession({
            where: {
                userId: userId
            }
        });

        // Delete the user
        const deletedCount = await this.userRepository.deleteUser({
            where: {
                userId: userId
            }
        });

        if (deletedCount === 0) {
            throw new CustomError("Failed to delete user", 500);
        }

        return {status: 200, data: {message: "Admin deleted successfully"}};
    }

    // This is for web version only for admin role.
    async getCommercialTransitAccountOptionsList(requiredAdminRoles: Array<string>): Promise<Record<string, any>> {

        // an account can either belong to commercial, patron or transit account. So we get accounts according to requiredAdminRoles variable.
        const adminOptionsList: Array<UserDto> = await this.userRepository.findUsers({
            where: {
                "$role.role_type$": {
                    [Op.in]: requiredAdminRoles
                }
            },
            attributes: ["email", "userId"],
            include: [
                {
                    association: "role",
                    required: true,
                    attributes: ["roleType"]
                },
                {
                    association: "account",
                    required: true,
                    attributes: ["accountId"],
                    include: [ // here we are gettting all types of accounts but if one is null we will get null there.
                        {
                            association: "transitAccount",
                            attributes: ["companyName"],
                        },
                        {
                            association: "commercialAccount",
                            attributes: ["companyName"],
                        },
                        {
                            association: "patronAccount",
                            attributes: ["firstName", "lastName"],
                        }
                    ]
                }
            ]
        });

        if (adminOptionsList.length < 1) {
            throw new CustomError("No admin account options found", 404);
        }

        // this end point returns list of required admin accounts. which has account id, and name.
        const finalUserOptions: Array<Record<string, any>> = await Promise.all(adminOptionsList.map(async (adminOption: UserDto) => {
            const accountOption: Record<string, any> = {accountId: adminOption.account?.accountId}
            if (adminOption.role?.roleType === "AgencyAdmin") {
                accountOption.agencyName = adminOption.account?.agencyAccount?.agencyName

            } else if (adminOption.role?.roleType === "PatronAdmin") {
                const firstName = adminOption.account?.patronAccount?.firstName ?? "";
                const lastName = adminOption.account?.patronAccount?.lastName ?? "";
                accountOption.firstName = firstName.concat(" ").concat(lastName);
            }

            return accountOption;
        }));

        return {status: 200, data: {adminOptionsList: finalUserOptions}};
    }

    // Get history of user rides or its driver routes.
    // takes page number to show data from and user token.
    // In case we are comming from admin side. We can get account id to get history of particular user
    // async getUserHistory(pageNumber: number, sessionToken: string, accountId: number | undefined): Promise<Record<string, any>> {

    //     let requestedAndCarpoolRoutes: Array<Record<string, any>>;

    //     // We will get patron account id for rider routes and use account id for driver routes against the user.
    //     let patronAccountId: number | undefined;
    //     // In case we got account id from admin side.
    //     if (accountId) {
    //         let account: AccountDto | null = await this.accountRepository.findAccount({
    //             where: {
    //                 "accountId": accountId
    //             },
    //             attributes: ["patronAccountId"]
    //         });
    //         patronAccountId = account?.patronAccountId;
    //     } else { // else if user is logged in from mobile app
    //         let session: SessionDto | null = await this.sessionRepository.findSession({
    //             where: {
    //                 sessionToken: sessionToken,
    //             },
    //             attributes: [],
    //             include: [
    //                 {
    //                     association: "user",
    //                     required: true,
    //                     attributes: ["userId"],
    //                     include: [
    //                         {
    //                             association: "account",
    //                             required: true,
    //                             attributes: ["accountId", "patronAccountId"]
    //                         }
    //                     ]
    //                 }
    //             ]
    //         });
    //         accountId = session?.user?.account?.accountId;
    //         patronAccountId = session?.user?.account?.patronAccountId;
    //     }

    //     // We need driver routes count imported against user.
    //     let driverRoutesCount: number = await this.routeRepository.countRoutes({
    //         where: {
    //             account_id: accountId
    //         }
    //     });
    //     let riderRoutesCount: number = 0;


    //     let riderRoutes: Array<RiderTripDto> = [];
    //     let driveRoutes: Array<RouteDto> = [];

    //     // If ew got patron account id then also get the rider routes count along with the rider routes.
    //     if (patronAccountId) {
    //         riderRoutesCount = await this.riderTripRepository.countRiderTrips({
    //             where: {
    //                 patronAccountId: patronAccountId
    //             }
    //         });

    //         if (Math.ceil(riderRoutesCount / 12) >= pageNumber) { // As currently the page size is 12 so we check if requested page number is with in range of rider route count
    //             riderRoutes = await this.riderTripRepository.findRiderTrips({
    //                 where: {
    //                     patronAccountId: patronAccountId
    //                 },
    //                 attributes: ["rrouteId", "departureTime", "status", "timeFlexibility"],
    //                 include: [
    //                     {
    //                         association: "originNode",
    //                         attributes: ["city", "address"],
    //                     },
    //                     {
    //                         association: "destinationNode",
    //                         attributes: ["city", "address"],
    //                     }
    //                 ],
    //                 order: [[Sequelize.literal(
    //                     `CASE 
    //                         WHEN status = 'SCHEDULED' THEN 1 
    //                         ELSE 2
    //                     END`), 'ASC'],
    //                     ["departureTime", "ASC"]],
    //                 limit: 12, // Page size is of 12 rows at max
    //                 offset: 12 * (pageNumber - 1) // As page number starts from 1 so re shift offset
    //             });
    //         }
    //     }

    //     // Now if length of rider routes is less than 12
    //     // this happens only if either rider did not request/ schedule any routes or this page number has less than 12 rider routes.
    //     if (riderRoutes.length < 12) {
    //         driveRoutes = await this.routeRepository.findRoutes({
    //             where: {
    //                 account_id: accountId
    //             },
    //             attributes: ["routeId", "departureTime", "status"],
    //             include: [
    //                 {
    //                     association: "originNode",
    //                     attributes: ["city", "address"],
    //                 },
    //                 {
    //                     association: "destinationNode",
    //                     attributes: ["city", "address"],
    //                 }
    //             ],
    //             order: [["departureTime", "ASC"]],
    //             limit: 12 - riderRoutes.length,
    //             // here we are first trying to get fetched number of rider routes and then take remaining from driver routes.
    //             // Secondly we are resetting offset for driver routes as for driver routes table it should be from 0
    //             offset: (
    //                 12 * ((  // the current page size
    //                     pageNumber - 1 // as for query offset starts from 0
    //                 ) - (
    //                     riderRoutes.length < 12 ? Math.floor(riderRoutesCount / 12) : 0  // In case if rider routes length is less than 12 then subtract n from page number*12 where n is count of last rider routes on this page.
    //                 ))) - (
    //                 riderRoutes.length === 0 ? riderRoutesCount % 12 : 0 // In case if rider routes have been exhausted or no rider route was found. then subtract. n pages from this page which had rider routes.
    //             )
    //         });
    //     }

    //     // After fetching all routes we process them and add them to single list.
    //     requestedAndCarpoolRoutes = await Promise.all(riderRoutes.map(async (riderRoute: RiderTripDto) => {
    //         return {
    //             routeId: riderRoute.riderTripId,
    //             originCity: riderRoute.originNode?.city ?? "",
    //             originAddress: riderRoute.originNode?.address ?? "",
    //             destinationCity: riderRoute.destinationNode?.city ?? "",
    //             destinationAddress: riderRoute.destinationNode?.address ?? "",
    //             departureTime: normalizeTimeZone(riderRoute.departureTime as string, "America/Los_Angeles"),
    //             status: riderRoute.status,
    //             resourceType: "Ride", // in case it is a rider route
    //         }
    //     }) ?? []);

    //     requestedAndCarpoolRoutes = requestedAndCarpoolRoutes.concat(await Promise.all(driveRoutes.map(async (driverRoute: RouteDto) => {
    //         return {
    //             routeId: driverRoute.routeId,
    //             originCity: driverRoute.originNode?.city ?? "",
    //             originAddress: driverRoute.originNode?.address ?? "",
    //             destinationCity: driverRoute.destinationNode?.city ?? "",
    //             destinationAddress: driverRoute.destinationNode?.address ?? "",
    //             departureTime: normalizeTimeZone(driverRoute.departureTime as string, "America/Los_Angeles"),
    //             status: driverRoute.status,
    //             resourceType: "Drive" // in case it is a carpool driver route.
    //         }
    //     }) ?? []));

    //     return {
    //         status: 200,
    //         data: {
    //             routeHistory: requestedAndCarpoolRoutes,
    //             pageCount: Math.ceil((driverRoutesCount + riderRoutesCount) / 12)
    //         }
    //     }
    // }

    // TODO if needed
    // async deleteUserById(userId: number, sessionToken: string): Promise<Record<string, any>> {
    //     const userToDelete: UserDto | null = await this.userRepository.findUser({
    //         where: {
    //             userId: userId
    //         },
    //         attributes: ["userId", "email"],
    //         include: [
    //             {
    //                 association: "role",
    //                 attributes: ["roleType"]
    //             }
    //         ]
    //     });
    //     if (!userToDelete) {
    //         throw new CustomError("No User exists with this id", 404);
    //     }

    //     const currentUserSession: SessionDto | null = await new SessionRepository().findSession({
    //         "where": {
    //             sessionToken: sessionToken
    //         },
    //         include: [
    //             {
    //                 association: "user",
    //                 attributes: ["userId"],
    //                 include: [
    //                     {
    //                         association: "role",
    //                         attributes: ["roleType"]
    //                     }
    //                 ]
    //             }
    //         ]
    //     });

    //     const deletedUserCount: number = await this.userRepository.deleteUser({
    //         where: {
    //             userId: 10000000
    //         }
    //     });
    //     if (deletedUserCount) {
    //         return { status: 200, data: { message: "User Deleted Successfully" } };
    //     } else {
    //         throw new CustomError("No User exists with this id", 404);
    //     }
    // }
}