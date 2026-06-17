// import {CustomError, RouteResourceForm} from "../util/interface.utility"
// import {RouteResourceService} from "../service/routeResource.service";
//
//
// export class RouteResourceController {
//
//     private routeResourceService: RouteResourceService;
//
//     constructor() {
//         this.routeResourceService = new RouteResourceService();
//     }
//
//     async listRouteResources(pageNumber: number, sessionToken: string, accountId: number | undefined): Promise<any> {
//         try {
//             if (!pageNumber || pageNumber < 0) {
//                 return {status: 422, data: {message: "Invalid page number"}};
//             }
//             return await this.routeResourceService.listRouteResources(pageNumber, sessionToken, accountId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async createRouteResource(routeResourceFormData: RouteResourceForm, accountId: number | undefined, sessionToken: string): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof RouteResourceForm)[] = ["resourceDescription", "defCapacity", "defMaxWait"];
//             const missingFields = requiredFields.filter(field => !(field in routeResourceFormData));
//
//             if (missingFields.length > 0 || routeResourceFormData.defCapacity < 0 || routeResourceFormData.defMaxWait < 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             await this.routeResourceService.createRouteResource(routeResourceFormData, accountId, sessionToken);
//
//             return {status: 201, data: {message: "Rate Plan created successfully"}};
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async updateRouteResource(routeResourceId: number, routeResourceFormData: RouteResourceForm, sessionToken: string): Promise<Record<string, any>> {
//         try {
//             const requiredFields: (keyof RouteResourceForm)[] = ["resourceDescription", "defCapacity", "defMaxWait"];
//             const missingFields = requiredFields.filter(field => !(field in routeResourceFormData));
//
//             if (missingFields.length > 0 || routeResourceFormData.defCapacity < 0 || routeResourceFormData.defMaxWait < 0) {
//                 throw new CustomError("Invalid data", 422);
//             }
//             await this.routeResourceService.updateRouteResource(routeResourceId, routeResourceFormData, sessionToken);
//
//             return {status: 200, data: {message: "Route resource updated successfully"}};
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async getRouteResourceCount(sessionToken: string, accountId: number | undefined): Promise<any> {
//         try {
//             return await this.routeResourceService.getRouteResourceCount(sessionToken, accountId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async deleteRouteResource(routeResourceId: number, sessionToken: string): Promise<any> {
//         try {
//             return await this.routeResourceService.deleteRouteResourceById(routeResourceId, sessionToken);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async listRouteResourceOptions(sessionToken: string): Promise<any> {
//         try {
//             return await this.routeResourceService.listRouteResourceOptions(sessionToken);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
// }