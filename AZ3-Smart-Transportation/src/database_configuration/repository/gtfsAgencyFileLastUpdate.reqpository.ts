// import {GTFSFileLastUpdate} from "../db.config";
// import {GTFSFileLastUpdateDto} from "../../util/interface.utility";
//
// export class GTFSAgencyFileLastUpdateRepository {
//     constructor() {
//     }
//
//     async createAgencyFileUpdateDate(agencyId: string, createdDateTime: Date, fileName: string): Promise<void> {
//         await GTFSFileLastUpdate.create({
//             agencyAccountId: agencyId,
//             lastUpdatedDate: createdDateTime,
//             fileName: fileName
//         });
//     }
//
//     async findAgencyFileUpdateDate(whereCondition: Record<string, any>): Promise<GTFSFileLastUpdateDto[]> {
//         const fileLastUpdateInfo: GTFSFileLastUpdate[] = await GTFSFileLastUpdate.findAll(whereCondition);
//         return fileLastUpdateInfo.map(lastUpdatedFileInfo => lastUpdatedFileInfo.toJSON());
//     }
//
//     // async findAgencyNodeByPK(agencyNodeId: number, attributes: Array<string> = []): Promise<AgencyNodeDto | null> {
//     //     if (attributes.length > 0) {
//     //         const agencyNode: AgencyNode | null = await AgencyNode.findByPk(agencyNodeId, {attributes: attributes});
//     //         return agencyNode?.toJSON() as AgencyNodeDto ?? null;
//     //     }
//     //     const agencyNode: AgencyNode | null = await AgencyNode.findByPk(agencyNodeId);
//     //     return agencyNode?.toJSON() as AgencyNodeDto ?? null;
//     // }
//     //
//     // async updateAgencyNode(agencyNodeToUpdate: Record<string, any>, whereCondition: Record<string, any>, options?: Record<string, any>): Promise<void> {
//     //     await AgencyNode.update(agencyNodeToUpdate, {where: whereCondition, ...options});
//     // }
//     //
//     //
//     // async countAgencyNodes(whereCondition: Record<string, any>): Promise<number> {
//     //     const agencyNodesCount: number = await AgencyNode.count(whereCondition);
//     //     return agencyNodesCount;
//     // }
//     //
//     // async deleteAgencyNode(destroyCondition: Record<string, any>): Promise<number> {
//     //     return await AgencyNode.destroy(destroyCondition);
//     // }
//     //
//     // async findDistinctGroupByDtod(distinctGroupByConditionDtod: Record<string, any>): Promise<Array<AgencyNodeDto>> {
//     //     const distinctList: Array<AgencyNode> = await AgencyNode.findAll(distinctGroupByConditionDtod);
//     //     const plainAgencyNodeDistinctList: AgencyNodeDto[] = distinctList.map(distinctAgencyNode => distinctAgencyNode.toJSON());
//     //     return plainAgencyNodeDistinctList;
//     // }
//     //
//     // async batchImportAgencyNodes(agencyNodes: Array<Record<string, any>>): Promise<Array<Record<string, any>>> {
//     //     const transaction = await sequelize.transaction();
//     //
//     //     try {
//     //         // Perform bulk insertion and return inserted rows
//     //         const insertedNodes = await AgencyNode.bulkCreate(agencyNodes, {
//     //             transaction,
//     //             returning: true, // Ensure Sequelize returns inserted rows
//     //         });
//     //
//     //         await transaction.commit();
//     //         return insertedNodes; // Return the inserted rows
//     //     } catch (error) {
//     //         // console.error("Error importing agency nodes:", error);
//     //         await transaction.rollback();
//     //         throw error;
//     //     }
//     // }
// }