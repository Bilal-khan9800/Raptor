// import {NodeToNodeRepository} from "../../database_configuration/repository/n2n.repository";
// import {NodeRepository} from "../../database_configuration/repository/node.repository";
// import {NodeDto} from "../interface.utility";
// import {getDistanceDurationBetweenNodes} from "../helper.utility";
//
// async function nodesToNodesCalculateDistanceDuration() {
//
//     const operationType: string = process.argv[2];
//
//     const nodeRepository: NodeRepository = new NodeRepository();
//     const n2nRepository: NodeToNodeRepository = new NodeToNodeRepository();
//
//     // const nodeId: number = parseInt(process.argv[2] as string, 10);
//     // const nodeToCalculate: NodeDto | null = await nodeRepository.findNodeByPK(nodeId, ["nodeId", "long", "lat"]);
//
//     const nodeListCalculatedN2N: Array<NodeDto> = await nodeRepository.findNodes({
//         attributes: ["nodeId", "long", "lat"],
//         where: {
//             n2nCalculated: false
//         }
//     });
//     const allNodeList: Array<NodeDto> = await nodeRepository.findNodes({
//         attributes: ["nodeId", "long", "lat"],
//     });
//
//
//     // let i: number = 0;
//     // let nodeDistDurPair: Array<Record<string, any>>;
//     // for (let [index, nodeToCalculate] of nodeListCalculatedN2N.entries()) {
//     //     try {
//
//     //         nodeDistDurPair = await calculateDistanceDurationPair(nodeToCalculate!, allNodeList);
//     //         let check: boolean = await n2nRepository.batchImportNodesToNodes(nodeDistDurPair, operationType);
//
//     //         if (check) {
//     //             await nodeRepository.updateNode({ n2nCalculated: true }, { nodeId: nodeToCalculate.nodeId })
//     //         }
//
//     //     } catch (error: any) { }
//     // }
//
//     // await Promise.all(nodeListCalculatedN2N.map(async (nodeToCalculate: NodeDto, index: number) => {
//     //     try {
//     //         await new Promise(resolve => setTimeout(resolve, 2500 * index));
//     //         let nodeDistDurPair: Array<Record<string, any>> | null = await calculateDistanceDurationPair(nodeToCalculate!, allNodeList);
//     //         let check: boolean = await n2nRepository.batchImportNodesToNodes(nodeDistDurPair, operationType);
//     //         nodeDistDurPair = null
//
//     //         if (check) {
//     //             await nodeRepository.updateNode({ n2nCalculated: true }, { nodeId: nodeToCalculate.nodeId })
//     //         }
//     //     } catch (error: any) { }
//     // }));
//
//     // *****Ultimately had to move it to a synchronous approach.
//     // Will take time to import but very less chance of deadlock*****
//
//     // const batchSize: number = 10;
//     // let batch: Array<NodeDto>;
//     // for (let i = 0; i < nodesListCalculateN2N.length; i += batchSize) {
//     for (let i = 0; i < nodeListCalculatedN2N.length; ++i) {
//         // batch = nodesListCalculateN2N.slice(i, i + batchSize);
//
//         // await Promise.all(batch.map(async (nodeToCalculate: NodeDto, index: number) => {
//         try {
//             // let nodeDistDurPair: Array<Record<string, any>> | null = await calculateDistanceDurationPair(nodeToCalculate!, allNodeList);
//             let nodeDistDurPair: Array<Record<string, any>> | null = await calculateDistanceDurationPair(nodeListCalculatedN2N[i], allNodeList);
//             if (!nodeDistDurPair.some((element) => {
//                 return element.duration === null || element.distance === null
//             })) {
//                 let check: boolean = await n2nRepository.batchImportNodesToNodes(nodeDistDurPair, operationType);
//                 nodeDistDurPair = null;
//                 if (check) {
//                     await nodeRepository.updateNode({n2nCalculated: true}, {nodeId: nodeListCalculatedN2N[i].nodeId});
//                 }
//             }
//             nodeDistDurPair = null;
//         } catch (error: any) {
//         }
//         // }));
//     }
// }
//
// async function calculateDistanceDurationPair(node: NodeDto, nodesToCalculate: Array<NodeDto>): Promise<Array<Record<string, any>>> {
//     let nodePairDistanceDuration: Array<Record<string, any>> = [];
//
//     await Promise.all(nodesToCalculate.map(async (nodeToCalculate: NodeDto) => {
//
//         let pointAB: Record<string, any> = await getDistanceDurationBetweenNodes({
//             longitude: node.long,
//             latitude: node.lat
//         }, {longitude: nodeToCalculate.long, latitude: nodeToCalculate.lat});
//         nodePairDistanceDuration.push({
//             originNodeId: node.nodeId,
//             destinationNodeId: nodeToCalculate.nodeId,
//             distance: pointAB.distance / 1609.34,
//             duration: pointAB.duration / 60
//         })
//
//         if (node.nodeId !== nodeToCalculate.nodeId) {
//             let pointBA: Record<string, any> = await getDistanceDurationBetweenNodes({
//                 longitude: nodeToCalculate.long,
//                 latitude: nodeToCalculate.lat
//             }, {longitude: node.long, latitude: node.lat});
//             nodePairDistanceDuration.push({
//                 originNodeId: nodeToCalculate.nodeId,
//                 destinationNodeId: node.nodeId,
//                 distance: pointBA.distance / 1609.34,
//                 duration: pointBA.duration / 60
//             })
//         }
//     }));
//
//     return nodePairDistanceDuration;
// }
//
// nodesToNodesCalculateDistanceDuration().then(_r => {})