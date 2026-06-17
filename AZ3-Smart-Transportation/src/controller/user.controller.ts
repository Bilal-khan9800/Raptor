import {CustomError, LoginForm} from "../util/interface.utility"
import {UserService} from "../service/user.service";


export class UserController {

    private userService: UserService;

    constructor() {
        this.userService = new UserService();
    }

    async loginUser(loginFormData: LoginForm, userSessionToken?: string | undefined, apnToken?: string): Promise<any> {
        const requiredFields: (keyof LoginForm)[] = ["email", "password"];
        const missingFields = requiredFields.filter(field => !(field in loginFormData));

        if (missingFields.length > 0) {
            return {status: 422, data: {message: "Invalid Data"}};
        }
            // else if (!userSessionToken) {
            //     return { status: 422, data: { message: "Invalid Session Token" } };
        // }
        else if (!loginFormData.password || !loginFormData.email || !loginFormData.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
            return {status: 422, data: {message: "Invalid email or password format"}};
        } else {
            try {
                return await this.userService.authenticateUser(loginFormData, userSessionToken, apnToken);
            } catch (error: any) {
                if (error instanceof CustomError) {
                    return {status: error.statusCode, data: {message: error.message}};
                }
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async logoutUser(sessionToken?: string): Promise<any> {
        try {
            if (!sessionToken || sessionToken.length == 0) {
                return {status: 422, data: {message: "Invalid Data"}};
            }
            try {
                return await this.userService.logoutUser(sessionToken);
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

    // async getRoleByEmail(email?: string): Promise<any> {
    //     try {
    //         if (!email || email.length == 0) {
    //             return { status: 422, data: { message: "Invalid Data" } };
    //         }
    //         try {
    //             return await this.userService.getRoleByEmail(email);
    //         } catch (error: any) {
    //             if (error instanceof CustomError) {
    //                 return { status: error.statusCode, data: { message: error.message } };
    //             }
    //         }
    //     } catch (error: any) {
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    async listUsers(pageNumber: number, accountId: number | null, accountType: string | null): Promise<any> {
        try {
            if (!pageNumber || pageNumber < 0) {
                return {status: 422, data: {message: "Invalid page number"}};
            }
            return await this.userService.listUsers(pageNumber, accountId, accountType);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getUserCount(accountId: number | null, accountype: string | null): Promise<any> {
        try {
            return await this.userService.getUserCount(accountId, accountype);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getCommercialTransitAccountOptionsList(requiredAdminRoles: Array<string>): Promise<any> {
        try {
            return await this.userService.getCommercialTransitAccountOptionsList(requiredAdminRoles);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async createAdmin(requestBody: { email?: string; password?: string }): Promise<any> {
        try {
            const {email, password} = requestBody;

            if (!email || !password) {
                return {status: 422, data: {message: "Invalid Data"}};
            }

            if (!email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
                return {status: 422, data: {message: "Invalid email or password format"}};
            }

            return await this.userService.createAdmin(email, password);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteAdmin(userId: number): Promise<any> {
        try {
            if (!userId || userId <= 0) {
                return {status: 422, data: {message: "Invalid user ID"}};
            }
            return await this.userService.deleteAdmin(userId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async updateAdminPassword(userId: number, requestBody: { password?: string }): Promise<any> {
        try {
            const {password} = requestBody;

            if (!userId || userId <= 0 || !password) {
                return {status: 422, data: {message: "Invalid Data"}};
            }

            return await this.userService.updateAdminPassword(userId, password);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }


    // async getUserHistory(pageNumber: number, userSessionToken: string, accountId: number | undefined): Promise<any> {
    //     try {
    //         return await this.userService.getUserHistory(pageNumber, userSessionToken, accountId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }


    // async deleteUser(userId: number, sessionToken: string): Promise<any> {
    //     try {
    //         return await this.userService.deleteUserById(userId, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }


}