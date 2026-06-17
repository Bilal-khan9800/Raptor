// import {promises as fsPromises} from "fs";
// import {createObjectCsvStringifier} from "csv-writer";
// import {ObjectCsvStringifier} from "csv-writer/src/lib/csv-stringifiers/object";
// import {NodeRepository} from "../../database_configuration/repository/node.repository";
// import {getGeographicCoordinatesByAddress} from "../helper.utility";
// import {fork} from "child_process";
// import {NodeTypeDto} from "../interface.utility";
// import {NodeTypeRepository} from "../../database_configuration/repository/nodeType.repository";
// import path from "path";
//
// async function batchImportNode() {
//     try {
//
//         let opType: string = process.argv[4];
//
//
//         process.send!('status:preparing bulk data from file');
//         let nodeBatchData: Array<Record<string, any>> | null = JSON.parse(await fsPromises.readFile(path.resolve(__dirname, "../", "tempFiles", "nodeTemp.json"), {encoding: "utf8"}));
//         if (nodeBatchData!.length > 0) {
//
//             process.send!('status:Calculating coordinates from addresses');
//             nodeBatchData = await calculateCoordinatesFromAddressForBatchProcess(nodeBatchData!);
//
//             process.send!('status:Inserting bulk data in nodes table');
//             await new NodeRepository().batchImportNodes(nodeBatchData);
//             process.send!('status:Bulk data insertion complete nodes table');
//
//             nodeBatchData = null;
//         }
//
//
//         process.send!('status:Calculating n2n distance/duration');
//
//         const utilProcessFile = process.env.IS_PROD === 'true' ? "n2nAllCalculation.process.js" : "n2nAllCalculation.process.ts";
//         fork(path.join(__dirname, utilProcessFile), [opType]);
//         // fork("./util/process/n2nAllCalculation.process.ts", [opType]);
//
//         process.send!("status:N2n insertion completed");
//
//
//     } catch (error: any) {
//         process.send!('status:Error');
//     } finally {
//         process.send!('status:Cleaning up');
//
//         await fsPromises.writeFile(path.resolve(__dirname, "../", "tempFiles", "nodeTemp.json"), '[]', {encoding: 'utf8'});
//     }
// }
//
// async function calculateCoordinatesFromAddressForBatchProcess(nodeBatchMetaData: Array<Record<string, any>>): Promise<Array<Record<string, any>>> {
//     const failedNodes: Array<Record<string, any>> = [];
//     const nodesWithCoordinates: Array<Record<string, any>> = [];
//     const nodeTypesList: Map<number, NodeTypeDto> = new Map<number, NodeTypeDto>();
//     let selectedNodeType: NodeTypeDto | null;
//     try {
//         await Promise.all(nodeBatchMetaData.map(async (node, index: number) => {
//             await new Promise(resolve => setTimeout(resolve, 1000 * index));
//             let generatedLatLong: Record<string, any> = await getGeographicCoordinatesByAddress(node.address.trim().concat(", ").concat(node.city.trim()).concat(", ").concat(node.stateProvince.trim()),true);
//             if (!generatedLatLong.longitude || !generatedLatLong.latitude || !node.address.trim() || !node.city.trim() || !node.stateProvince.trim()) {
//                 failedNodes.push(node);
//             } else {
//                 if (nodeTypesList.has(node.nodeTypeId)) {
//                     selectedNodeType = nodeTypesList.get(node.nodeTypeId)!;
//
//                     node.driverTransitTime = selectedNodeType?.defDriverTransitTime ?? 0;
//                     node.riderTransitTime = selectedNodeType?.defRiderTransitTime ?? 0;
//                     node.description = selectedNodeType?.description ?? "";
//                     node.lat = generatedLatLong.latitude;
//                     node.long = generatedLatLong.longitude;
//                     nodesWithCoordinates.push(node);
//                 } else {
//                     selectedNodeType = await new NodeTypeRepository().findNodeTypeByPK(node.nodeTypeId);
//
//                     if (selectedNodeType === null) {
//                         failedNodes.push(node);
//                     } else {
//                         node.driverTransitTime = selectedNodeType?.defDriverTransitTime ?? 0;
//                         node.riderTransitTime = selectedNodeType?.defRiderTransitTime ?? 0;
//                         node.description = selectedNodeType?.description ?? "";
//                         node.lat = generatedLatLong.latitude;
//                         node.long = generatedLatLong.longitude;
//                         nodesWithCoordinates.push(node);
//                         nodeTypesList.set(node.nodeTypeId, selectedNodeType);
//                     }
//                 }
//             }
//         }));
//         try {
//             if (failedNodes.length) {
//                 const csvStringifier: ObjectCsvStringifier = createObjectCsvStringifier({
//                     header: [
//                         {id: "location", title: "Location"},
//                         {id: "nodeTypeId", title: "Node Type Id"},
//                         {id: "address", title: "Address"},
//                         {id: "city", title: "City"},
//                         {id: "stateProvince", title: "State/Province"},
//                         {id: "zipPostalCode", title: "Zip/Postal Code"}
//                         // { id: "riderTransitTime", title: "Rider Transit Time" },
//                         // { id: "driverTransitTime", title: "Driver Transit Time" }
//                     ]
//                 });
//                 const csvContent: string = csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(failedNodes);
//                 // path.resolve(__dirname, "../", "logs", `${new Date().toLocaleString().replace(/[/.,\s:]/g, '_')}_node.csv`)
//                 await fsPromises.writeFile(path.resolve(__dirname, "../", "logs", `${new Date().toLocaleString().replace(/[/.,\s:]/g, '_')}_node.csv`), csvContent, {encoding: 'utf8'});
//             }
//         } catch (error: any) {
//         }
//     } catch (error: any) {
//     }
//     return nodesWithCoordinates;
// }
//
// batchImportNode();