// import {NodeToNode, sequelize} from "../db.config"
// import {NodeToNodeDto} from "../../util/interface.utility";
//
// export class NodeToNodeRepository {
//     constructor() {
//     }
//
//
//     async findN2N(whereConditionAttributed: Record<string, any>): Promise<NodeToNodeDto[]> {
//         const nodeList: NodeToNode[] = await NodeToNode.findAll(whereConditionAttributed);
//         return nodeList.map(nodeToNode => nodeToNode.toJSON());
//     }
//
//     async batchImportNodesToNodes(n2nBatchData: Array<Record<string, any>>, opType: string): Promise<boolean> {
//         const transaction = await sequelize.transaction();
//         try {
//             let options: any = { validate: true, fields: ["originNodeId", "destinationNodeId", "distance", "duration"], transaction }
//             if (opType === "update") {
//                 options["updateOnDuplicate"] = ["distance", "duration"]
//                 options["conflictAttributes"] = ["originNodeId", "destinationNodeId"]
//             } else {
//                 options["ignoreDuplicates"] = true
//             }
//             await NodeToNode.bulkCreate(n2nBatchData, options);
//             await transaction.commit();
//             return true;
//         } catch (error: any) {
//             await transaction.rollback();
//             return false;
//         }
//     }
// }