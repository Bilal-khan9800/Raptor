// import {CustomError} from "../util/interface.utility";
// import {RouteNodeService} from "../service/routeNode.service";
//
//
// export class RouteNodeController {
//
//     private routeNodeService: RouteNodeService;
//
//     constructor() {
//         this.routeNodeService = new RouteNodeService();
//     }
//
//     async listRouteNodesByRouteId(routeId: number, pageNumber: number, sessionToken: string): Promise<any> {
//         if (!routeId) {
//             return {status: 422, data: {message: "Invalid data"}};
//         }
//         try {
//             return await this.routeNodeService.listRouteNodesByRouteId(routeId, pageNumber, sessionToken);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async getRouteNodePageCount(routeId: number): Promise<any> {
//         try {
//             return await this.routeNodeService.getRouteNodePageCount(routeId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
// }