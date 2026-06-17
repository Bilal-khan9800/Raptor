import {CustomError} from "../util/interface.utility";
import {AgencyAccountService} from "../service/agencyAccount.service";


export class AgencyAccountController {

    private agencyAccountService: AgencyAccountService;

    constructor() {
        this.agencyAccountService = new AgencyAccountService();
    }

    // async listAgencyAccounts(pageNumber: number): Promise<any> {
    //     try {
    //         if (!pageNumber || pageNumber < 0) {
    //             return {status: 422, data: {message: "Invalid page number"}};
    //         }
    //         return await this.agencyAccountService.listAgencyAccounts(pageNumber);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    async listAgencyAccounts(pageNumber: number, listOutOfServiceAccounts: boolean): Promise<any> {
        try {
            if (!pageNumber || pageNumber < 0) {
                return {status: 422, data: {message: "Invalid page number"}};
            }
            return await this.agencyAccountService.listAgencyAccounts(pageNumber, listOutOfServiceAccounts);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async toggleAgencyServiceStatus(agencyAccountId: string | undefined): Promise<any> {
        try {
            if (!agencyAccountId) {
                throw new CustomError("Invalid agency id", 400);
            }
            return await this.agencyAccountService.toggleAgencyServiceStatus(agencyAccountId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }


    async listAgencyAccountMeta(fetchName: boolean, fetchIdentifier: boolean, fetchAgencyType: boolean, fetchMapping: boolean, fetchColor: boolean, fetchGTFSOnly: boolean): Promise<any> {
        try {
            return await this.agencyAccountService.listAgencyAccountMeta(fetchName, fetchIdentifier, fetchAgencyType, fetchMapping, fetchColor, fetchGTFSOnly);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getAgencyAccountCount(listOutOfServiceAccounts: boolean): Promise<any> {
        try {
            return await this.agencyAccountService.getAgencyAccountCount(listOutOfServiceAccounts);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async updateAgencyLogo(agencyAccountId: string,
                           // imageToImport: Express.Multer.File
                           agencyLogo: string | null | undefined): Promise<any> {
        try {
            // if (!agencyLogo) {
            //     return {status: 400, data: {message: "No image uploaded for import or invalid data"}}
            // }


            // if (!(['image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/tiff', 'image/webp'].includes(imageToImport.mimetype))) {
            //     return {status: 422, data: {message: "Unsupported file type"}}
            // }
            return await this.agencyAccountService.updateAgencyLogo(agencyAccountId,
                // imageToImport.buffer.toString("base64")
                agencyLogo);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async updateAgencyDetails(
        agencyAccountId: string,
        requestBody: { phoneNumber?: string; email?: string; isOutOfService?: boolean }
    ): Promise<any> {
        try {
            if (!agencyAccountId) {
                return {status: 422, data: {message: "Invalid agency id"}};
            }

            return await this.agencyAccountService.updateAgencyDetails(agencyAccountId, requestBody);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    //
    // async createAgencyAccount(agencyAccountFormData: AgencyTransitAccountForm): Promise<Record<string, any>> {
    //     try {
    //         const requiredFields: (keyof AgencyTransitAccountForm)[] = ["companyName", "businessAddress", "clipperCode", "ratePlanId", "email", "password", "profilePicture"];
    //         const missingFields = requiredFields.filter(field => !(field in agencyAccountFormData));
    //
    //         if (missingFields.length > 0) {
    //             throw new CustomError("Invalid data", 422);
    //         }
    //         if (!agencyAccountFormData.password || !agencyAccountFormData.email || !agencyAccountFormData.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
    //             throw new CustomError("Invalid email or password", 422);
    //         }
    //         if (agencyAccountFormData.profilePicture && !agencyAccountFormData.profilePicture.includes("data:image/")) {
    //             if (agencyAccountFormData.profilePicture.startsWith("/9j/")) {
    //                 agencyAccountFormData.profilePicture = "data:image/jpeg;base64,".concat(agencyAccountFormData.profilePicture);
    //             } else {
    //                 agencyAccountFormData.profilePicture = "data:image/png;base64,".concat(agencyAccountFormData.profilePicture);
    //             }
    //         }
    //         await this.agencyAccountService.createAgencyAccount(agencyAccountFormData);
    //
    //         return {status: 201, data: {message: "Agency Account created successfully"}};
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }
    //
    // async updateAgencyAccount(agencyAccountId: number, agencyAccountFormData: AgencyTransitAccountForm): Promise<Record<string, any>> {
    //     try {
    //         const requiredFields: (keyof AgencyTransitAccountForm)[] = ["companyName", "businessAddress", "clipperCode", "ratePlanId"];
    //         const missingFields = requiredFields.filter(field => !(field in agencyAccountFormData));
    //
    //         if (missingFields.length > 0) {
    //             throw new CustomError("Invalid data", 422);
    //         }
    //         await this.agencyAccountService.updateAgencyAccount(agencyAccountId, agencyAccountFormData);
    //
    //         return {status: 201, data: {message: "Rate Plancreated successfully"}};
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }
    //
    // async getAgencyAccountCount(): Promise<any> {
    //     try {
    //         return await this.agencyAccountService.getAgencyAccountCount();
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }
    //
    // async deleteAgencyAccount(agencyAccountId: number): Promise<any> {
    //     try {
    //         return await this.agencyAccountService.deleteAgencyAccountById(agencyAccountId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }
}