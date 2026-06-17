// import {CommercialTransitAccountForm, CustomError} from "../util/interface.utility";
// import {TransitAccountService} from "../service/transit.service";
//
//
// export class TransitAccountController {
//
//     private transitAccountService: TransitAccountService;
//
//     constructor() {
//         this.transitAccountService = new TransitAccountService();
//     }
//
//     async listTransitAccounts(pageNumber: number): Promise<any> {
//         try {
//             if (!pageNumber || pageNumber < 0) {
//                 return {status: 422, data: {message: "Invalid page number"}};
//             }
//             return await this.transitAccountService.listTransitAccounts(pageNumber);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async createTransitAccount(transitAccountFormData: CommercialTransitAccountForm): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof CommercialTransitAccountForm)[] = ["companyName", "businessAddress", "clipperCode", "ratePlanId", "email", "password", "profilePicture"];
//             const missingFields = requiredFields.filter(field => !(field in transitAccountFormData));
//
//             if (missingFields.length > 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             if (!transitAccountFormData.password || !transitAccountFormData.email || !transitAccountFormData.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
//                 throw new CustomError("Invalid email or password", 422);
//             }
//             if (transitAccountFormData.profilePicture && !transitAccountFormData.profilePicture.includes("data:image/")) {
//                 if (transitAccountFormData.profilePicture.startsWith("/9j/")) {
//                     transitAccountFormData.profilePicture = "data:image/jpeg;base64,".concat(transitAccountFormData.profilePicture);
//                 } else {
//                     transitAccountFormData.profilePicture = "data:image/png;base64,".concat(transitAccountFormData.profilePicture);
//                 }
//             }
//             await this.transitAccountService.createTransitAccount(transitAccountFormData);
//
//             return {status: 201, data: {message: "Transit Account created successfully"}};
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async updateTransitAccount(transitAccountId: number, transitAccountFormData: CommercialTransitAccountForm): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof CommercialTransitAccountForm)[] = ["companyName", "businessAddress", "clipperCode", "ratePlanId"];
//             const missingFields = requiredFields.filter(field => !(field in transitAccountFormData));
//
//             if (missingFields.length > 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//
//             await this.transitAccountService.updateTransitAccount(transitAccountId, transitAccountFormData);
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
//     async getTransitAccountCount(): Promise<any> {
//         try {
//             return await this.transitAccountService.getTransitAccountCount();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async deleteTransitAccount(transitAccountId: number): Promise<any> {
//         try {
//             return await this.transitAccountService.deleteTransitAccountById(transitAccountId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
// }