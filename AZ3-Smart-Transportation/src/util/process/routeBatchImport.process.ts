// import moment, {Moment} from "moment";
// import {promises as fsPromises} from "fs";
// import {createObjectCsvStringifier} from "csv-writer";
// import {ObjectCsvStringifier} from "csv-writer/src/lib/csv-stringifiers/object";
// import {
//     extractOrigDestNodeId,
//     findAgencyNodesOfInterestInArea,
//     findParallelLinePoints,
//     formatNodeData,
//     getDistanceDurationBetweenNodes,
//     getDistances,
//     getNodeObjectByNodeId,
//     getRouteDetailsByOSRM,
//     importRoutes,
//     sortRouteNodeListByNodeStop
// } from "../helper.utility";
// import {NodeDto, RouteResourceDto, RouteTemplateDto} from "../interface.utility";
// import {NodeRepository} from "../../database_configuration/repository/node.repository";
// import {TripTemplateRepository} from "../../database_configuration/repository/tripTemplate.repository";
// import {Op} from "sequelize";
// import {TripResourceRepository} from "../../database_configuration/repository/tripResource.repository";
// import path from "path";
//
// async function importGeneratedRouteNodes(): Promise<void> {
//     try {
//         let timeZone: string = process.argv[2];
//         let accountId: number | null = process.argv[3] ? parseInt(process.argv[3], 10) : null;
//
//         process.send!("status:Preparing meta data from bulk file");
//         let initialRouteBatchData: Array<Record<string, any>> | null = JSON.parse(await fsPromises.readFile(path.resolve(__dirname, "../", "tempFiles", "routeTemp.json"), {encoding: "utf8"}));
//
//         let routeMetaBatchGroups: Record<string, any> | null = await prepareRouteBatchMetaData(initialRouteBatchData!, timeZone, accountId);
//         initialRouteBatchData = null;
//
//         process.send!("status:Asserting driver route data");
//         let assertedRouteMetaBatchGroups: Record<string, any> | null = await assertRouteMetaBatchGroupData(routeMetaBatchGroups!, accountId === null);
//         routeMetaBatchGroups = null;
//
//         process.send!("status:Generating route nodes based on route origin, destination from node pairs");
//         let generatedRoutesWithRouteNodes: Array<Record<string, any>> = [];
//
//         const batchSize: number = 50;
//         for (let i = 0; i < Math.ceil(Object.values(assertedRouteMetaBatchGroups!).length / batchSize); ++i) {
//             generatedRoutesWithRouteNodes = generatedRoutesWithRouteNodes.concat(await generateRoutesWithNodeFromRouteMetaBatchGroupedData(Object.values(assertedRouteMetaBatchGroups!).slice(i * batchSize, (i + 1) * batchSize)));
//         }
//
//         process.send!("status:Asserting data generated");
//         generatedRoutesWithRouteNodes = generatedRoutesWithRouteNodes.map((routeGroupNode) => {
//             if (routeGroupNode!.fixedRoute && routeGroupNode!.routeNodes.initial.length == routeGroupNode!.routeNodes.final.length - 1) {
//                 return routeGroupNode;
//             } else if (!routeGroupNode!.fixedRoute && routeGroupNode!.routeNodes.initial.length + 1 <= routeGroupNode!.routeNodes.final.length) {
//                 return routeGroupNode
//             }
//             return {};
//         }).filter((obj) => Object.keys(obj).length > 0);
//
//         process.send!("status:Inserting batch data in database");
//         await importRoutes(generatedRoutesWithRouteNodes);
//
//         process.send!("status:Batch data insertion completed");
//
//     } catch (error: any) {
//         process.send!("status:Error");
//     } finally {
//         process.send!('status:Cleaning up');
//         await fsPromises.writeFile(path.resolve(__dirname, "../", "tempFiles", "routeTemp.json"), "", {encoding: "utf8"});
//
//     }
// }
//
// async function assertRouteMetaBatchGroupData(routeMetaBatchGroups: Record<string, any>, isAccountIdNull: boolean): Promise<Record<string, any>> {
//     const keysToDelete: Array<string> = [];
//     const failedRoutes: Array<Record<string, any>> = [];
//
//     const nodeRepository: NodeRepository = new NodeRepository();
//
//     for (let routeName in routeMetaBatchGroups) {
//         const distinctNodes: Set<number> = new Set<number>();
//         await Promise.all(routeMetaBatchGroups[routeName].routeNodes.initial.map(async (routeNode: Record<string, any>) => {
//             let tempResourceId: number | null = routeMetaBatchGroups[routeName].routeNodes.initial[0].outbResourceId;
//             routeNode.originNodeId ? distinctNodes.add(routeNode.originNodeId) : undefined;
//             routeNode.destinationNodeId ? distinctNodes.add(routeNode.destinationNodeId) : undefined;
//             if (isAccountIdNull && (routeNode.outbResourceId === null || routeNode.outbResourceRole === null
//                 // || routeNode.outbResourceRole === "PatronAdmin"
//                 || routeNode.outbResourceId !== tempResourceId)) {
//                 if (!keysToDelete.includes(routeName)) {
//                     keysToDelete.push(routeName);
//                     // failedRoutes.push({ failedRouteName: routeName, error: "Invalid resource ids provided (or resource id belongs to patron admin)" });
//                     failedRoutes.push({failedRouteName: routeName, error: "Invalid resource ids provided"});
//                 }
//             }
//         }));
//
//         let distinctOriginDestinationRouteNodesId: Record<string, any> = extractOrigDestNodeId(routeMetaBatchGroups[routeName].routeNodes.initial);
//
//         if (routeMetaBatchGroups[routeName].routeTemplateId) {
//
//             if (distinctOriginDestinationRouteNodesId.originNodeId && distinctOriginDestinationRouteNodesId.destinationNodeId) {
//
//                 if ((await nodeRepository.findNodes({where: {nodeId: [...distinctNodes]}})).length === distinctNodes.size && distinctNodes.size == routeMetaBatchGroups[routeName].routeNodes.initial.length + 1) {
//
//                     // routeMetaBatchGroups[routeName].originNodeId = distinctOriginDestinationRouteNodesId.originNodeId;
//                     // routeMetaBatchGroups[routeName].destinationNodeId = distinctOriginDestinationRouteNodesId.destinationNodeId;
//
//                 } else {
//                     if (!keysToDelete.includes(routeName)) {
//                         failedRoutes.push({failedRouteName: routeName, error: "Invalid Node(s)"});
//                         keysToDelete.push(routeName);
//                     }
//                 }
//             } else {
//                 if (!keysToDelete.includes(routeName)) {
//                     failedRoutes.push({failedRouteName: routeName, error: "Invalid Origin Destination Node"});
//                     keysToDelete.push(routeName);
//                 }
//             }
//         } else {
//             if (!keysToDelete.includes(routeName)) {
//                 failedRoutes.push({failedRouteName: routeName, error: "Invalid route template"});
//                 keysToDelete.push(routeName);
//             }
//         }
//     }
//
//     await Promise.all(keysToDelete.map(async (key: string) => {
//         delete routeMetaBatchGroups[key];
//     }));
//
//     try {
//         if (failedRoutes.length) {
//             const csvStringifier: ObjectCsvStringifier = createObjectCsvStringifier({
//                 header: [
//                     {id: "failedRouteName", title: "Failed Route Name"},
//                     {id: "error", title: "Reason"}
//                 ]
//             });
//             const csvContent: string = csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(failedRoutes);
//
//             await fsPromises.writeFile(path.resolve(__dirname, "../", "logs", `${new Date().toLocaleString().replace(/[/.,\s:]/g, '_')}_batch_driver_routes.csv`), csvContent, {encoding: 'utf8'});
//         }
//     } catch (error: any) {
//     }
//
//     return routeMetaBatchGroups
// }
//
// async function generateRoutesWithNodeFromRouteMetaBatchGroupedData(routeBatchGroups: Array<Record<string, any>>): Promise<Array<Record<string, any>>> {
//
//     // fixed route
//     routeBatchGroups = (await Promise.all(routeBatchGroups.map(async (routeMeta) => {
//
//         if (routeMeta!.fixedRoute) {
//
//             let distinctOriginDestinationRouteNodesId: Record<string, any> = extractOrigDestNodeId(routeMeta!.routeNodes.initial);
//
//             if (distinctOriginDestinationRouteNodesId.originNodeId && distinctOriginDestinationRouteNodesId.destinationNodeId) {
//
//                 routeMeta!.routeNodes.initial = sortRouteNodeListByNodeStop(routeMeta!.routeNodes.initial,
//                     distinctOriginDestinationRouteNodesId.originNodeId);
//
//                 routeMeta!.originNodeId = distinctOriginDestinationRouteNodesId.originNodeId;
//                 routeMeta!.destinationNodeId = distinctOriginDestinationRouteNodesId.destinationNodeId;
//
//                 let temprouteNode: Record<string, any> =
//                     // {
//                     //     routeId: null, outbResourceId: routeMeta!.driverId, nodeId: distinctOriginDestinationRouteNodesId.originNodeId, arrivalTime: null,
//                     //     departureTime: routeMeta!.departureTime, maxWait: routeMeta!.maxWait, rank: 0, capacity: routeMeta!.capacity,
//                     //     capacityUsed: 0, cumDistance: 0, cumTime: 0, status: "ORIGIN"
//                     // };
//
//                     {
//                         routeId: null,
//                         outbResourceId: routeMeta.routeNodes.initial[0].outbResourceId,
//                         nodeId: distinctOriginDestinationRouteNodesId.originNodeId,
//                         arrivalTime: null,
//                         departureTime: routeMeta!.departureTime.clone().toISOString(),
//                         rank: 0,
//                         capacity: routeMeta.routeNodes.initial[0].capacity,
//                         maxWait: routeMeta.routeNodes.initial[0].maxWait,
//                         capacityUsed: 0,
//                         cumDistance: 0,
//                         cumTime: 0,
//                         status: "ORIGIN",
//                     };
//
//                 routeMeta!.routeNodes.final.push(temprouteNode);
//
//                 let cumulativeTime: number = 0;
//                 let cumulativeDistance: number = 0;
//
//                 let departureTime: Moment = routeMeta!.departureTime.clone()
//
//                 for (let [index, rNode] of routeMeta!.routeNodes.initial.entries()) {
//
//                     let routeOriginNode: NodeDto | null = await getNodeObjectByNodeId(rNode.originNodeId);
//                     let routeDestinationNode: NodeDto | null = await getNodeObjectByNodeId(rNode.destinationNodeId)
//
//                     if (routeOriginNode !== null && routeDestinationNode !== null) {
//
//                         let calculatedDistanceDurationBetweenNodes: Record<string, any> = await getDistanceDurationBetweenNodes(
//                             {longitude: routeOriginNode?.long, latitude: routeOriginNode?.lat},
//                             {longitude: routeDestinationNode?.long, latitude: routeDestinationNode?.lat}
//                         );
//
//                         if (Object.values(calculatedDistanceDurationBetweenNodes).every(value => value !== null)) {
//
//                             let arrivalTime: Moment = departureTime.clone().add(calculatedDistanceDurationBetweenNodes.duration, "seconds");
//                             departureTime = arrivalTime.clone().add(routeDestinationNode.driverTransitTime ?? 0, "minutes");
//
//                             cumulativeTime += (calculatedDistanceDurationBetweenNodes.duration / 60) + (routeDestinationNode.driverTransitTime ?? 0.0);
//                             cumulativeDistance += calculatedDistanceDurationBetweenNodes.distance;
//
//                             if (index == routeMeta!.routeNodes.initial.length - 1) {
//
//                                 temprouteNode =
//                                     // {
//                                     //     drouteId: null, outbDriverId: routeMeta!.driverId, nodeId: rNode.destinationNode,
//                                     //     arrivalTime: arrivalTime.format("YYYY-MM-DD HH:mm:ss[Z]"), departureTime: null, maxWait: routeMeta!.maxWait,
//                                     //     rank: index + 1, capacity: routeMeta!.capacity, capacityUsed: 0,
//                                     //     cumDistance: (cumulativeDistance / 1609.344).toFixed(2), cumTime: cumulativeTime.toFixed(2), status: "DESTINATION"
//                                     // };
//                                     {
//                                         routeId: null,
//                                         outbResourceId: rNode.outbResourceId,
//                                         nodeId: rNode.destinationNodeId,
//                                         arrivalTime: arrivalTime.clone().toISOString(),
//                                         departureTime: null,
//                                         rank: index + 1,
//                                         capacity: rNode.capacity,
//                                         maxWait: rNode.maxWait,
//                                         capacityUsed: 0,
//                                         cumDistance: (cumulativeDistance / 1609.34).toFixed(2),
//                                         cumTime: cumulativeTime.toFixed(2),
//                                         status: "DESTINATION",
//                                     };
//
//                             } else {
//
//                                 temprouteNode =
//                                     // {
//                                     //     drouteId: null, outbDriverId: routeMeta!.driverId, nodeId: rNode.destinationNode,
//                                     //     arrivalTime: arrivalTime.format("YYYY-MM-DD HH:mm:ss[Z]"),
//                                     //     departureTime: departureTime.format("YYYY-MM-DD HH:mm:ss[Z]"), maxWait: routeMeta!.maxWait, rank: index + 1,
//                                     //     capacity: routeMeta!.capacity, capacityUsed: 0,
//                                     //     cumDistance: (cumulativeDistance / 1609.344).toFixed(2),
//                                     //     cumTime: cumulativeTime.toFixed(2), status: "SCHEDULED"
//                                     // };
//                                     {
//                                         routeId: null,
//                                         outbResourceId: rNode.outbResourceId,
//                                         nodeId: rNode.destinationNodeId,
//                                         arrivalTime: arrivalTime.clone().toISOString(),
//                                         departureTime: departureTime.clone().toISOString(),
//                                         rank: index + 1,
//                                         capacity: rNode.capacity,
//                                         maxWait: rNode.maxWait,
//                                         capacityUsed: 0,
//                                         cumDistance: (cumulativeDistance / 1609.34).toFixed(2),
//                                         cumTime: cumulativeTime.toFixed(2),
//                                         status: "SCHEDULED",
//                                     };
//                             }
//
//                             routeMeta!.routeNodes.final.push(temprouteNode);
//                         }
//                     }
//                 }
//             }
//         }
//         return routeMeta;
//     }))).filter(Boolean);
//
//     // non fixed route
//     routeBatchGroups = (await Promise.all(routeBatchGroups.map(async (routeMeta, index: number) => {
//
//         await new Promise(resolve => setTimeout(resolve, 500 * index));
//
//         if (!routeMeta!.fixedRoute) {
//
//             let distinctOriginDestinationRouteNodesId: Record<string, any> = extractOrigDestNodeId(routeMeta!.routeNodes.initial);
//             if (distinctOriginDestinationRouteNodesId.originNodeId && distinctOriginDestinationRouteNodesId.destinationNodeId) {
//
//                 routeMeta!.routeNodes.initial = sortRouteNodeListByNodeStop(routeMeta!.routeNodes.initial,
//                     distinctOriginDestinationRouteNodesId.originNodeId);
//
//                 routeMeta!.originNodeId = distinctOriginDestinationRouteNodesId.originNodeId;
//                 routeMeta!.destinationNodeId = distinctOriginDestinationRouteNodesId.destinationNodeId;
//
//                 let rank = 0;
//
//                 let temprouteNode: Record<string, any> =
//                     // {
//                     //     drouteId: null, outbDriverId: routeMeta!.driverId, nodeId: distinctOriginDestinationRouteNodesId.originNodeId, arrivalTime: null,
//                     //     departureTime: routeMeta!.departureTime, maxWait: routeMeta!.maxWait, rank: rank, capacity: routeMeta!.capacity,
//                     //     capacityUsed: 0, cumDistance: 0, cumTime: 0, status: "ORIGIN"
//                     // };
//
//                     {
//                         routeId: null,
//                         outbResourceId: routeMeta.routeNodes.initial[0].outbResourceId,
//                         nodeId: distinctOriginDestinationRouteNodesId.originNodeId,
//                         arrivalTime: null,
//                         departureTime: routeMeta!.departureTime.clone().toISOString(),
//                         rank: rank,
//                         // capacity: routeMeta!.capacity,
//                         // maxWait: routeMeta!.maxWait,
//                         capacity: routeMeta.routeNodes.initial[0].capacity,
//                         maxWait: routeMeta.routeNodes.initial[0].maxWait,
//                         capacityUsed: 0,
//                         cumDistance: 0,
//                         cumTime: 0,
//                         status: "ORIGIN",
//                     };
//
//                 routeMeta!.routeNodes.final.push(temprouteNode);
//
//                 let routeOriginNode: NodeDto | null = await getNodeObjectByNodeId(routeMeta!.routeNodes.initial[0].originNodeId);
//                 let routeDestinationNode: NodeDto | null = await getNodeObjectByNodeId(routeMeta!.routeNodes.initial[0].destinationNodeId);
//
//                 if (routeOriginNode !== null && routeDestinationNode !== null) {
//
//                     let calculatedDistanceDurationBetweenNodes: Record<string, any> = await getDistanceDurationBetweenNodes(
//                         {longitude: routeOriginNode?.long, latitude: routeOriginNode?.lat},
//                         {longitude: routeDestinationNode?.long, latitude: routeDestinationNode?.lat}
//                     );
//                     if (Object.values(calculatedDistanceDurationBetweenNodes).every(value => value !== null)) {
//
//                         let arrivalTime: Moment = routeMeta!.departureTime.clone().add(calculatedDistanceDurationBetweenNodes.duration, "seconds");
//
//                         rank = rank + 1;
//                         temprouteNode =
//                             // {
//                             //     drouteId: null, outbDriverId: routeMeta!.driverId, nodeId: routeMeta!.routeNodes.initial[0].destinationNode,
//                             //     arrivalTime: arrivalTime.format("YYYY-MM-DD HH:mm:ss[Z]"), departureTime: null, maxWait: routeMeta!.maxWait, rank: rank,
//                             //     capacity: routeMeta!.capacity, capacityUsed: 0,
//                             //     cumDistance: parseFloat((calculatedDistanceDurationBetweenNodes.distance / 1609.34).toFixed(2)),
//                             //     cumTime: (calculatedDistanceDurationBetweenNodes.duration / 60).toFixed(2), status: "DESTINATION"
//                             // };
//                             {
//                                 routeId: null,
//                                 outbResourceId: routeMeta.routeNodes.initial[0].outbResourceId,
//                                 nodeId: routeMeta!.routeNodes.initial[0].destinationNodeId,
//                                 arrivalTime: arrivalTime.clone().toISOString(),
//                                 departureTime: null,
//                                 rank: rank,
//                                 // capacity: routeMeta!.capacity,
//                                 // maxWait: routeMeta!.maxWait,
//                                 capacity: routeMeta.routeNodes.initial[0].capacity,
//                                 maxWait: routeMeta.routeNodes.initial[0].maxWait,
//                                 capacityUsed: 0,
//                                 cumDistance: parseFloat((calculatedDistanceDurationBetweenNodes.distance / 1609.34).toFixed(2)),
//                                 cumTime: (calculatedDistanceDurationBetweenNodes.duration / 60).toFixed(2),
//                                 status: "DESTINATION",
//                             };
//
//
//                         routeMeta!.routeNodes.final.push(temprouteNode);
//
//                         let intermediateNodes: Array<Record<string, any> | undefined> = await findNodesOfInterestInAreaWithinRange(routeOriginNode,
//                             routeDestinationNode);
//
//                         for (let interNode of intermediateNodes) {
//                             if (interNode!.nodeId != routeMeta!.originNodeId && interNode!.nodeId != routeMeta!.destinationNodeId) {
//
//                                 let calculatedDistanceDurationBetweenNodes: Record<string, any> = await getDistanceDurationBetweenNodes(
//                                     {longitude: routeOriginNode?.long, latitude: routeOriginNode?.lat},
//                                     {longitude: interNode!.long, latitude: interNode!.lat}
//                                 );
//                                 let arrivalTime: Moment = routeMeta!.departureTime.clone().add(calculatedDistanceDurationBetweenNodes.duration, "seconds");
//
//                                 let temprouteNode =
//                                     // {
//                                     //     drouteId: null, outbDriverId: routeMeta!.driverId, nodeId: interNode!.nodeId,
//                                     //     arrivalTime: arrivalTime.format("YYYY-MM-DD HH:mm:ss[Z]"), departureTime: null, maxWait: routeMeta!.maxWait, rank: null,
//                                     //     capacity: routeMeta!.capacity, capacityUsed: 0,
//                                     //     cumDistance: parseFloat((calculatedDistanceDurationBetweenNodes.distance / 1609.34).toFixed(2)),
//                                     //     cumTime: (calculatedDistanceDurationBetweenNodes.duration / 60).toFixed(2), status: "POTENTIAL"
//                                     // };
//                                     {
//                                         routeId: null,
//                                         outbResourceId: routeMeta.routeNodes.initial[0].outbResourceId,
//                                         nodeId: interNode!.nodeId,
//                                         arrivalTime: arrivalTime.clone().toISOString(),
//                                         departureTime: null,
//                                         rank: null,
//                                         // capacity: routeMeta!.capacity,
//                                         // maxWait: routeMeta!.maxWait,
//                                         capacity: routeMeta.routeNodes.initial[0].capacity,
//                                         maxWait: routeMeta.routeNodes.initial[0].maxWait,
//                                         capacityUsed: 0,
//                                         cumDistance: parseFloat((calculatedDistanceDurationBetweenNodes.distance / 1609.34).toFixed(2)),
//                                         cumTime: (calculatedDistanceDurationBetweenNodes.duration / 60).toFixed(2),
//                                         status: "POTENTIAL",
//                                     };
//
//                                 routeMeta!.routeNodes.final.push(temprouteNode);
//                             }
//                         }
//                         await routeMeta.routeNodes.final.sort((a: Record<string, any>, b: Record<string, any>) => {
//                             // Compare based on cumDistance
//                             const distanceComparison: number = a.cumDistance - b.cumDistance;
//
//                             // If there's a tie in distance, compare based on duration
//                             if (distanceComparison === 0) {
//                                 return a.cumTime - b.cumTime;
//                             }
//                             return distanceComparison; // Return the result of the primary comparison
//                         });
//
//                         await Promise.all(routeMeta.routeNodes.final.map(async (tmpRNode: Record<string, any>) => {
//                             if (tmpRNode.status === "POTENTIAL") {
//                                 tmpRNode.rank = rank;
//                                 rank = rank + 1;
//                             }
//                         }));
//                         await Promise.all(routeMeta.routeNodes.final.map(async (tmpRNode: Record<string, any>) => {
//                             if (tmpRNode.status === "DESTINATION") {
//                                 tmpRNode.rank = rank;
//                             }
//                         }));
//                     }
//                 }
//             }
//         }
//         return routeMeta;
//     }))).filter(Boolean);
//
//     return routeBatchGroups;
// }
//
// async function prepareRouteBatchMetaData(initialFileData: Array<Record<string, any>>, timeZone: string, accountId: number | null): Promise<Record<string, any>> {
//
//     // get all route templates from db at once
//     const routeTemplates: Map<number, any> = new Map<number, any>();
//     const routeResources: Map<number, any> = new Map<number, any>();
//
//     await Promise.all((await new TripTemplateRepository().findRouteTemplates({
//         where: {
//             routeTemplateId: {
//                 [Op.in]: [...new Set((await Promise.all(initialFileData.map(async (routeBatchMeta: Record<string, any>) => {
//                     return routeBatchMeta.routeTemplateId
//                 }))).filter((value) => {
//                     return value
//                 }))]
//             }
//         }
//     })).map(async (routeTemplate: RouteTemplateDto) => {
//         routeTemplates.set(routeTemplate.routeTemplateId, {
//             defMaxWait: routeTemplate.defMaxWait,
//             defCapacity: routeTemplate.defCapacity,
//             fixedRoute: routeTemplate.fixedRoute
//         })
//     }));
//
//     // get all resources from database at once
//     await Promise.all((await new TripResourceRepository().findRouteResources({
//         where: {
//             routeResourceId: {
//                 [Op.in]: [...new Set((await Promise.all(initialFileData.map(async (routeBatchMeta: Record<string, any>) => {
//                     return routeBatchMeta.outbResourceId;
//                 }))).filter((value) => {
//                     return value
//                 }))]
//             }
//         },
//         include: [
//             {
//                 association: "resourceAccount",
//                 required: true,
//                 attributes: ["accountId"],
//                 include: [
//                     {
//                         association: "users",
//                         required: true,
//                         attributes: ["userId"],
//                         include: [
//                             {
//                                 association: "role",
//                                 required: true,
//                                 attributes: ["roleType"],
//                                 where: {
//                                     roleType: {
//                                         [Op.in]: ["PatronAdmin", "TransitAdmin", "CommercialAdmin"]
//                                     }
//                                 }
//                             }
//                         ]
//                     }
//                 ]
//             }
//         ]
//     })).map(async (routeResource: RouteResourceDto) => {
//         routeResources.set(routeResource.routeResourceId, {
//             defMaxWait: routeResource.defMaxWait,
//             defCapacity: routeResource.defCapacity,
//             accountId: routeResource.accountId,
//             userRole: routeResource.resourceAccount?.users![0].role?.roleType ?? null
//         });
//     }));
//
//     const routeBatchGroups: Record<string, any> = {}
//
//     let departureTime!: string;
//
//     for (let routePoint of initialFileData) {
//         if (routePoint.departureTime) {
//             departureTime = routePoint.departureTime
//         }
//
//         routePoint.departureTime = moment.tz(routePoint.departureTime, "M/D/YYYY H:mm", timeZone).clone().utc();
//
//         if (!Object.keys(routeBatchGroups).includes(routePoint.routeName.concat(" ").concat(departureTime))) {
//
//             routeBatchGroups[routePoint.routeName.concat(" ").concat(departureTime)] = {
//                 originNodeId: null,
//                 destinationNodeId: null,
//                 departureTime: routePoint.departureTime,
//                 capacity: routeTemplates.get(parseInt(routePoint.routeTemplateId as string, 10) as number)?.defCapacity ?? null,
//                 maxWait: routeTemplates.get(parseInt(routePoint.routeTemplateId as string, 10) as number)?.defMaxWait ?? null,
//                 dbmTag: routePoint.databaseManagementTag,
//                 routeName: routePoint.routeName.concat(" ").concat(departureTime),
//                 routeTemplateId: routeTemplates.get(parseInt(routePoint.routeTemplateId as string, 10) as number) ? parseInt(routePoint.routeTemplateId as string, 10) as number : null,
//                 departureFlexibility: routePoint.departureFlexibility,
//                 accountId: accountId ? accountId : (routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routePoint.outbResourceId as string, 10) as number).accountId : null),
//                 fixedRoute: routeTemplates.get(parseInt(routePoint.routeTemplateId as string, 10) as number)?.fixedRoute ?? null,
//                 routeNodes: {initial: [], final: []}
//             };
//             routeBatchGroups[routePoint.routeName.concat(" ").concat(departureTime)].routeNodes.initial.push({
//                 originNodeId: parseInt(routePoint.originNodeId, 10),
//                 destinationNodeId: parseInt(routePoint.destinationNodeId, 10),
//                 // outbResourceId: routeResourceIds.includes(routePoint.outbResourceId) ? routePoint.outbResourceId : null
//                 outbResourceId: routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? parseInt(routePoint.outbResourceId as string, 10) as number : null,
//                 outbResourceRole: routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routePoint.outbResourceId as string, 10) as number).userRole : null,
//                 capacity: routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routePoint.outbResourceId as string, 10) as number).defCapacity : routeBatchGroups[routePoint.routeName.concat(" ").concat(departureTime)].capacity,
//                 maxWait: routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routePoint.outbResourceId as string, 10) as number).defMaxWait : routeBatchGroups[routePoint.routeName.concat(" ").concat(departureTime)].maxWait
//
//             });
//             routeBatchGroups[routePoint.routeName.concat(" ").concat(departureTime)].routeNodes.final = []
//         } else {
//             routeBatchGroups[routePoint.routeName.concat(" ").concat(departureTime)].routeNodes.initial.push({
//                 originNodeId: parseInt(routePoint.originNodeId, 10),
//                 destinationNodeId: parseInt(routePoint.destinationNodeId, 10),
//                 // outbResourceId: routeResourceIds.includes(routePoint.outbResourceId) ? routePoint.outbResourceId : null
//                 outbResourceId: routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? parseInt(routePoint.outbResourceId as string, 10) as number : null,
//                 outbResourceRole: routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routePoint.outbResourceId as string, 10) as number).userRole : null,
//                 capacity: routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routePoint.outbResourceId as string, 10) as number).defCapacity : routeBatchGroups[routePoint.routeName.concat(" ").concat(departureTime)].capacity,
//                 maxWait: routeResources.has(parseInt(routePoint.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routePoint.outbResourceId as string, 10) as number).defMaxWait : routeBatchGroups[routePoint.routeName.concat(" ").concat(departureTime)].maxWait
//             });
//         }
//     }
//     ;
//     return routeBatchGroups;
// }
//
// importGeneratedRouteNodes();