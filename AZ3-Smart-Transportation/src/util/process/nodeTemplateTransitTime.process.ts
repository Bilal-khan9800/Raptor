// import {AgencyAccountDto, AgencyNodeDto} from "../interface.utility";
// import {AgencyAccountRepository} from "../../database_configuration/repository/agencyAccount.repository";
// import {Op} from "sequelize";
// import {NodeTemplateRepository} from "../../database_configuration/repository/nodeTemplate.repository";
// import {AgencyNodeRepository} from "../../database_configuration/repository/agencyNode.repository";
//
// export async function addMissingTransitTimeForAgencyNode() {
//     const NODE_TYPES: Array<string> = ["STOP(AGENCY)", "PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC", "BOARDING_AREA"]
//
//     const agencyAccounts: Array<AgencyAccountDto> = await new AgencyAccountRepository().findAgencyAccounts({
//         where: {
//             agencyAccountId: {
//                 [Op.ne]: "AZ"
//             }
//         },
//         attributes: ["agencyAccountId"]
//     });
//
//
//     await new NodeTemplateRepository().batchImportNodeTemplates(
//         [
//             ...(
//                 await Promise.all(
//                     agencyAccounts.map(async (agencyAccount: AgencyAccountDto) => {
//                         return Promise.all(
//                             NODE_TYPES.map(async (nodeType: string) => {
//                                 return {
//                                     agencyAccountId: agencyAccount.agencyAccountId,
//                                     agencyNodeType: nodeType,
//                                     riderTransitTime: 5,
//                                     driverTransitTime: 5,
//                                     priority: 1,
//                                     description: null,
//                                 };
//                             })
//                         );
//                     })
//                 )
//             ).flat(),
//             ...((await new AgencyAccountRepository().findAgencyAccountByPK("AZ")) ?
//                     [{
//                         agencyAccountId: "AZ",
//                         agencyNodeType: "STOP(AZ3)",
//                         riderTransitTime: 5,
//                         driverTransitTime: 5,
//                         priority: 1,
//                         description: null,
//                     }] : []
//             )
//         ],
//         {
//             ignoreDuplicates: true,
//             conflictAttributes:
//                 ["agencyAccountId", "agencyNodeType"],
//         }
//     )
//
//
//     // Now we will be fetching the agency nodes which don't have the nodeTemplateId and assign them the node
//     // template id from node templates
//
//     const agencyNodes: Array<AgencyNodeDto> = await new AgencyNodeRepository().findAgencyNodes({
//         where: {
//             nodeTemplateId: null
//         },
//         // attributes: ["agencyAccountId", "agencyNodeType", "id"]
//     });
//
//
//     const nodeTemplatesRecord: Record<string, number> =
//         (await new NodeTemplateRepository().findNodeTemplates({})).reduce((acc, nodeTemplate) => {
//             const key = `${nodeTemplate.agencyAccountId}-${nodeTemplate.agencyNodeType}`;
//             acc[key] = nodeTemplate.nodeTemplateId
//             return acc;
//         }, {} as Record<string, number>);
//
//     await new AgencyNodeRepository().batchUpsertAgencyNodes(agencyNodes.map((agencyNode: AgencyNodeDto) => {
//         return {
//             agencyAccountId: agencyNode.agencyAccountId,
//             agencyNodeId: agencyNode.agencyNodeId,
//             agencyNodeType: agencyNode.agencyNodeType,
//             id: agencyNode.id,
//             nodeTemplateId: nodeTemplatesRecord[`${agencyNode.agencyAccountId}-${agencyNode.agencyNodeType}`] ?? null
//         }
//
//     }), true, ["id"], ["nodeTemplateId"])
//
// }
//
// (async () => {
//     try {
//         await addMissingTransitTimeForAgencyNode();
//         process.exit(0);
//     } catch (error: any) {
//         console.log(error);
//         process.exit(1);
//     }
// })();