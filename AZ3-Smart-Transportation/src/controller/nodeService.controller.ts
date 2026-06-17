// import {CustomError} from "../util/interface.utility"
// import {NodeServiceService} from "../service/nodeService.service";
//
//
// export class NodeServiceController {
//
//     private nodeServiceService: NodeServiceService;
//
//     constructor() {
//         this.nodeServiceService = new NodeServiceService();
//     }
//
//     async listNodeServices(pageNumber: number | null, nodeId: number | undefined): Promise<any> {
//         try {
//             if (!pageNumber || pageNumber < 0) {
//                 return {status: 422, data: {message: "Invalid page number"}};
//             }
//             return await this.nodeServiceService.listNodeServices(pageNumber, nodeId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async listServiceOptions(nodeId: number | undefined): Promise<any> {
//         try {
//             if (!nodeId) {
//                 throw new CustomError("Invalid data", 400)
//             }
//             return await this.nodeServiceService.listServiceOptions(nodeId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async createNodeService(
//         // imageToImport: Express.Multer.File
//         serviceLogo: string | undefined, serviceName: string | undefined): Promise<any> {
//         try {
//             if (!serviceLogo
//                 // !imageToImport
//                 || !serviceName) {
//                 return {status: 400, data: {message: "No image uploaded for import (invalid data)"}}
//             }
//             // if (!(['image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/tiff', 'image/webp'].includes(imageToImport.mimetype))) {
//             //     return {status: 422, data: {message: "Unsupported file type"}}
//             // }
//             return await this.nodeServiceService.createNodeService(
//                 // imageToImport.buffer.toString("base64")
//                 serviceLogo, serviceName);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async AssociateServiceToAgencyNode(agencyNodeId: number, serviceId: number): Promise<any> {
//         try {
//             if (!agencyNodeId || !serviceId) {
//                 throw new CustomError("Invalid data", 400)
//             }
//             return await this.nodeServiceService.AssociateServiceToAgencyNode(agencyNodeId, serviceId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async removeAssociatedServiceFromAgencyNode(agencyNodeId: number, serviceId: number): Promise<any> {
//         try {
//             if (!agencyNodeId || !serviceId) {
//                 throw new CustomError("Invalid data", 400)
//             }
//             return await this.nodeServiceService.removeAssociatedServiceFromAgencyNode(agencyNodeId, serviceId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async getNodeServiceCount(nodeId: number | undefined): Promise<any> {
//         try {
//             return await this.nodeServiceService.getNodeServiceCount(nodeId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async deleteService(serviceId: number): Promise<any> {
//         try {
//             return await this.nodeServiceService.deleteServiceById(serviceId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
//
//     async updateService(serviceId: number,
//                         // imageToImport: Express.Multer.File
//                         serviceLogo: string | undefined, serviceName: string | undefined): Promise<any> {
//         try {
//             if (!serviceLogo
//                 // imageToImport
//                 || !serviceName) {
//                 return {status: 400, data: {message: "No image uploaded for import or invalid data"}}
//             }
//             // if (!(['image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/tiff', 'image/webp'].includes(imageToImport.mimetype))) {
//             //     return {status: 422, data: {message: "Unsupported file type"}}
//             // }
//             return await this.nodeServiceService.updateService(serviceId,
//                 // imageToImport.buffer.toString("base64")
//                 serviceLogo, serviceName);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return {status: error.statusCode, data: {message: error.message}};
//             }
//             return {status: 500, data: {message: error.message}};
//         }
//     }
// }