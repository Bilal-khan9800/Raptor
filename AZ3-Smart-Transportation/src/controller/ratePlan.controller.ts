// import {CustomError, RatePlanForm} from "../util/interface.utility"
// import {RatePlanService} from "../service/ratePlan.service";
//
//
// export class RatePlanController {
//
//     private ratePlanService: RatePlanService;
//
//     constructor() {
//         this.ratePlanService = new RatePlanService();
//     }
//
//     async listRatePlans(pageNumber: number): Promise<any> {
//         try {
//             if (!pageNumber || pageNumber < 0) {
//                 return {status: 422, data: {message: "Invalid page number"}};
//             }
//             return await this.ratePlanService.listRatePlans(pageNumber);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async createRatePlan(ratePlanFormData: RatePlanForm): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof RatePlanForm)[] = ["ratePlanName", "rideCostPerMile", "rideCostPerMinute", "driveCostPerMile", "driveCostPerMinute"];
//             const missingFields = requiredFields.filter(field => !(field in ratePlanFormData));
//
//             if (missingFields.length > 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             if (ratePlanFormData.driveCostPerMile < 0.00 || ratePlanFormData.rideCostPerMile < 0.00 || ratePlanFormData.driveCostPerMinute < 0.00 || ratePlanFormData.rideCostPerMinute < 0.00) {
//                 throw new CustomError("Cost should be more than 0", 422);
//             }
//             await this.ratePlanService.createRatePlan(ratePlanFormData);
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
//     async updateRatePlan(ratePlanId: number, ratePlanFormData: RatePlanForm): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof RatePlanForm)[] = ["ratePlanName", "rideCostPerMile", "rideCostPerMinute", "driveCostPerMile", "driveCostPerMinute"];
//             const missingFields = requiredFields.filter(field => !(field in ratePlanFormData));
//
//             if (missingFields.length > 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             if (ratePlanFormData.driveCostPerMile <= 0.0 || ratePlanFormData.rideCostPerMile <= 0.0 || ratePlanFormData.driveCostPerMinute <= 0.0 || ratePlanFormData.rideCostPerMinute <= 0.0) {
//                 throw new CustomError("Cost should be more than 0", 422);
//             }
//             await this.ratePlanService.updateRatePlan(ratePlanId, ratePlanFormData);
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
//     async getRatePlanCount(): Promise<any> {
//         try {
//             return await this.ratePlanService.getRatePlanCount();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async deleteRatePlan(ratePlanId: number): Promise<any> {
//         try {
//             return await this.ratePlanService.deleteRatePlanById(ratePlanId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async listRatePlanOptions(): Promise<any> {
//         try {
//             return await this.ratePlanService.listRatePlanOptions();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
// }