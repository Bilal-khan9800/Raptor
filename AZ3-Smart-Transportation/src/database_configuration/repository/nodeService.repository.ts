// import {NodeService} from "../db.config"
// import {NodeServiceDto} from "../../util/interface.utility";
//
// export class NodeServiceRepository {
//     constructor() {
//     }
//
//     async findNodeServiceByPK(nodeServiceId: number, attributes: Array<string> = []): Promise<NodeServiceDto | null> {
//         if (attributes.length > 0) {
//             const nodeService: NodeService | null = await NodeService.findByPk(nodeServiceId, {attributes: attributes});
//             return nodeService?.toJSON() as NodeServiceDto ?? null;
//         }
//         const nodeService: NodeService | null = await NodeService.findByPk(nodeServiceId);
//         return nodeService?.toJSON() as NodeServiceDto ?? null;
//     }
//
//     async findNodeServices(whereConditionPaginated: Record<string, any>): Promise<NodeServiceDto[]> {
//         const nodeServiceList: NodeService[] = await NodeService.findAll(whereConditionPaginated);
//         return nodeServiceList.map(nodeService => nodeService.toJSON());
//     }
//
//     async countNodeServices(whereCondition: Record<string, any>): Promise<number> {
//         return await NodeService.count(whereCondition);
//     }
//
//     async createNodeService(nodeServiceToCreate: Record<string, any>, options: Record<string, any>): Promise<NodeServiceDto> {
//         const createdNodeService: NodeService | null = await NodeService.create(nodeServiceToCreate, options);
//         return createdNodeService as unknown as NodeServiceDto;
//     }
//
//     async deleteNodeService(destroyCondition: Record<string, any>): Promise<number> {
//         return await NodeService.destroy(destroyCondition);
//     }
//
//     async updateNodeService(nodeServiceToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
//         await NodeService.update(nodeServiceToUpdate, {where: whereCondition});
//     }
// }