import {PatronAccountRepository} from "../database_configuration/repository/patronAccount.repository";
import {SessionRepository} from "../database_configuration/repository/session.repository";
import {UserRepository} from "../database_configuration/repository/user.repository";
import {
    checkTwilioVerifyOtp,
    comparePasswordHash,
    generatePasswordHash,
    generateRandomToken,
    sendTwilioVerifyOtp
} from "../util/helper.utility";
import {CustomError, LoginForm, PatronAccountDto, SessionDto, SignupForm, UserDto} from "../util/interface.utility";
import {SessionService} from "./session.service";
import {PatronVehicleService} from "./patronVehicle.service";
import {PaymentInformationService} from "./paymentInformation.service";
import {DateTime} from "luxon";
import {OtpRepository} from "../database_configuration/repository/otp.repository";
import {sequelize} from "../database_configuration/pg.db";

const PHONE_OTP_RESEND_COOLDOWN_MINUTES = 6;

export class PatronAccountService {

    private patronAccountRepository: PatronAccountRepository;
    private sessionService: SessionService;
    private userRepository: UserRepository;
    private sessionRepository: SessionRepository;
    private otpRepository: OtpRepository;
    private patronVehicleService: PatronVehicleService;
    private paymentInformationService: PaymentInformationService;

    constructor() {
        this.patronAccountRepository = new PatronAccountRepository();
        this.sessionService = new SessionService();
        this.userRepository = new UserRepository();
        this.sessionRepository = new SessionRepository();
        this.otpRepository = new OtpRepository();
        this.patronVehicleService = new PatronVehicleService();
        this.paymentInformationService = new PaymentInformationService();
    }

    private getOtpCooldownRemainingSeconds(sentAt: string | null | undefined): number {
        if (!sentAt) {
            return 0;
        }

        const resendAvailableAt = DateTime.fromISO(sentAt).plus({minutes: PHONE_OTP_RESEND_COOLDOWN_MINUTES}).toUTC();
        const remainingSeconds = Math.floor(resendAvailableAt.diff(DateTime.now().toUTC(), "seconds").seconds);
        if (remainingSeconds <= 0) {
            return 0;
        }

        return Math.min(remainingSeconds, PHONE_OTP_RESEND_COOLDOWN_MINUTES * 60);
    }

    private formatOtpCooldownRemaining(totalSeconds: number): string {
        const clampedSeconds = Math.max(0, Math.min(totalSeconds, PHONE_OTP_RESEND_COOLDOWN_MINUTES * 60));
        const minutes = Math.floor(clampedSeconds / 60);
        const seconds = clampedSeconds % 60;
        return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }

    private getOtpCooldownRemainingMinutes(sentAt: string | null | undefined): number | null {
        const remainingSeconds = this.getOtpCooldownRemainingSeconds(sentAt);
        if (remainingSeconds <= 0) {
            return null;
        }

        return Math.max(1, Math.ceil(remainingSeconds / 60));
    }

    private assertPhoneOtpResendAllowed(sentAt: string | null | undefined): void {
        const waitMinutes = this.getOtpCooldownRemainingMinutes(sentAt);
        if (waitMinutes !== null) {
            throw new CustomError(`Please wait ${waitMinutes} minute(s) before requesting a new code`, 409);
        }
    }

    private async sendPhoneOtpIfAllowed(userId: number, phoneNumber: string): Promise<{
        smsSent: boolean;
        cooldownMinutesRemaining?: number
    }> {
        const existingOtp = await this.otpRepository.findOtp({
            where: {userId},
        });
        const cooldownMinutesRemaining = this.getOtpCooldownRemainingMinutes(existingOtp?.sentAt);
        if (cooldownMinutesRemaining !== null) {
            return {smsSent: false, cooldownMinutesRemaining};
        }

        try {
            await sendTwilioVerifyOtp(phoneNumber);
        } catch (error: any) {
            throw new CustomError(error.message ?? "Failed to send verification code", 502);
        }

        await this.markPhoneOtpSent(userId);
        return {smsSent: true};
    }

    private async markPhoneOtpSent(userId: number): Promise<void> {
        await this.otpRepository.upsertOtpSentAt(userId);
    }

    private async clearPhoneOtpRecord(userId: number): Promise<void> {
        await this.otpRepository.deleteOtpByUserId(userId);
    }

    // create a new user account. Initial user is always admin of its account
    async createPatronAccount(signUpFormData: SignupForm): Promise<any> {
        try {
            await this.sessionService.destroyExpiredSessions();
        } catch (error: any) {
        }

        const existingEmailUser: UserDto | null = await this.userRepository.findUser({
            where: {
                email: signUpFormData.email,
            },
            include: [
                {
                    association: "account",
                    include: [
                        {
                            association: "patronAccount"
                        }
                    ]
                }
            ]
        });

        const existingPhoneUser: PatronAccountDto | null = await this.patronAccountRepository.findPatronAccount({
            where: {
                phoneNumber: signUpFormData.phoneNumber,
            },
            include: [
                {
                    association: "account",
                    include: [
                        {
                            association: "users"
                        }
                    ]
                }
            ]
        });

        // email must belong to a patron-type role
        if (existingEmailUser && ![2, 4].includes(existingEmailUser.roleId)) {
            throw new CustomError("Email belongs to other type of user", 409);
        }

        // phone must belong to a patron-type role
        if (existingPhoneUser?.account?.users?.[0] && ![2, 4].includes(existingPhoneUser.account.users[0].roleId)) {
            throw new CustomError("Phone number belongs to other type of user", 409);
        }

        // email and phone must belong to the same user, not two different users
        if (existingPhoneUser && existingEmailUser && existingPhoneUser.account?.users![0].userId !== existingEmailUser.userId) {
            throw new CustomError("Email and mobile number belongs to separate users", 409);
        }

        // block if either identifier is already verified — those records are locked
        if ((existingEmailUser && existingEmailUser.phoneNumberVerified) || (existingPhoneUser && existingPhoneUser.account?.users![0].phoneNumberVerified)) {
            throw new CustomError("Verified user already exists either by email or by phone number", 409);
        }

        let userId: number | null = existingEmailUser?.userId ?? existingPhoneUser?.account?.users![0].userId ?? null;
        let patronAccountId: number | null =
            existingEmailUser?.account?.patronAccountId ??
            existingPhoneUser?.patronAccountId ??
            null;

        if (userId !== null) {
            // Unverified draft found — overwrite identifiers and profile atomically
            if (!patronAccountId) {
                throw new CustomError("Account data is inconsistent, please contact support", 500);
            }

            const hashedPassword = await generatePasswordHash(signUpFormData.password!);
            await sequelize.transaction(async (t) => {
                await this.userRepository.updateUser({
                    email: signUpFormData.email,
                    password: hashedPassword,
                }, {userId}, t);

                await this.patronAccountRepository.updatePatronAccount({
                    phoneNumber: signUpFormData.phoneNumber,
                    ...(signUpFormData.firstName) && {firstName: signUpFormData.firstName},
                    ...(signUpFormData.lastName) && {lastName: signUpFormData.lastName},
                    ...(signUpFormData.address) && {address: signUpFormData.address},
                    ...(signUpFormData.city) && {city: signUpFormData.city},
                    ...(signUpFormData.fareCategory) && {fareCategory: signUpFormData.fareCategory},
                    ...(signUpFormData.profilePicture) && {profilePicture: signUpFormData.profilePicture},
                }, {patronAccountId}, t);
            });
        } else {
            const createdPatronAccount = await this.patronAccountRepository.createPatronAccount({
                phoneNumber: signUpFormData.phoneNumber,
                ...(signUpFormData.firstName) && {firstName: signUpFormData.firstName},
                ...(signUpFormData.lastName) && {lastName: signUpFormData.lastName},
                ...(signUpFormData.address) && {address: signUpFormData.address},
                ...(signUpFormData.city) && {city: signUpFormData.city},
                ...(signUpFormData.stateProvince) && {stateProvince: signUpFormData.stateProvince},
                ...(signUpFormData.postalCode) && {zipPostalCode: signUpFormData.postalCode},
                ...(signUpFormData.fareCategory) && {fareCategory: signUpFormData.fareCategory},
                ...(signUpFormData.profilePicture) && {profilePicture: signUpFormData.profilePicture},
                account: {
                    ...(signUpFormData.timeZone && {timeZone: signUpFormData.timeZone}),
                    users: [{
                        email: signUpFormData.email,
                        password: await generatePasswordHash(signUpFormData.password!),
                        roleId: 2,
                    }]
                }
            }, {
                include: [{
                    association: "account", include: [{
                        association: "users"
                    }]
                }],
                fields: [
                    "fareCategory", "phoneNumber", "account.users.email", "account.users.password", "account.users.roleId", "account.timeZone", "profilePicture", "firstName", "lastName", "address", "city", "stateProvince", "zipPostalCode"],
            });

            userId = createdPatronAccount.account!.users![0].userId;
            patronAccountId = createdPatronAccount.patronAccountId ?? null;

            if (signUpFormData.vehicleDescription && signUpFormData.capacity) {
                await this.patronVehicleService.createVehicle({
                    id: 0,
                    vehicleDescription: signUpFormData.vehicleDescription,
                    capacity: signUpFormData.capacity,
                    isActive: true,
                    accountId: createdPatronAccount.account!.accountId
                }, createdPatronAccount.account!.accountId);
            }
        }

        if (patronAccountId && PaymentInformationService.isPaymentInformationComplete(signUpFormData.paymentInformation)) {
            await this.paymentInformationService.savePaymentInformation(
                patronAccountId,
                signUpFormData.paymentInformation!
            );
        }

        // Read phone from DB so OTP and verifyOtp always share the same source of truth
        const patronForOtp = await this.patronAccountRepository.findPatronAccount({
            where: {patronAccountId},
        });
        const phoneForOtp = patronForOtp?.phoneNumber ?? signUpFormData.phoneNumber;

        const otpDelivery = await this.sendPhoneOtpIfAllowed(userId!, phoneForOtp);

        return {
            status: 201,
            data: {
                message: "Patron account created successfully",
                status: otpDelivery.smsSent ? "otp_sent" : "otp_pending",
                userId,
                ...(otpDelivery.cooldownMinutesRemaining !== undefined && {
                    cooldownMinutesRemaining: otpDelivery.cooldownMinutesRemaining
                }),
            }
        };
    }

    async resendOtp(userId: number): Promise<any> {
        const existingUser: UserDto | null = await this.userRepository.findUser({
            where: {
                userId: userId,
            },
            include: [
                {
                    association: "account",
                    include: [
                        {
                            association: "patronAccount"
                        }
                    ]
                },
                {
                    association: "userOtp"
                }
            ]
        });

        if (!existingUser) {
            throw new CustomError("User does not exists", 409);
        }

        if (![2, 4].includes(existingUser.roleId)) {
            throw new CustomError("User belongs to other type", 409);
        }

        if (existingUser.phoneNumberVerified) {
            throw new CustomError("User already verified", 409);
        }

        const phoneNumber = existingUser.account?.patronAccount?.phoneNumber;
        if (!phoneNumber) {
            throw new CustomError("Phone number not found for user", 404);
        }

        this.assertPhoneOtpResendAllowed(existingUser.userOtp?.sentAt);
        await this.sendPhoneOtpIfAllowed(userId, phoneNumber);

        return {status: 201, data: {message: "Otp resent successfully to user", status: "otp_resent"}};
    }

    async getOtpExpiryTime(userId: number): Promise<any> {
        const existingUser: UserDto | null = await this.userRepository.findUser({
            where: {
                userId,
            },
            include: [
                {
                    association: "userOtp"
                }
            ]
        });

        if (!existingUser) {
            throw new CustomError("User does not exists", 409);
        }

        if (![2, 4].includes(existingUser.roleId)) {
            throw new CustomError("User belongs to other type", 409);
        }

        if (existingUser.phoneNumberVerified) {
            throw new CustomError("User already verified", 409);
        }

        const remainingSeconds = this.getOtpCooldownRemainingSeconds(existingUser.userOtp?.sentAt);

        return {
            status: 200,
            data: {
                remainingTime: this.formatOtpCooldownRemaining(remainingSeconds),
                canResend: remainingSeconds === 0,
                sentAt: existingUser.userOtp?.sentAt ?? null,
            }
        };
    }

    async verifyOtp(userId: number, otpCode: string, sessionToken: string, apnToken?: string): Promise<any> {
        const existingUser: UserDto | null = await this.userRepository.findUser({
            where: {
                userId: userId,
            },
            include: [
                {
                    association: "account",
                    include: [
                        {
                            association: "patronAccount"
                        }
                    ]
                }
            ]
        });

        if (!existingUser) {
            throw new CustomError("User does not exists", 409);
        }

        if (![2, 4].includes(existingUser.roleId)) {
            throw new CustomError("User belongs to other type", 409);
        }

        if (existingUser.phoneNumberVerified) {
            throw new CustomError("User already verified", 409);
        }

        const phoneNumber = existingUser.account?.patronAccount?.phoneNumber;
        if (!phoneNumber) {
            throw new CustomError("Phone number not found for user", 404);
        }

        let isOtpApproved = false;
        try {
            isOtpApproved = await checkTwilioVerifyOtp(phoneNumber, otpCode);
        } catch (error: any) {
            throw new CustomError(error.message ?? "Failed to verify code", 502);
        }

        if (!isOtpApproved) {
            throw new CustomError("Invalid or expired OTP", 409);
        }

        await this.userRepository.updateUser({
            phoneNumberVerified: true,
        }, {
            userId: userId
        });

        await this.clearPhoneOtpRecord(userId);

        if (sessionToken) {
            const userSession: SessionDto | null = await this.sessionRepository.findSession({
                where: {
                    userId: userId,
                }
            });
            if (!userSession || DateTime.fromISO(userSession.sessionExpireTimestamp) >= DateTime.now().toUTC()) {
                await this.sessionRepository.deleteSession({
                    where: {
                        userId
                    }
                });

                const sessionExpireAt: string = DateTime.now().plus({hours: 10}).toUTC().toISO();
                const newSessionToken: string = generateRandomToken(32);

                await this.sessionService.createSession({
                    userId: userId,
                    sessionToken: newSessionToken,
                    sessionExpireTimestamp: sessionExpireAt,
                    apnToken: apnToken
                }, {
                    fields: ["userId", "sessionToken", "sessionExpireTimestamp", "apnToken"]
                });

                return {
                    status: 200, data: {
                        message: "Otp verified", sessionToken: {token: newSessionToken, expireTime: sessionExpireAt},
                    }
                };
            }
        }
        return {status: 200, data: {message: "Otp verified"}};
    }

    async listPatronAccounts(pageNumber: number): Promise<any> {
        const patronAccountList: PatronAccountDto[] = await this.patronAccountRepository.findPatronAccounts({
            where: {}, include: [{
                association: "account", attributes: ["accountId"]
            }], order: [["patronAccountId", "ASC"]], limit: 10, offset: (pageNumber - 1) * 10,
            attributes: {
                exclude: ["profilePicture"]
            }
        });

        if (patronAccountList.length < 1) {
            throw new CustomError("No PatronAccount Found", 404);
        }

        return {status: 200, data: {patronAccounts: patronAccountList}};
    }

    async updatePatronAccount(patronAccountId: number, patronAccountFormData: SignupForm): Promise<void> {
        const patronAccountToUpdate: PatronAccountDto | null = await this.patronAccountRepository.findPatronAccount({
            where: {
                patronAccountId: patronAccountId
            }
        });
        if (!patronAccountToUpdate) {
            throw new CustomError("No PatronAccount exists with this id", 404);
        }

        // conditional checks if required field updated than update it else use old one.
        await this.patronAccountRepository.updatePatronAccount({
            ...(patronAccountFormData.firstName) && {firstName: patronAccountFormData.firstName},
            ...(patronAccountFormData.lastName) && {lastName: patronAccountFormData.lastName},
            ...(patronAccountFormData.address) && {address: patronAccountFormData.address},
            ...(patronAccountFormData.stateProvince) && {stateProvince: patronAccountFormData.stateProvince},
            ...(patronAccountFormData.city) && {city: patronAccountFormData.city},
            ...(patronAccountFormData.fareCategory) && {fareCategory: patronAccountFormData.fareCategory},
            ...(patronAccountFormData.profilePicture) && {profilePicture: patronAccountFormData.profilePicture},
        }, {
            patronAccountId: patronAccountId
        });
    }

    async getPatronAccountCount(): Promise<Record<string, any>> {
        let patronAccountsCount: number;

        patronAccountsCount = await this.patronAccountRepository.countPatronAccounts({});

        return {status: 200, data: {patronAccountsCount: patronAccountsCount}};
    }

    async deletePatronAccountById(patronAccountId: number): Promise<Record<string, any>> {
        const patronAccountToDelete: PatronAccountDto | null = await this.patronAccountRepository.findPatronAccount({
            where: {
                patronAccountId: patronAccountId
            }
        });
        if (!patronAccountToDelete) {
            throw new CustomError("No PatronAccount exists with this id", 404);
        }

        const deletedPatronAccountCount: number = await this.patronAccountRepository.deletePatronAccount({
            where: {
                patronAccountId: patronAccountId
            }
        });
        if (deletedPatronAccountCount) {
            return {status: 200, data: {message: "PatronAccount Deleted Successfully"}};
        } else {
            throw new CustomError("No PatronAccount exists with this id", 404);
        }
    }

    // This app has two types of logins one is super admin and one is for patron through mobile app
    // This one is for mobile app
    async authenticatePatron(loginFormData: LoginForm, apnToken?: string): Promise<Record<string, any>> {
        // check if any session is expired.
        try {
            await this.sessionService.destroyExpiredSessions();
        } catch (error: any) {
        }

        // get user with the email and also get role of user.
        const user: UserDto | null = await this.userRepository.findUser({
            where: {
                '$account.patronAccount.phone_number$': loginFormData.phoneNumber
            }, include: [
                {
                    association: "account",
                    attributes: ["accountId", "patronAccountId"],
                    include: [
                        {
                            association: "patronAccount",
                            attributes: ["phoneNumber"],

                        }
                    ]
                },
                {
                    association: "role"
                }
            ]
        });
        // user does not exists
        if (!user) {
            throw new CustomError("Phone number not found", 404);
        }
        // if (["Admin", "Admin"].includes(user.role?.roleType.trim() as string)) {
        // check role of user if it is authorized
        if (!["Patron", "PatronAdmin"].includes(user.role?.roleType.trim() as string)) {
            throw new CustomError("User not found with expected role", 401);
        }
        // compare password hash. Passwords are stored as hashes
        if (!await comparePasswordHash(loginFormData.password, user.password ?? "")) {
            throw new CustomError("Invalid password", 401);
        }
        // create session token and its expiry time.
        const sessionExpireAt: string = DateTime.now().plus({hours: (loginFormData.keepLoggedIn ?? false) ? 4380 : 10}).toUTC().toISO();
        // Token is a random string.
        // [2024-08-22 HH] Need to check if this token does not already exist in database.
        const sessionToken: string = generateRandomToken(32);

        // const prevSessions: Array<SessionDto> = await new SessionRepository().findSessions({
        //     where: {
        //         userId: user.userId,
        //     }
        // })
        //
        // if ( prevSessions.length) {
        //     await Promise.all(prevSessions.map(async (session) => {
        //         await (new SessionRepository()).deleteSession({
        //             where: {
        //                 sessionToken: se
        //             }
        //         })
        //     }))
        // }

        await (new SessionRepository()).deleteSession({
            where: {
                userId: user.userId,
            }
        })

        let isUserVerified: boolean = true;
        let loginOtpStatus: string | undefined;
        let cooldownMinutesRemaining: number | undefined;
        if (!user.phoneNumberVerified) {
            isUserVerified = false;
            const phoneNumber = user.account?.patronAccount?.phoneNumber;
            if (!phoneNumber) {
                throw new CustomError("Phone number not found for user", 404);
            }
            const otpDelivery = await this.sendPhoneOtpIfAllowed(user.userId, phoneNumber);
            loginOtpStatus = otpDelivery.smsSent ? "otp_sent" : "otp_pending";
            cooldownMinutesRemaining = otpDelivery.cooldownMinutesRemaining;
        }

        // create user session.
        await this.sessionService.createSession({
            userId: user.userId, sessionToken: sessionToken, sessionExpireTimestamp: sessionExpireAt, apnToken: apnToken
        }, {
            fields: ["userId", "sessionToken", "sessionExpireTimestamp", "apnToken"]
        });

        // console.log("Session Created (Login):", {
        //     userId: user.userId,
        //     sessionToken,
        //     apnToken
        // });

        // Return user token
        return {
            status: 200,
            data: {
                message: "Login successful",
                sessionToken: {token: sessionToken, expireTime: sessionExpireAt},
                isUserVerified,
                userId: user.userId,
                status: loginOtpStatus,
                ...(cooldownMinutesRemaining !== undefined && {cooldownMinutesRemaining}),
            }
        };
    }

    async logoutPatron(sessionToken: string): Promise<Record<string, any>> {
        // check if any session is expired.
        try {
            await this.sessionService.destroyExpiredSessions();
        } catch (error: any) {
        }
        // If session existed then it will return true
        if (await (new SessionRepository()).deleteSession({
            where: {
                sessionToken: sessionToken
            }
        })) {
            return {status: 200, data: {message: "User logged out"}};
        }
        // user doesn't exist
        throw new CustomError("User not logged in", 401);
    }

    // This is used on mobile side. to get user profile
    async getUserProfile(sessionToken: string): Promise<Record<string, any>> {

        // using user session token get user details
        const session: SessionDto | null = await this.sessionRepository.findSession({
            where: {
                sessionToken: sessionToken,
            }, include: [
                {
                    association: "user",
                    required: true,
                    attributes: ["email"],
                    include: [
                        {
                            association: "account",
                            required: true,
                            attributes: ["accountId", "patronAccountId", "timeZone"],
                            include: [
                                {
                                    association: "patronAccount",
                                    attributes: ["firstName", "lastName", "address", "city", "stateProvince", "zipPostalCode", "phoneNumber", "profilePicture", "createdAt", "currentBalance", "co2EmissionReduced", "transitMiles"]
                                }
                            ]
                        }
                    ]
                }
            ],
        });

        // if token was invalid or user did not find with token then throw error
        if (!session) {
            throw new CustomError("User not found", 404);
        }


        return {
            status: 200, data: {
                userProfile: {
                    userId: session.userId,
                    patronAccountId: session.user?.account?.patronAccountId,
                    firstName: session.user?.account?.patronAccount?.firstName ?? "",
                    lastName: session.user?.account?.patronAccount?.lastName ?? "",
                    address: session.user?.account?.patronAccount?.address ?? "",
                    city: session.user?.account?.patronAccount?.city ?? "",
                    stateProvince: session.user?.account?.patronAccount?.stateProvince ?? "",
                    postalCode: session.user?.account?.patronAccount?.zipPostalCode ?? "",
                    timeZone: session.user?.account?.timeZone ?? "",
                    phoneNumber: session.user?.account?.patronAccount?.phoneNumber ?? "",
                    email: session.user?.email ?? "",
                    profilePicture: session.user?.account?.patronAccount?.profilePicture ?? "",
                    createdAt: session.user?.account?.patronAccount?.createdAt,
                    currentBalance: session.user?.account?.patronAccount?.currentBalance ?? 0,
                    co2EmissionReduced: session.user?.account?.patronAccount?.co2EmissionReduced ?? 0,
                    transitMiles: session.user?.account?.patronAccount?.transitMiles ?? 0
                }
            }
        };
    }

    async updateUserProfile(userId: number, userFormData: SignupForm): Promise<void> {
        const userProfile: UserDto | null = await this.userRepository.findUser({
            where: {
                userId: userId
            }, attributes: ["userId"], include: [{
                association: "account", required: true, attributes: ["patronAccountId"]
            }]
        });

        await this.patronAccountRepository.updatePatronAccount({
            ...(userFormData.firstName) && {firstName: userFormData.firstName},
            ...(userFormData.lastName) && {lastName: userFormData.lastName},
            ...(userFormData.address) && {address: userFormData.address},
            ...(userFormData.stateProvince) && {stateProvince: userFormData.stateProvince},
            ...(userFormData.city) && {city: userFormData.city},
            ...(userFormData.postalCode) && {zipPostalCode: userFormData.postalCode},
            ...(userFormData.fareCategory) && {fareCategory: userFormData.fareCategory},
            ...(userFormData.profilePicture) && {profilePicture: userFormData.profilePicture},
        }, {
            patronAccountId: userProfile?.account?.patronAccountId
        });

        // await this.userRepository.updateUser({
        //     profilePicture: userFormData.profilePicture
        // }, {
        //     userId: userId
        // })
    }

    // verify phone number for forgot password
    async verifyPhoneNumber(phoneNumber: string): Promise<any> {
        const existingPatron: PatronAccountDto | null = await this.patronAccountRepository.findPatronAccount({
            where: {
                phoneNumber: phoneNumber
            },
            include: [
                {
                    association: "account",
                    include: [
                        {
                            association: "users"
                        }
                    ]
                }
            ]
        });
        if (!existingPatron) {
            throw new CustomError("Phone number not found", 404);
        }
        if (!existingPatron.account?.users || existingPatron.account?.users.length < 1) {
            throw new CustomError("No user found for this phone number", 404);
        }
        const existingUser = existingPatron.account.users[0];
        const existingOtp = await this.otpRepository.findOtp({
            where: {userId: existingUser.userId},
        });

        this.assertPhoneOtpResendAllowed(existingOtp?.sentAt);

        try {
            await sendTwilioVerifyOtp(phoneNumber);
        } catch (error: any) {
            throw new CustomError(error.message ?? "Failed to send verification code", 502);
        }

        await this.markPhoneOtpSent(existingUser.userId);

        return {
            status: 200,
            data: {message: "Phone Number Verified Successfully", status: "otp_sent", userId: existingUser.userId}
        };
    }

    // reset password
    async resetPassword(userId: number, password: string | undefined, otpCode: string | undefined): Promise<any> {
        if (!password || password.trim() === "") {
            throw new CustomError("Password is required", 400);
        }
        if (!otpCode || otpCode.trim() === "") {
            throw new CustomError("Otp code is required", 400);
        }
        const existingUser: UserDto | null = await this.userRepository.findUser({
            where: {
                userId: userId,
            },
            include: [
                {
                    association: "account",
                    include: [
                        {
                            association: "patronAccount"
                        }
                    ]
                }
            ]
        });

        if (!existingUser) {
            throw new CustomError("User does not exists", 409);
        }

        const phoneNumber = existingUser.account?.patronAccount?.phoneNumber;
        if (!phoneNumber) {
            throw new CustomError("Phone number not found for user", 404);
        }

        let isOtpApproved = false;
        try {
            isOtpApproved = await checkTwilioVerifyOtp(phoneNumber, otpCode);
        } catch (error: any) {
            throw new CustomError(error.message ?? "Failed to verify code", 502);
        }

        if (!isOtpApproved) {
            throw new CustomError("Invalid or expired OTP", 409);
        }

        await this.userRepository.updateUser({
            password: await generatePasswordHash(password),
        }, {
            userId: userId
        });
        await this.clearPhoneOtpRecord(userId);
        await this.sessionRepository.deleteSession({
            where: {
                userId: existingUser.userId
            }
        });
        return {status: 200, data: {message: "Password reset successfully"}};
    }

    async listOtp(pageNumber: number): Promise<any> {
        try {
            const otpList = await this.otpRepository.findOtps({
                where: {},
                include: [
                    {
                        association: "user",
                        attributes: ["email", "phoneNumberVerified"],
                        include: [
                            {
                                association: "account",
                                include: [
                                    {
                                        association: "patronAccount",
                                        attributes: ["firstName", "lastName", "phoneNumber"]
                                    }
                                ]
                            }
                        ]
                    }
                ],
                order: [["sentAt", "DESC"]],
                limit: 10,
                offset: (pageNumber - 1) * 10
            });

            if (otpList.length < 1) {
                throw new CustomError("No OTP Found", 404);
            }

            return {status: 200, data: {otps: otpList}};
        } catch (error: any) {
            if (error instanceof CustomError) {
                throw error;
            }
            throw new CustomError("Failed to fetch OTP list", 500);
        }
    }

    async getOtpPageCount(): Promise<Record<string, any>> {
        try {
            const otpCount = await this.otpRepository.countOtps({});
            return {status: 200, data: {otpCount}};
        } catch (error: any) {
            throw new CustomError("Failed to fetch OTP count", 500);
        }
    }

    async deleteOtp(otpId: number): Promise<Record<string, any>> {
        try {
            const otpToDelete = await this.otpRepository.findOtp({
                where: {otpId},
            });

            if (!otpToDelete) {
                throw new CustomError("No OTP exists with this id", 404);
            }

            const deletedOtpCount = await this.otpRepository.deleteOtp(otpId);

            if (deletedOtpCount) {
                return {status: 200, data: {message: "OTP record deleted successfully"}};
            }

            throw new CustomError("No OTP exists with this id", 404);
        } catch (error: any) {
            if (error instanceof CustomError) {
                throw error;
            }
            throw new CustomError("Failed to delete OTP record", 500);
        }
    }

}