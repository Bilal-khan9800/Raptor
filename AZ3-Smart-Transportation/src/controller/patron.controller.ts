import {CustomError, LoginForm, SignupForm} from "../util/interface.utility";
import {PatronAccountService} from "../service/patron.service";
import {cleanAndValidateUSMobileNumber} from "../util/helper.utility";

export class PatronAccountController {

    private patronAccountService: PatronAccountService;

    constructor() {
        this.patronAccountService = new PatronAccountService();
    }

    async createPatronAccount(signupFormData: SignupForm): Promise<Record<string, any>> {
        try {
            // console.log("signupFormData",signupFormData)
            const requiredFields: (keyof SignupForm)[] = [
                "firstName", "lastName",
                "email",
                "password", "phoneNumber",
            ];
            const missingFields = requiredFields.filter(field => !(field in signupFormData));

            if (missingFields.length > 0
                // || !signupFormData.firstName || !signupFormData.lastName
            ) {
                throw new CustomError("Invalid data", 422);
            }
            if (!signupFormData.phoneNumber || !signupFormData.password || !signupFormData.email || !signupFormData.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
                throw new CustomError("Invalid phone number, email or password", 422);
            }

            signupFormData.phoneNumber = cleanAndValidateUSMobileNumber(signupFormData.phoneNumber) ?? "";
            if (!signupFormData.phoneNumber) {
                throw new CustomError("Invalid Phone Number", 422);
            }

            // Handle profile picture formatting
            if (signupFormData.profilePicture && !signupFormData.profilePicture.includes("data:image/")) {
                if (signupFormData.profilePicture.startsWith("/9j/")) {
                    signupFormData.profilePicture = "data:image/jpeg;base64,".concat(signupFormData.profilePicture);
                } else {
                    signupFormData.profilePicture = "data:image/png;base64,".concat(signupFormData.profilePicture);
                }
            }


            // Create Patron Account and generate otp
            return await this.patronAccountService.createPatronAccount(signupFormData);

        } catch (error: any) {
            // console.log(error);
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async resendOtp(userId: number | undefined): Promise<Record<string, any>> {
        try {
            if (!userId) {
                return {status: 422, data: {message: "Invalid userId"}};
            }

            return await this.patronAccountService.resendOtp(userId);

        } catch (error: any) {
            // console.log(error);
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getOtpExpiryTime(userId: number | undefined): Promise<Record<string, any>> {
        try {
            if (!userId) {
                return {status: 422, data: {message: "Invalid userId"}};
            }

            return await this.patronAccountService.getOtpExpiryTime(userId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async verifyOtp(userId: number | undefined, otpCode: string | undefined, sessionToken: string, apnToken?: string): Promise<Record<string, any>> {
        try {
            if (!userId || !otpCode) {
                return {status: 422, data: {message: "Invalid userId or otpCode"}};
            }

            return await this.patronAccountService.verifyOtp(userId, otpCode, sessionToken, apnToken);

        } catch (error: any) {
            // console.log(error);
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async listPatronAccounts(pageNumber: number): Promise<any> {
        try {
            if (!pageNumber || pageNumber < 0) {
                return {status: 422, data: {message: "Invalid page number"}};
            }
            return await this.patronAccountService.listPatronAccounts(pageNumber);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async updatePatronAccount(patronAccountId: number, patronAccountFormData: SignupForm): Promise<Record<string, any>> {
        try {
            // const requiredFields: (keyof SignupForm)[] = ["firstName", "lastName",
            //     // "phoneNumber",
            //     "address",
            //     // "email"
            // ];
            // const missingFields = requiredFields.filter(field => !(field in patronAccountFormData));
            //
            // if (missingFields.length > 0) {
            //     throw new CustomError("Invalid data", 422);
            // }

            // if (!patronAccountFormData.phoneNumber || !patronAccountFormData.email || !patronAccountFormData.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
            //     throw new CustomError("Invalid phone number or email", 422);
            // }

            // patronAccountFormData.phoneNumber = cleanAndValidateUSMobileNumber(patronAccountFormData.phoneNumber) ?? "";
            // if (!patronAccountFormData.phoneNumber) {
            //     throw new CustomError("Invalid Phone Number", 422);
            // }
            if (patronAccountFormData.profilePicture && !patronAccountFormData.profilePicture.includes("data:image/")) {
                if (patronAccountFormData.profilePicture.startsWith("/9j/")) {
                    patronAccountFormData.profilePicture = "data:image/jpeg;base64,".concat(patronAccountFormData.profilePicture);
                } else {
                    patronAccountFormData.profilePicture = "data:image/png;base64,".concat(patronAccountFormData.profilePicture);
                }
            }
            await this.patronAccountService.updatePatronAccount(patronAccountId, patronAccountFormData);

            return {status: 201, data: {message: "Patron updated successfully"}};
        } catch (error: any) {
            // console.log(error)
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getPatronAccountCount(): Promise<any> {
        try {
            return await this.patronAccountService.getPatronAccountCount();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deletePatronAccount(patronAccountId: number): Promise<any> {
        try {
            return await this.patronAccountService.deletePatronAccountById(patronAccountId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async loginPatron(loginFormData: LoginForm, apnToken?: string): Promise<any> {
        try {
            const requiredFields: (keyof LoginForm)[] = ["phoneNumber", "password"];
            const missingFields = requiredFields.filter(field => !(field in loginFormData));

            if (missingFields.length > 0) {
                return {status: 422, data: {message: "Invalid Data"}};
            }
            if (!loginFormData.password || !loginFormData.phoneNumber) {
                return {status: 422, data: {message: "Invalid phone number or password format"}};
            }
            const expectedValidPhoneNumber: string | null = cleanAndValidateUSMobileNumber(loginFormData.phoneNumber);
            if (!expectedValidPhoneNumber) {
                return {status: 422, data: {message: "Invalid phone number"}};
            }
            try {
                loginFormData.phoneNumber = expectedValidPhoneNumber;
                return (await this.patronAccountService.authenticatePatron(loginFormData, apnToken));
            } catch (error: any) {
                if (error instanceof CustomError) {
                    return {status: error.statusCode, data: {message: error.message}};
                }
                return {status: 500, data: {message: error.message}};
            }
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }

    async logoutPatron(sessionToken: string): Promise<any> {
        try {
            if (!sessionToken || sessionToken.length == 0) {
                return {status: 422, data: {message: "Invalid Data"}};
            }
            try {
                return await this.patronAccountService.logoutPatron(sessionToken);
            } catch (error: any) {
                if (error instanceof CustomError) {
                    return {status: error.statusCode, data: {message: error.message}};
                }
                return {status: 500, data: {message: error.message}};
            }
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }

    async getUserProfile(userSessionToken: string): Promise<any> {
        try {
            return await this.patronAccountService.getUserProfile(userSessionToken);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async updateUserProfile(userId: number, userFormData: SignupForm): Promise<Record<string, any>> {
        try {
            // const requiredFields: (keyof SignupForm)[] = ["firstName", "lastName", "phoneNumber", "address", "city", "profilePicture"];
            // const missingFields = requiredFields.filter(field => !(field in userFormData));
            //
            // if (missingFields.length > 0) {
            //     throw new CustomError("Invalid data", 422);
            // }
            // if (!userFormData.phoneNumber) {
            //     throw new CustomError("Invalid phone number", 422);
            // }
            if (userFormData.profilePicture && !userFormData.profilePicture.includes("data:image/")) {
                if (userFormData.profilePicture.startsWith("/9j/")) {
                    userFormData.profilePicture = "data:image/jpeg;base64,".concat(userFormData.profilePicture);
                } else {
                    userFormData.profilePicture = "data:image/png;base64,".concat(userFormData.profilePicture);
                }
            }
            await this.patronAccountService.updateUserProfile(userId, userFormData);

            return {status: 201, data: {message: "User updated successfully"}};
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    // verify phone number for forgot password
    async verifyPhoneNumber(phoneNumber: string): Promise<Record<string, any>> {
        try {
            if (!phoneNumber)
                return {status: 422, data: {message: "Invalid Phone Number"}};

            return await this.patronAccountService.verifyPhoneNumber(phoneNumber);

        } catch (error: any) {
            // console.log(error);
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    // reset password
    async resetPassword(userId: number | undefined, password: string | undefined, otpCode: string | undefined): Promise<Record<string, any>> {
        try {
            if (!userId || !password || !otpCode) {
                return {status: 422, data: {message: "Invalid data"}};
            }
            return await this.patronAccountService.resetPassword(userId, password, otpCode);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async listOtp(pageNumber: number): Promise<Record<string, any>> {
        try {
            if (!pageNumber || pageNumber < 1) {
                return {status: 422, data: {message: "Invalid page number"}};
            }
            return await this.patronAccountService.listOtp(pageNumber);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getOtpPageCount(): Promise<Record<string, any>> {
        try {
            return await this.patronAccountService.getOtpPageCount();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteOtp(otpId: number): Promise<Record<string, any>> {
        try {
            if (!otpId || otpId < 1) {
                return {status: 422, data: {message: "Invalid OTP ID"}};
            }
            return await this.patronAccountService.deleteOtp(otpId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

}