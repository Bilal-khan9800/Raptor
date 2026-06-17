// import {CustomError, NodeTypeDto, NodeTypeForm} from "../util/interface.utility";
// import {NodeTypeRepository} from "../database_configuration/repository/nodeType.repository";
//
//
// export class NodeTypeService {
//
//     private nodeTypeRepository: NodeTypeRepository;
//
//     constructor() {
//         this.nodeTypeRepository = new NodeTypeRepository();
//     }
//
//     async listNodeTypes(pageNumber: number | null): Promise<Record<string, any>> {
//         const searchConditions: Record<string, any> = {
//             where: {},
//             order: [["nodeTypeId", "ASC"]],
//         };
//         if (pageNumber) {
//             searchConditions["limit"] = 10;
//             searchConditions["offset"] = (pageNumber - 1) * 10;
//         }
//         const nodeTypeList: NodeTypeDto[] = await this.nodeTypeRepository.findNodeTypes(searchConditions);
//
//         if (nodeTypeList.length < 1) {
//             throw new CustomError("No Node Type Found", 404);
//         }
//
//         return { status: 200, data: { nodeTypes: nodeTypeList } };
//     }
//
//     async listNodeTypeOptions(): Promise<Record<string, any>> {
//         const searchConditions: Record<string, any> = {
//             attributes: ["nodeTypeId", "description"],
//             where: {},
//             order: [["nodeTypeId", "ASC"]],
//         };
//         const nodeTypeOptionList: NodeTypeDto[] = await this.nodeTypeRepository.findNodeTypes(searchConditions);
//
//         if (nodeTypeOptionList.length < 1) {
//             throw new CustomError("No Node Type Option Found", 404);
//         }
//
//         return { status: 200, data: { nodeTypeOptions: nodeTypeOptionList } };
//     }
//
//
//     async getNodeTypeCount(): Promise<Record<string, any>> {
//         let nodeTypesCount: number;
//
//         nodeTypesCount = await this.nodeTypeRepository.countNodeTypes({
//             where: {}
//         });
//         return { status: 200, data: { nodeTypesCount: Math.ceil(nodeTypesCount) } };
//     }
//
//     async createNodeTye(nodeTypeData: NodeTypeForm): Promise<Record<string, any>> {
//
//         await this.nodeTypeRepository.createNodeType(nodeTypeData, {
//             fields: ["description", "level", "defRiderTransitTime", "defDriverTransitTime", "priority", "logo"]
//         });
//
//         return { status: 201, data: { message: "Node Type Created Successfully" } };
//     }
//
//     async deleteNodeTypeById(nodeTypeId: number): Promise<Record<string, any>> {
//         const deletedNodeCount: number = await this.nodeTypeRepository.deleteNodeType({
//             where: {
//                 nodeTypeId: nodeTypeId
//             }
//         });
//         if (deletedNodeCount) {
//             return { status: 200, data: { message: "Node Deleted Successfully" } };
//         } else {
//             throw new CustomError("No Node exists with this id", 404);
//         }
//     }
//
//     async updateNodeType(nodeTypeId: number, nodeTypeData: NodeTypeForm): Promise<Record<string, any>> {
//         const nodeType: NodeTypeDto | null = await this.nodeTypeRepository.findNodeTypeByPK(nodeTypeId);
//
//         if (!nodeType) {
//             throw new CustomError("Node type does not exist", 404);
//         }
//
//         await this.nodeTypeRepository.updateNodeType({
//             description: nodeTypeData.description,
//             level: nodeTypeData.level,
//             defRiderTransitTime: nodeTypeData.defRiderTransitTime,
//             defDriverTransitTime: nodeTypeData.defDriverTransitTime,
//             logo: nodeTypeData.logo,
//             priority: nodeTypeData.priority
//         }, {
//             nodeTypeId: nodeTypeId
//         });
//
//         return { status: 200, data: { message: "Node Type Updated Successfully" } }
//     }
// }