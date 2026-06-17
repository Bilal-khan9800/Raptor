// import {CommercialTransitAccountForm, CustomError} from "../util/interface.utility";
// import {CommercialAccountService} from "../service/commercial.service";
//
//
// export class CommercialAccountController {
//
//     private commercialAccountService: CommercialAccountService;
//
//     constructor() {
//         this.commercialAccountService = new CommercialAccountService();
//     }
//
//     async listCommercialAccounts(pageNumber: number): Promise<any> {
//         try {
//             if (!pageNumber || pageNumber < 0) {
//                 return {status: 422, data: {message: "Invalid page number"}};
//             }
//             return await this.commercialAccountService.listCommercialAccounts(pageNumber);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async createCommercialAccount(commercialAccountFormData: CommercialTransitAccountForm): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof CommercialTransitAccountForm)[] = ["companyName", "businessAddress", "clipperCode", "ratePlanId", "email", "password", "profilePicture"];
//             const missingFields = requiredFields.filter(field => !(field in commercialAccountFormData));
//
//             if (missingFields.length > 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             if (!commercialAccountFormData.password || !commercialAccountFormData.email || !commercialAccountFormData.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
//                 throw new CustomError("Invalid email or password", 422);
//             }
//             if (commercialAccountFormData.profilePicture && !commercialAccountFormData.profilePicture.includes("data:image/")) {
//                 if (commercialAccountFormData.profilePicture.startsWith("/9j/")) {
//                     commercialAccountFormData.profilePicture = "data:image/jpeg;base64,".concat(commercialAccountFormData.profilePicture);
//                 } else {
//                     commercialAccountFormData.profilePicture = "data:image/png;base64,".concat(commercialAccountFormData.profilePicture);
//                 }
//             }
//             await this.commercialAccountService.createCommercialAccount(commercialAccountFormData);
//
//             return {status: 201, data: {message: "Commercial Account created successfully"}};
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async updateCommercialAccount(commercialAccountId: number, commercialAccountFormData: CommercialTransitAccountForm): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof CommercialTransitAccountForm)[] = ["companyName", "businessAddress", "clipperCode", "ratePlanId"];
//             const missingFields = requiredFields.filter(field => !(field in commercialAccountFormData));
//
//             if (missingFields.length > 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             await this.commercialAccountService.updateCommercialAccount(commercialAccountId, commercialAccountFormData);
//
//             return {status: 201, data: {message: "Rate Plancreated successfully"}};
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async getCommercialAccountCount(): Promise<any> {
//         try {
//             return await this.commercialAccountService.getCommercialAccountCount();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async deleteCommercialAccount(commercialAccountId: number): Promise<any> {
//         try {
//             return await this.commercialAccountService.deleteCommercialAccountById(commercialAccountId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
// }