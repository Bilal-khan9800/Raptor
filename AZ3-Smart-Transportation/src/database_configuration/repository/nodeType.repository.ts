// import {NodeType} from "../db.config"
// import {NodeTypeDto} from "../../util/interface.utility";
//
// export class NodeTypeRepository {
//     constructor() {
//     }
//
//     async findNodeTypeByPK(nodeTypeId: number, attributes: Array<string> = []): Promise<NodeTypeDto | null> {
//         if (attributes.length > 0) {
//             const nodeType: NodeType | null = await NodeType.findByPk(nodeTypeId, { attributes: attributes });
//             return nodeType?.toJSON() as NodeTypeDto ?? null;
//         }
//         const nodeType: NodeType | null = await NodeType.findByPk(nodeTypeId);
//         return nodeType?.toJSON() as NodeTypeDto ?? null;
//     }
//
//     async findNodeTypes(whereConditionPaginated: Record<string, any>): Promise<NodeTypeDto[]> {
//         const nodeTypeList: NodeType[] = await NodeType.findAll(whereConditionPaginated);
//         return nodeTypeList.map(nodeType => nodeType.toJSON());
//     }
//
//     async countNodeTypes(whereCondition: Record<string, any>): Promise<number> {
//         return await NodeType.count(whereCondition);
//     }
//
//     async createNodeType(nodeTypeToCreate: Record<string, any>, associations: Record<string, any>): Promise<NodeTypeDto> {
//         const createdNodeType: NodeType | null = await NodeType.create(nodeTypeToCreate, associations);
//         return createdNodeType as unknown as NodeTypeDto;
//     }
//
//     async deleteNodeType(destroyCondition: Record<string, any>): Promise<number> {
//         return await NodeType.destroy(destroyCondition);
//     }
//
//     async updateNodeType(nodeTypeToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
//         await NodeType.update(nodeTypeToUpdate, { where: whereCondition });
//     }
// }