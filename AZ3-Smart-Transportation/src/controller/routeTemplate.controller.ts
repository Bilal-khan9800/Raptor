// import {CustomError, RouteTemplateForm} from "../util/interface.utility"
// import {RouteTemplateService} from "../service/routeTemplate.service";
//
//
// export class RouteTemplateController {
//
//     private routeTemplateService: RouteTemplateService;
//
//     constructor() {
//         this.routeTemplateService = new RouteTemplateService();
//     }
//
//     async listRouteTemplates(pageNumber: number): Promise<any> {
//         try {
//             if (!pageNumber || pageNumber < 0) {
//                 return {status: 422, data: {message: "Invalid page number"}};
//             }
//             return await this.routeTemplateService.listRouteTemplates(pageNumber);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async createRouteTemplate(routeTemplateFormData: RouteTemplateForm): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof RouteTemplateForm)[] = ["description", "fixedRoute", "defCapacity", "defMaxWait", "gisRenderUsingRoad", "logo"];
//             const missingFields = requiredFields.filter(field => !(field in routeTemplateFormData));
//
//             if (missingFields.length > 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             await this.routeTemplateService.createRouteTemplate(routeTemplateFormData);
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
//     async updateRouteTemplate(routeTemplateId: number, routeTemplateFormData: RouteTemplateForm): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof RouteTemplateForm)[] = ["description", "fixedRoute", "defCapacity", "defMaxWait", "gisRenderUsingRoad", "logo"];
//             const missingFields = requiredFields.filter(field => !(field in routeTemplateFormData));
//
//             if (missingFields.length > 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             await this.routeTemplateService.updateRouteTemplate(routeTemplateId, routeTemplateFormData);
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
//     async getRouteTemplateCount(): Promise<any> {
//         try {
//             return await this.routeTemplateService.getRouteTemplateCount();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async deleteRouteTemplate(routeTemplateId: number): Promise<any> {
//         try {
//             return await this.routeTemplateService.deleteRouteTemplateById(routeTemplateId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async listRouteTemplateOptions(): Promise<any> {
//         try {
//             return await this.routeTemplateService.listRouteTemplateOptions();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
// }