// import {CustomError} from "../util/interface.utility";
// import {RiderRouteService} from "../service/riderRoute.service";
//
// export class RiderRouteController {
//
//     private riderRouteService: RiderRouteService;
//
//     constructor() {
//         this.riderRouteService = new RiderRouteService();
//     }
//
//     async listRiderRoutes(pageNumber: number, sessionToken: string): Promise<any> {
//         try {
//             return await this.riderRouteService.listRiderRoutes(pageNumber, sessionToken);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async getRiderRoutePageCount(): Promise<any> {
//         try {
//             return await this.riderRouteService.getRiderRoutePageCount();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async batchImportRiderRoutes(fileToImport: Express.Multer.File, sessionToken: string): Promise<any> {
//         if (!fileToImport) {
//             return {status: 400, data: {message: "No file uploaded for batch import"}}
//         }
//         if (!(["text/csv", "application/vnd.ms-excel"].includes(fileToImport.mimetype))) {
//             return {status: 422, data: {message: "Unsupported file type"}}
//         }
//         try {
//             return await this.riderRouteService.batchImportRiderRoutes(fileToImport, sessionToken);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async batchProcessFindMatchingRoutes(fileToImport: Express.Multer.File, scheduleFastestRoute: boolean, sessionToken: string): Promise<any> {
//         if (!fileToImport) {
//             return {status: 400, data: {message: "No file uploaded for batch import"}}
//         }
//         if (!(["text/csv", "application/vnd.ms-excel"].includes(fileToImport.mimetype))) {
//             return {status: 422, data: {message: "Unsupported file type"}}
//         }
//         try {
//             return await this.riderRouteService.batchProcessFindMatchingRoutes(fileToImport, scheduleFastestRoute, sessionToken);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async getScheduledRouteDetail(rrouteId: number | undefined, requestType: string | undefined, sessionToken: string): Promise<any> {
//         try {
//             if (!rrouteId || !requestType) {
//                 throw new CustomError("Invalid data", 400);
//             }
//             return await this.riderRouteService.getScheduledRouteDetail(rrouteId, requestType, sessionToken);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async getScheduledRoutesBetweenTimeWindow(nodeId: number | undefined, startTime: string | undefined, endTime: string | undefined, sessionToken: string): Promise<any> {
//         try {
//             if (!nodeId || !startTime || !endTime) {
//                 throw new CustomError("Invalid data", 400);
//             }
//             return await this.riderRouteService.getScheduledRoutesBetweenTimeWindow(nodeId, startTime, endTime, sessionToken);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async getRiderRouteCoordinateForAddress(rrouteId: number | undefined): Promise<any> {
//         try {
//             if (!rrouteId) {
//                 throw new CustomError("Invalid data", 400);
//             }
//             return await this.riderRouteService.getRiderRouteCoordinateForAddress(rrouteId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async isRiderRouteScheduled(rrouteId: number | undefined): Promise<any> {
//         try {
//             if (!rrouteId) {
//                 throw new CustomError("Invalid data", 400);
//             }
//             return await this.riderRouteService.isRiderRouteScheduled(rrouteId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
// }