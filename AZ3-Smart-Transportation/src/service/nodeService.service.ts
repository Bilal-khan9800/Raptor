// import {NodeServiceRepository} from "../database_configuration/repository/nodeService.repository";
// import {CustomError, NodeServiceDto} from "../util/interface.utility";
// import {AgencyNodeRepository} from "../database_configuration/repository/agencyNode.repository";
// import {sequelize} from "../database_configuration/db.config";
//
//
// export class NodeServiceService {
//
//     private nodeServiceRepository: NodeServiceRepository;
//     private agencyNodeRepository: AgencyNodeRepository;
//
//     constructor() {
//         this.nodeServiceRepository = new NodeServiceRepository();
//         this.agencyNodeRepository = new AgencyNodeRepository();
//     }
//
//     async listNodeServices(pageNumber: number, nodeId: number | undefined): Promise<Record<string, any>> {
//
//         const nodeServiceList: NodeServiceDto[] = await this.nodeServiceRepository.findNodeServices({
//             limit: 10,
//             offset: (pageNumber - 1) * 10,
//             order: [["serviceId", "ASC"]],
//             ...(nodeId && {
//                 include: [
//                     {
//                         association: "nodes",
//                         through: {
//                             attributes: [],
//                             where: {
//                                 nodeNodeId: nodeId
//                             }
//                         },
//                         required: true,
//                         attributes: [],
//                     }
//                 ]
//             })
//         });
//
//         if (nodeServiceList.length < 1) {
//             throw new CustomError("No Node Logo Found", 404);
//         }
//
//         return {status: 200, data: {nodeServices: nodeServiceList}};
//     }
//
//     async listServiceOptions(nodeId: number): Promise<Record<string, any>> {
//         const nodeOptionsList: NodeServiceDto[] = await this.nodeServiceRepository.findNodeServices({
//             attributes: [
//                 "serviceId", "serviceName",
//                 [sequelize.literal(`(
//                     SELECT CASE WHEN COUNT(*)>0 THEN 1 ELSE 0 END
//                     FROM nodes_services AS ns
//                     WHERE
//                         ns.service_service_id = service_id
//                         AND ns.node_node_id = ${nodeId}
//                 )`), "linked"]
//             ],
//             order: [["serviceId", "ASC"]],
//             ...
//                 (nodeId && {
//                     include: [
//                         {
//                             association: "nodes",
//                             // required: false,
//                             // where: {
//                             //     nodeId: nodeId
//                             // },
//                             through: {
//                                 attributes: [],
//                                 where: {
//                                     nodeNodeId: nodeId
//                                 }
//                             },
//                             attributes: [],
//                         }
//                     ]
//                 })
//         });
//
//         if (nodeOptionsList.length < 1) {
//             throw new CustomError("No Service options found", 404);
//         }
//
//         return {status: 200, data: {nodeServices: nodeOptionsList}};
//     }
//
//     async getNodeServiceCount(nodeId: number | undefined): Promise<Record<string, any>> {
//         let nodeServicesCount: number;
//
//         nodeServicesCount = await this.nodeServiceRepository.countNodeServices({
//             ...(nodeId && {
//                 include: [
//                     {
//                         association: "nodes",
//                         attributes: [],
//                         required: true,
//                         through: {
//                             attributes: [],
//                             where: {
//                                 node_node_id: nodeId
//                             }
//                         }
//                     }
//                 ]
//             })
//         });
//         return {status: 200, data: {nodeServicesCount: Math.ceil(nodeServicesCount)}};
//     }
//
//     async createNodeService(logo: string, serviceName: string): Promise<Record<string, any>> {
//
//         await this.nodeServiceRepository.createNodeService({logo: logo, serviceName: serviceName}, {
//             fields: ["logo", "serviceName"]
//         });
//
//         return {status: 201, data: {message: "Node Logo Created Successfully"}};
//     }
//
//     async AssociateServiceToAgencyNode(agencyNodeId: number, serviceId: number): Promise<Record<string, any>> {
//
//         await this.agencyNodeRepository.AssociateServiceToAgencyNode(agencyNodeId, serviceId);
//
//         return {status: 200, data: {message: "Logo associated successfully"}};
//     }
//
//     async removeAssociatedServiceFromAgencyNode(agencyNodeId: number, serviceId: number): Promise<Record<string, any>> {
//
//         let removedLogoCount: number = await this.agencyNodeRepository.removeAssociatedServiceFromAgencyNode(agencyNodeId, serviceId);
//         if (removedLogoCount) {
//             return {status: 200, data: {message: "Associated logo removed successfully"}};
//         }
//         return {status: 200, data: {message: "Logo is not associated"}};
//     }
//
//     async deleteServiceById(serviceId: number): Promise<Record<string, any>> {
//         const deletedNodeCount: number = await this.nodeServiceRepository.deleteNodeService({
//             where: {
//                 serviceId: serviceId
//             }
//         });
//         if (deletedNodeCount) {
//             return {status: 200, data: {message: "Logo Deleted Successfully"}};
//         } else {
//             throw new CustomError("No Logo exists with this id", 404);
//         }
//     }
//
//     async updateService(serviceId: number, logo: string, serviceName: string): Promise<Record<string, any>> {
//         const nodeService: NodeServiceDto | null = await this.nodeServiceRepository.findNodeServiceByPK(serviceId);
//
//         if (!nodeService) {
//             throw new CustomError("Node service does not exist", 404);
//         }
//         if (nodeService.logo === logo && nodeService.nodeServiceName === serviceName) {
//             return {status: 200, data: {message: "No updates made"}}
//         }
//
//         await this.nodeServiceRepository.updateNodeService({
//             logo: logo,
//             serviceName: serviceName
//         }, {
//             serviceId: serviceId
//         });
//
//         return {status: 200, data: {message: "Node service Updated Successfully"}}
//     }
// }