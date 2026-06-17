// import {CustomError, NodeTypeForm} from "../util/interface.utility"
// import {NodeTypeService} from "../service/nodeType.service";
//
//
// export class NodeTypeController {
//
//     private nodeTypeService: NodeTypeService;
//
//     constructor() {
//         this.nodeTypeService = new NodeTypeService();
//     }
//
//     async listNodeTypes(pageNumber: number | null): Promise<any> {
//         try {
//             // if (!pageNumber || pageNumber < 0) {
//             //     return { status: 422, data: { message: "Invalid page number" } };
//             // }
//             return await this.nodeTypeService.listNodeTypes(pageNumber);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return { status: error.statusCode, data: { message: error.message } };
//             }
//             return { status: 500, data: { message: error.message } };
//         }
//     }
//
//     async listNodeTypeOptions(): Promise<any> {
//         try {
//             return await this.nodeTypeService.listNodeTypeOptions();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return { status: error.statusCode, data: { message: error.message } };
//             }
//             return { status: 500, data: { message: error.message } };
//         }
//     }
//
//     async createNodeType(nodeTypeData: NodeTypeForm): Promise<any> {
//         const requiredFields: (keyof NodeTypeForm)[] = ["description", "level", "defRiderTransitTime", "defDriverTransitTime", "priority", "logo"];
//         const missingFields = requiredFields.filter(field => !(field in nodeTypeData));
//
//         if (missingFields.length > 0) {
//             return { status: 422, data: { message: "Invalid Data" } };
//         }
//         // if (!nodeTypeData.description || !nodeTypeData.logo) {
//         //     return { status: 422, data: { message: "Missing Required Columns" } };
//         // }
//         try {
//             return await this.nodeTypeService.createNodeTye(nodeTypeData);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return { status: error.statusCode, data: { message: error.message } };
//             }
//             return { status: 500, data: { message: error.message } };
//         }
//     }
//
//     async getNodeTypeCount(): Promise<any> {
//         try {
//             return await this.nodeTypeService.getNodeTypeCount();
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return { status: error.statusCode, data: { message: error.message } };
//             }
//             return { status: 500, data: { message: error.message } };
//         }
//     }
//
//     async deleteNodeType(nodeTypeId: number): Promise<any> {
//         try {
//             return await this.nodeTypeService.deleteNodeTypeById(nodeTypeId);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return { status: error.statusCode, data: { message: error.message } };
//             }
//             return { status: 500, data: { message: error.message } };
//         }
//     }
//
//     async updateNodeType(nodeTypeId: number, nodeTypeData: NodeTypeForm): Promise<any> {
//         const requiredFields: (keyof NodeTypeForm)[] = ["description", "level", "defRiderTransitTime", "defDriverTransitTime", "priority", "logo"];
//         const missingFields = requiredFields.filter(field => !(field in nodeTypeData));
//
//         if (missingFields.length > 0) {
//             return { status: 422, data: { message: "Invalid Data" } };
//         }
//         try {
//             return await this.nodeTypeService.updateNodeType(nodeTypeId, nodeTypeData);
//         } catch (error: any) {
//             if (error instanceof CustomError) {
//                 return { status: error.statusCode, data: { message: error.message } };
//             }
//             return { status: 500, data: { message: error.message } };
//         }
//     }
// }