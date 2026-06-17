// import moment from "moment";
// import {getRoutesBetweenTimeFrame, retimeRoute} from "../../util/helper.utility";
// import {
//     ClassifiedRouteDto,
//     RouteAssociatedNodeDto,
//     RouteClassification,
//     RouteNodeAssociatedRouteDto
// } from "../../util/interface.utility";
// import {RouteClassifierStrategy} from "./routeClassifierStarategy.class";
// import {ClassifiedRoute} from "./util.class";
// import {Moment} from "moment-timezone";
//
// export class DefaultRouteClassifierStrategy extends RouteClassifierStrategy {
//     constructor() {
//         super();
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     // Take time at point, flexibility in minutes, node point id, node transit time and destination node id to get all routes passing at node in mention time
//     async findRoutesPassingAtNode(arrivalDepartureDateTime: string, riderTimeFlexibility: number, nodeId: number, transitTime: number,
//                                   destinationNodeId: number, routeClassification: RouteClassification, routesToExclude: Array<number>,
//                                   timeZone: string | null, distDurN2N: Record<string, any>, expectedTertiaryRoutes: Array<number>,
//                                   mainRouteList: Record<number, Array<Record<string, any>>> = {}, primaryIdx: number = Infinity,
//                                   secondaryIdx: number = Infinity): Promise<Record<string, any>> {
//         // Promise<Array<ClassifiedRoute>> {
//
//         let outputLog: string = "";
//
//         // node start and end time to search
//         let dateTimeEndWindow: string;
//         let dateTimeStartWindow: string;
//         // if time zone provided, handle it else handle it according to utc.
//         if (timeZone) {
//             dateTimeStartWindow = moment.tz(arrivalDepartureDateTime, timeZone).clone().add((routeClassification === RouteClassification.Primary ? 0 : transitTime), "minutes").clone().utc().toISOString();
//             dateTimeEndWindow = moment.tz(arrivalDepartureDateTime, timeZone).clone().add(riderTimeFlexibility + (routeClassification === RouteClassification.Primary ? 0 : transitTime), "minutes").clone().utc().toISOString();
//         } else {
//             dateTimeStartWindow = moment.utc(arrivalDepartureDateTime).clone().add((routeClassification === RouteClassification.Primary ? 0 : transitTime), "minutes").clone().toISOString();
//             dateTimeEndWindow = moment.utc(arrivalDepartureDateTime).clone().add(riderTimeFlexibility + (routeClassification === RouteClassification.Primary ? 0 : transitTime), "minutes").clone().toISOString();
//         }
//
//         // query database layer to get routes from db
//         // takes dateStart, dateEnd, nodeId,
//         // and expected tertiary routes in case if we need to find a tertiary list.
//         const passingRoutesAtNode: Array<RouteAssociatedNodeDto> = await getRoutesBetweenTimeFrame(dateTimeStartWindow, dateTimeEndWindow, [nodeId], expectedTertiaryRoutes);
//
//         outputLog = outputLog.concat(`    ${passingRoutesAtNode.length} routes available ${passingRoutesAtNode.map(passingRoute => passingRoute.routeId).join(', ')}\n`);
//
//         // iterate through all found routes and convert it into data structure
//         const passingRoutesAtNodeClassified: Array<ClassifiedRoute> = [];
//         // await Promise.all(passingRoutesAtNode.map(async (passingRoute: RouteAssociatedNodeDto) => {
//         for (let [, passingRoute] of passingRoutesAtNode.entries()) {
//
//
//             // get rider origin/destination rank by comparing origin/destination node.
//             let riderOriginRank: number = Infinity;
//             let riderDestinationRank: number = Infinity;
//
//             // find rider origin rank
//             await Promise.all(passingRoute.routeNodes!.map(async (drouteNode: RouteNodeAssociatedRouteDto) => {
//                 if (drouteNode.nodeId === nodeId) {
//                     riderOriginRank = drouteNode.rank ?? Infinity;
//                 }
//             }));
//
//             // find rider destination rank
//             await Promise.all(passingRoute.routeNodes!.map(async (dRouteNode: RouteNodeAssociatedRouteDto) => {
//                 if (destinationNodeId === dRouteNode.nodeId && dRouteNode.rank! > riderOriginRank) {
//                     riderDestinationRank = dRouteNode.rank ?? Infinity;
//                 }
//             }));
//
//             // Check if we have to exclude that route. We will not use it later as it creates a bug in search algo
//             if (!routesToExclude.includes(passingRoute.routeId) || riderDestinationRank !== Infinity) {
//
//                 if (riderDestinationRank !== Infinity) {
//                     outputLog = outputLog.concat(`    ${' '.repeat(routeClassification)} ${passingRoute.routeId}-Node ${passingRoute.routeNodes![riderDestinationRank].nodeId} (Destination) found *****************${routeClassification === 0 ? 'Direct' : routeClassification === 1 ? '1-stop' : '2-stop'} route found\n`);
//                 }
//
//                 // Retime if it is a flex route after inserting rider origin.
//                 if (routeClassification !== RouteClassification.Secondary && !passingRoute.fixedRoute) {
//                     if (passingRoute.routeNodes![riderOriginRank].status === "POTENTIAL") {
//
//                         outputLog = outputLog.concat(`     ${' '.repeat(routeClassification)}Retime flex route ${passingRoute.routeId} at node ${passingRoute.routeNodes![riderOriginRank].nodeId} arriving at ${passingRoute.routeNodes![riderOriginRank].arrivalTime}\n`);
//                         passingRoute.routeNodes = await retimeRoute(passingRoute.routeNodes!, riderOriginRank, distDurN2N)
//
//                     } else if (passingRoute.routeNodes![riderOriginRank].status === "SCHEDULED") {
//                         outputLog = outputLog.concat(`     ${' '.repeat(routeClassification)}Rejecting...Can't retime flex route ${passingRoute.routeId} at node ${passingRoute.routeNodes![riderOriginRank].nodeId} arriving at ${passingRoute.routeNodes![riderOriginRank].arrivalTime} as it is already scheduled.\n`);
//                         continue;
//                     }
//                 }
//                 if (routeClassification === RouteClassification.Secondary) {
//                     let tmpArrivalTime: Moment = moment.tz(passingRoute.routeNodes![riderOriginRank].arrivalTime ?? passingRoute.routeNodes![riderOriginRank].departureTime, timeZone!).clone().utc();
//                     if (passingRoute.routeId in mainRouteList) {
//                         // outputLog = outputLog.concat(`    ${' '.repeat(routeClassification)} ${passingRoute.routeId} at node ${passingRoute.routeNodes![riderOriginRank].nodeId} arriving at ${passingRoute.routeNodes![riderOriginRank].arrivalTime ?? passingRoute.routeNodes![riderOriginRank].departureTime} is already in main secondary route list.\n`);
//                         // if (tmpArrivalTime.isBefore(mainRouteList[passingRoute.routeId].arrivalTime)) {
//                         //     outputLog = outputLog.concat(`     ${' '.repeat(routeClassification)} Arrival time is before so replacing.\n`);
//                         mainRouteList[passingRoute.routeId].push({
//                             _route: new ClassifiedRoute(passingRoute, routeClassification, riderOriginRank, riderDestinationRank),
//                             pIdx: primaryIdx,
//                             sIdx: secondaryIdx,
//                             arrivalTime: tmpArrivalTime
//                         })
//                         // } else {
//                         //     outputLog = outputLog.concat(`     ${' '.repeat(routeClassification)} Arrival time is after so rejecting.\n`);
//                         // }
//                     } else {
//                         // outputLog = outputLog.concat(`    ${' '.repeat(routeClassification)} ${passingRoute.routeId} at node ${passingRoute.routeNodes![riderOriginRank].nodeId} arriving at ${passingRoute.routeNodes![riderOriginRank].arrivalTime ?? passingRoute.routeNodes![riderOriginRank].departureTime} is not in main secondary route list. Adding\n`);
//                         mainRouteList[passingRoute.routeId] = [{
//                             _route: new ClassifiedRoute(passingRoute, routeClassification, riderOriginRank, riderDestinationRank),
//                             pIdx: primaryIdx,
//                             sIdx: secondaryIdx,
//                             arrivalTime: tmpArrivalTime
//                         }]
//                     }
//
//                 } else {
//                     passingRoutesAtNodeClassified.push(new ClassifiedRoute(passingRoute, routeClassification, riderOriginRank, riderDestinationRank));
//                 }
//             } else {
//                 outputLog = outputLog.concat(`     ${' '.repeat(routeClassification)}${passingRoute.routeId} already found in ${RouteClassification[routeClassification - 1]} route(s) rejecting...\n`);
//             }
//         }
//         // ));
//
//         return {output: outputLog, data: passingRoutesAtNodeClassified};
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     // Find routes passing at destination. It will give routes from destination.
//     async findRoutesPassingThroughDestination(arrivalDepartureDateTime: string, directRouteTime: number, riderTimeFlexibility: number, nodeId: number, timeZone: string): Promise<Array<number>> {
//
//         // node start and end time to search
//         let dateTimeStartWindow: string = moment.tz(arrivalDepartureDateTime, timeZone).clone().add(directRouteTime, "minutes").clone().utc().toISOString();
//         let dateTimeEndWindow: string = moment.tz(arrivalDepartureDateTime, timeZone).clone().add(directRouteTime + (2.0 * riderTimeFlexibility), "minutes").clone().utc().toISOString();
//
//         // query database layer to get routes from db
//         // takes dateStart, dateEnd, nodeId,
//         const passingRoutesAtNode: Array<RouteAssociatedNodeDto> = await getRoutesBetweenTimeFrame(dateTimeStartWindow, dateTimeEndWindow, [nodeId]);
//
//         // iterate through all found routes and get only route ids
//         let passingRoutesAtNodeIds: Array<number> = [];
//         await Promise.all(passingRoutesAtNode.map(async (passingRoute: RouteAssociatedNodeDto) => {
//             passingRoutesAtNodeIds.push(passingRoute.routeId)
//         }));
//
//         return passingRoutesAtNodeIds;
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     public filterRoutesWithDestination(classifiedRoutes: Array<ClassifiedRoute>): Array<ClassifiedRoute> {
//         return this.filterRoutes(classifiedRoutes);
//     }
//
//     private filterRoutes(primaryClassifiedRoutes: Array<ClassifiedRoute>) {
//         return primaryClassifiedRoutes.filter(primaryClassifiedRoute => {
//             primaryClassifiedRoute.intersectingRoutes = this.filterSecondaryRoutes(primaryClassifiedRoute.intersectingRoutes);
//             return primaryClassifiedRoute.riderDestinationRank !== Infinity || primaryClassifiedRoute.intersectingRoutes.length > 0;
//         });
//     }
//
//     private filterSecondaryRoutes(secondaryClassifiedRoutes: Array<ClassifiedRoute>) {
//         return secondaryClassifiedRoutes.filter(secondaryClassifiedRoute => {
//             secondaryClassifiedRoute.intersectingRoutes = this.filterTertiaryRoutes(secondaryClassifiedRoute.intersectingRoutes);
//             return secondaryClassifiedRoute.riderDestinationRank !== Infinity || secondaryClassifiedRoute.intersectingRoutes.length > 0;
//         });
//     }
//
//     private filterTertiaryRoutes(tertiaryClassifiedRoutes: Array<ClassifiedRoute>) {
//         return tertiaryClassifiedRoutes.filter(tertiaryClassifiedRoute => {
//             return tertiaryClassifiedRoute.riderDestinationRank !== Infinity
//         });
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     async separateClassifiedRoutes(classifiedRoutes: Array<ClassifiedRoute>): Promise<Array<ClassifiedRouteDto>> {
//         const finalClassifiedRoutes: Array<ClassifiedRouteDto> = [];
//
//         await Promise.all(classifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRoute) => {
//             if (primaryClassifiedRoute.riderDestinationRank !== Infinity) {
//                 let primaryRouteDto: ClassifiedRouteDto = {
//                     classification: primaryClassifiedRoute.classification,
//                     riderOriginRank: primaryClassifiedRoute.riderOriginRank,
//                     riderDestinationRank: primaryClassifiedRoute.riderDestinationRank,
//                     driverRoute: structuredClone(primaryClassifiedRoute.driverRoute),
//                     driverRouteDirectDistance: parseFloat(primaryClassifiedRoute.driverRouteDirectDistance.toFixed(1)),
//                     driverRouteDirectDuration: Math.round(primaryClassifiedRoute.driverRouteDirectDuration),
//                     transferWaitTime: 0
//                 }
//                 finalClassifiedRoutes.push(primaryRouteDto);
//             }
//             await Promise.all(primaryClassifiedRoute.intersectingRoutes.map(async (secondaryClassifiedRoute: ClassifiedRoute) => {
//                 if (secondaryClassifiedRoute.riderDestinationRank !== Infinity) {
//                     let secondaryRouteDto: ClassifiedRouteDto = {
//                         classification: secondaryClassifiedRoute.classification,
//                         riderOriginRank: secondaryClassifiedRoute.riderOriginRank,
//                         riderDestinationRank: secondaryClassifiedRoute.riderDestinationRank,
//                         driverRoute: structuredClone(secondaryClassifiedRoute.driverRoute),
//                         driverRouteDirectDistance: parseFloat(secondaryClassifiedRoute.driverRouteDirectDistance.toFixed(1)),
//                         driverRouteDirectDuration: Math.round(secondaryClassifiedRoute.driverRouteDirectDuration),
//                         transferWaitTime: 0
//                     }
//                     let primaryRouteDto: ClassifiedRouteDto = {
//                         classification: primaryClassifiedRoute.classification,
//                         riderOriginRank: primaryClassifiedRoute.riderOriginRank,
//                         riderDestinationRank: primaryClassifiedRoute.riderDestinationRank,
//                         intersectingRoute: structuredClone(secondaryRouteDto),
//                         driverRoute: structuredClone(primaryClassifiedRoute.driverRoute),
//                         driverRouteDirectDistance: parseFloat(primaryClassifiedRoute.driverRouteDirectDistance.toFixed(1)),
//                         driverRouteDirectDuration: Math.round(primaryClassifiedRoute.driverRouteDirectDuration),
//                         transferWaitTime: 0
//                     }
//                     finalClassifiedRoutes.push(primaryRouteDto);
//                 }
//                 await Promise.all(secondaryClassifiedRoute.intersectingRoutes.map(async (tertiaryClassifiedRoute: ClassifiedRoute) => {
//                     if (tertiaryClassifiedRoute.riderDestinationRank !== Infinity) {
//                         let tertiaryRouteDto: ClassifiedRouteDto = {
//                             classification: tertiaryClassifiedRoute.classification,
//                             riderOriginRank: tertiaryClassifiedRoute.riderOriginRank,
//                             riderDestinationRank: tertiaryClassifiedRoute.riderDestinationRank,
//                             driverRoute: structuredClone(tertiaryClassifiedRoute.driverRoute),
//                             driverRouteDirectDistance: parseFloat(tertiaryClassifiedRoute.driverRouteDirectDistance.toFixed(1)),
//                             driverRouteDirectDuration: Math.round(tertiaryClassifiedRoute.driverRouteDirectDuration),
//                             transferWaitTime: 0
//                         }
//                         let secondaryRouteDto: ClassifiedRouteDto = {
//                             classification: secondaryClassifiedRoute.classification,
//                             riderOriginRank: secondaryClassifiedRoute.riderOriginRank,
//                             riderDestinationRank: secondaryClassifiedRoute.riderDestinationRank,
//                             intersectingRoute: structuredClone(tertiaryRouteDto),
//                             driverRoute: structuredClone(secondaryClassifiedRoute.driverRoute),
//                             driverRouteDirectDistance: parseFloat(secondaryClassifiedRoute.driverRouteDirectDistance.toFixed(1)),
//                             driverRouteDirectDuration: Math.round(secondaryClassifiedRoute.driverRouteDirectDuration),
//                             transferWaitTime: 0
//                         }
//                         let primaryRouteDto: ClassifiedRouteDto = {
//                             classification: primaryClassifiedRoute.classification,
//                             riderOriginRank: primaryClassifiedRoute.riderOriginRank,
//                             riderDestinationRank: primaryClassifiedRoute.riderDestinationRank,
//                             intersectingRoute: structuredClone(secondaryRouteDto),
//                             driverRoute: structuredClone(primaryClassifiedRoute.driverRoute),
//                             driverRouteDirectDistance: parseFloat(primaryClassifiedRoute.driverRouteDirectDistance.toFixed(1)),
//                             driverRouteDirectDuration: Math.round(primaryClassifiedRoute.driverRouteDirectDuration),
//                             transferWaitTime: 0
//                         }
//                         finalClassifiedRoutes.push(primaryRouteDto);
//                     }
//                 }));
//             }));
//         }));
//
//         return finalClassifiedRoutes
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     async getPrimaryRouteIdList(classifiedRoutes: Array<ClassifiedRoute>): Promise<Array<number>> {
//         return await Promise.all(classifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRoute) => {
//             return primaryClassifiedRoute.driverRoute.routeId;
//         }));
//     }
//
//     async getSecondaryRouteIdList(classifiedRoutes: Array<ClassifiedRoute>): Promise<Array<number>> {
//         let secondaryRouteIdList: Array<number> = [];
//         await Promise.all(classifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRoute) => {
//             await Promise.all(primaryClassifiedRoute.intersectingRoutes.map(async (secondaryClassifiedRoute: ClassifiedRoute) => {
//                 secondaryRouteIdList.push(secondaryClassifiedRoute.driverRoute.routeId);
//             }));
//         }));
//         return secondaryRouteIdList;
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     async calculateConnectingRouteNodesRank(classifiedRoutes: Array<ClassifiedRouteDto>): Promise<Array<ClassifiedRouteDto>> {
//
//         await Promise.all(classifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRouteDto) => {
//
//             // Primary has secondary (1st stop)
//             if (primaryClassifiedRoute.intersectingRoute) {
//                 //secondary
//                 let primaryNodeRank: number = Infinity;
//                 await Promise.all(primaryClassifiedRoute.driverRoute.routeNodes!.map((dRouteNode: RouteNodeAssociatedRouteDto) => {
//                     if (dRouteNode.nodeId === primaryClassifiedRoute.intersectingRoute!.driverRoute.routeNodes![primaryClassifiedRoute.intersectingRoute?.riderOriginRank!].nodeId) {
//                         primaryNodeRank = dRouteNode.rank!;
//                     }
//                 }));
//                 primaryClassifiedRoute.riderDestinationRank = primaryNodeRank;
//
//                 //Secondary has tertiary (2nd stop)
//                 if (primaryClassifiedRoute.intersectingRoute.intersectingRoute) {
//
//                     //tertiary
//                     let secondaryNodeRank: number = Infinity;
//                     await Promise.all(primaryClassifiedRoute.intersectingRoute.driverRoute.routeNodes!.map((dRouteNode: RouteNodeAssociatedRouteDto) => {
//                         if (dRouteNode.nodeId === primaryClassifiedRoute.intersectingRoute!.intersectingRoute!.driverRoute.routeNodes![primaryClassifiedRoute.intersectingRoute?.intersectingRoute?.riderOriginRank!].nodeId) {
//                             secondaryNodeRank = dRouteNode.rank!;
//                         }
//                     }));
//                     primaryClassifiedRoute.intersectingRoute!.riderDestinationRank = secondaryNodeRank;
//                 }
//
//             }
//
//         }));
//
//         return classifiedRoutes;
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     async retimeDriverRouteByDestinationRank(classifiedRoutes: Array<ClassifiedRouteDto>, distDurN2N: Record<string, any>): Promise<Record<string, any>> {
//         //  Promise<Array<ClassifiedRouteDto>> {
//         // await Promise.all(classifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRouteDto) => {
//
//         let outputLog: string = "";
//
//         for (let [, classifiedRoute] of classifiedRoutes.entries()) {
//
//             outputLog = outputLog.concat(`Route ${classifiedRoute.driverRoute.routeId}${classifiedRoute.intersectingRoute ? `->${classifiedRoute.intersectingRoute.driverRoute.routeId}` : ""}`);
//             outputLog = outputLog.concat(`${classifiedRoute.intersectingRoute?.intersectingRoute ? `->${classifiedRoute.intersectingRoute.intersectingRoute.driverRoute.routeId}` : ""}\n`);
//
//             // classifiedRoute
//             let dataNp: any = await this.retimeRouteSection(classifiedRoute, distDurN2N);
//
//             classifiedRoute = dataNp.data;
//             outputLog = outputLog.concat(`${dataNp.output}`);
//
//             if (classifiedRoute.intersectingRoute) {
//                 let dataNs: any = await this.retimeRouteSection(classifiedRoute.intersectingRoute, distDurN2N);
//
//                 classifiedRoute.intersectingRoute = dataNs.data;
//                 outputLog = outputLog.concat(`${dataNs.output}`);
//             }
//             if (classifiedRoute.intersectingRoute?.intersectingRoute) {
//
//                 let dataNt: any = await this.retimeRouteSection(classifiedRoute.intersectingRoute.intersectingRoute, distDurN2N);
//
//                 classifiedRoute.intersectingRoute.intersectingRoute = dataNt.data;
//                 outputLog = outputLog.concat(`${dataNt.output}`);
//
//             }
//
//         }
//         // }));
//
//         return {output: outputLog, data: classifiedRoutes};
//     }
//
//     async retimeRouteSection(partialClassifiedRoute: ClassifiedRouteDto, nodeToNodeDistDurList: Record<string, any>): Promise<Record<string, any>> {
//         //  Promise<ClassifiedRouteDto> {
//         let outputLog: string = "";
//
//         if (!partialClassifiedRoute.driverRoute.fixedRoute) {
//             if (partialClassifiedRoute.driverRoute.routeNodes![partialClassifiedRoute.riderDestinationRank].status === "POTENTIAL") {
//
//                 // let nodeToNodeDistDurList: Record<string, any> = await getNodeToNodeDistances(await Promise.all(partialClassifiedRoute.driverRoute.drouteNodes!.map(async (drouteNode: RouteNodeAssociatedRouteDto) => {
//                 //     return drouteNode.nodeId;
//                 // })));
//
//                 // removing it will restore it
//
//                 // let nodeToNodeDistDurList: Record<string, any> = await getNodeToNodeDistances(partialClassifiedRoute.driverRoute.routeNodes!.map((drouteNode: RouteNodeAssociatedRouteDto) => {
//                 //     if (drouteNode.rank! >= partialClassifiedRoute.riderDestinationRank) {
//                 //         return drouteNode.nodeId;
//                 //     }
//                 //     return undefined;
//                 // }).filter((nodeId: number | undefined) => nodeId !== undefined) as Array<number>);
//
//                 outputLog = outputLog.concat(`Retime flex route ${partialClassifiedRoute.driverRoute.routeId} at node ${partialClassifiedRoute.driverRoute.routeNodes![partialClassifiedRoute.riderDestinationRank].nodeId} arriving at ${partialClassifiedRoute.driverRoute.routeNodes![partialClassifiedRoute.riderDestinationRank].arrivalTime}\n`);
//
//                 // initial rank of scheduled node
//                 let initialScheduledNodeRank: number = partialClassifiedRoute.riderDestinationRank;
//
//                 // change node status
//                 partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].status = "SCHEDULED";
//
//                 // get node departure time change it
//                 let passingRouteOriginNodeDepartureTime: Moment = moment.utc(partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].arrivalTime).clone().add(partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].routeNode?.driverTransitTime ?? 0, "minutes");
//
//                 let passingRouteOriginNodeCumulativeDistance: number = parseFloat(partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].cumDistance?.toFixed(2) ?? '0');
//
//                 partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].departureTime = passingRouteOriginNodeDepartureTime.clone().toISOString();
//                 partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].cumTime! = parseFloat((partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].cumTime! + partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].routeNode?.driverTransitTime!).toFixed(2));
//
//                 let passingRouteOriginNodeCumulativeDuration: number = parseFloat(partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].cumTime?.toFixed(2) ?? "0");
//
//                 // partialClassifiedRoute.driverRoute.drouteNodes!.slice(partialClassifiedRoute.riderDestinationRank + 1).forEach(async (drouteNode: RouteNodeAssociatedRouteDto, index: number) => {
//
//                 for (let [index, drouteNode] of partialClassifiedRoute.driverRoute.routeNodes!.slice(partialClassifiedRoute.riderDestinationRank + 1).entries()) {
//
//                     // let calculatedDisDurBetweenNodes: Record<string, any> = await getDistanceDurationBetweenNodes(
//                     //     { longitude: partialClassifiedRoute.driverRoute.drouteNodes![initialScheduledNodeRank].node!.long, latitude: partialClassifiedRoute.driverRoute.drouteNodes![initialScheduledNodeRank].node!.lat },
//                     //     { longitude: drouteNode.node!.long, latitude: drouteNode.node!.lat }
//                     // );
//
//                     let distdur: Record<string, any> = nodeToNodeDistDurList[`${partialClassifiedRoute.driverRoute.routeNodes![initialScheduledNodeRank].nodeId}-${drouteNode.nodeId}`];
//
//
//                     drouteNode.arrivalTime = passingRouteOriginNodeDepartureTime.clone().add(distdur.duration, "minutes").toISOString();
//                     drouteNode.cumDistance = parseFloat((passingRouteOriginNodeCumulativeDistance + distdur.distance).toFixed(2));
//                     drouteNode.cumTime = parseFloat((passingRouteOriginNodeCumulativeDuration + distdur.duration).toFixed(2));
//
//                     // drouteNode.arrivalTime = passingRouteOriginNodeDepartureTime.clone().add(calculatedDisDurBetweenNodes.duration, "seconds").format("YYYY-MM-DD[T]HH:mm:ss.000[Z]");
//                     // drouteNode.cumDistance = parseFloat((passingRouteOriginNodeCumulativeDistance + (calculatedDisDurBetweenNodes.distance / 1609.34)).toFixed(1));
//                     // drouteNode.cumTime = parseFloat((passingRouteOriginNodeCumulativeDuration + (calculatedDisDurBetweenNodes.duration / 60)).toFixed(1));
//
//                     if (drouteNode.status === "SCHEDULED") {
//
//                         passingRouteOriginNodeDepartureTime = moment.utc(drouteNode.arrivalTime).clone().add(drouteNode.routeNode?.driverTransitTime ?? 0, "minutes");
//
//                         passingRouteOriginNodeCumulativeDistance = parseFloat((drouteNode.cumTime + (drouteNode.routeNode?.driverTransitTime ?? 0)).toFixed(2));
//
//                         drouteNode.departureTime = passingRouteOriginNodeDepartureTime.clone().toISOString();
//                         drouteNode.cumTime = parseFloat((drouteNode.cumTime + passingRouteOriginNodeCumulativeDistance).toFixed(2));
//
//                         passingRouteOriginNodeCumulativeDuration = parseFloat(drouteNode.cumTime.toFixed(2));
//                         initialScheduledNodeRank = initialScheduledNodeRank + index + 1;
//                     }
//                     partialClassifiedRoute.driverRoute.routeNodes![partialClassifiedRoute.riderDestinationRank + index + 1] = drouteNode;
//                 }
//                 // );
//
//             }
//             // else if (partialClassifiedRoute.driverRoute.drouteNodes![partialClassifiedRoute.riderDestinationRank].status === "ORIGIN" || partialClassifiedRoute.driverRoute.drouteNodes![partialClassifiedRoute.riderDestinationRank].status === "DESTINATION") {
//             //     partialClassifiedRoute.driverRoute.drouteNodes![partialClassifiedRoute.riderDestinationRank].status = "SCHEDULED";
//             // }
//         }
//
//         return {output: outputLog, data: partialClassifiedRoute};
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     async calculateCumulativeDistanceDuration(classifiedRoutes: Array<ClassifiedRouteDto>): Promise<Array<ClassifiedRouteDto>> {
//
//         await Promise.all(classifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRouteDto) => {
//
//             // primary
//             primaryClassifiedRoute = await this.calculateCumulativeDistanceDurationRouteSection(primaryClassifiedRoute);
//
//             if (primaryClassifiedRoute.intersectingRoute) {
//
//                 primaryClassifiedRoute.intersectingRoute = await this.calculateCumulativeDistanceDurationRouteSection(primaryClassifiedRoute.intersectingRoute);
//                 primaryClassifiedRoute.intersectingRoute.transferWaitTime = Math.round(Math.abs(moment(primaryClassifiedRoute.intersectingRoute.routeOriginDepartureTime).diff(moment(primaryClassifiedRoute.routeDestinationArrivalTime), "minutes", true)));
//
//                 if (primaryClassifiedRoute.intersectingRoute.intersectingRoute) {
//
//                     primaryClassifiedRoute.intersectingRoute.intersectingRoute = await this.calculateCumulativeDistanceDurationRouteSection(primaryClassifiedRoute.intersectingRoute.intersectingRoute);
//                     primaryClassifiedRoute.intersectingRoute.intersectingRoute.transferWaitTime = Math.round(Math.abs(moment(primaryClassifiedRoute.intersectingRoute.intersectingRoute.routeOriginDepartureTime).diff(moment(primaryClassifiedRoute.intersectingRoute.routeDestinationArrivalTime), "minutes", true)));
//
//                 }
//             }
//         }));
//
//         return classifiedRoutes;
//
//     }
//
//     async calculateCumulativeDistanceDurationRouteSection(classifiedRouteSection: ClassifiedRouteDto): Promise<ClassifiedRouteDto> {
//         classifiedRouteSection.routeOriginDepartureTime = classifiedRouteSection.driverRoute.routeNodes![classifiedRouteSection.riderOriginRank].departureTime as string;
//         classifiedRouteSection.routeDestinationArrivalTime = classifiedRouteSection.driverRoute.routeNodes![classifiedRouteSection.riderDestinationRank].arrivalTime as string;
//
//         if (!classifiedRouteSection.driverRoute.fixedRoute) {
//             let driverCumDistance: number = 0;
//             let driverCumDuration: number = 0;
//
//             let riderCumDistance: number = 0;
//             let riderCumDuration: number = 0;
//
//             let currentScheduledNode: RouteNodeAssociatedRouteDto = classifiedRouteSection.driverRoute.routeNodes![0];
//
//             // await Promise.all(
//             // classifiedRouteSection.driverRoute.drouteNodes!.slice(1).map((drouteNode: RouteNodeAssociatedRouteDto) => {
//             for (let [, drouteNode] of classifiedRouteSection.driverRoute.routeNodes!.slice(1).entries()) {
//                 if (drouteNode.status !== "POTENTIAL") {
//
//                     // let firstNodeDeparture: Moment = moment.utc(currentScheduledNode.departureTime, "YYYY-MM-DD HH:mm:ss[z]");
//                     let firstNodeDeparture: Moment = moment.utc(currentScheduledNode.departureTime);
//                     // let lastNodeArrival: Moment = moment.utc(drouteNode.arrivalTime, "YYYY-MM-DD HH:mm:ss[z]");
//                     let lastNodeArrival: Moment = moment.utc(drouteNode.arrivalTime);
//
//                     driverCumDistance += parseFloat((drouteNode.cumDistance! - currentScheduledNode.cumDistance!).toFixed(1));
//                     driverCumDuration += Math.round(lastNodeArrival.diff(firstNodeDeparture, "minutes", true));
//
//                     if (currentScheduledNode.rank! >= classifiedRouteSection.riderOriginRank && drouteNode.rank! <= classifiedRouteSection.riderDestinationRank) {
//
//                         let firstNodeDeparture: Moment = moment.utc(currentScheduledNode.departureTime);
//                         let lastNodeArrival: Moment = moment.utc(drouteNode.arrivalTime);
//
//                         riderCumDistance += parseFloat((drouteNode.cumDistance! - currentScheduledNode.cumDistance!).toFixed(2));
//                         riderCumDuration += Math.round(lastNodeArrival.diff(firstNodeDeparture, "minutes", true));
//                         if (drouteNode.rank! != classifiedRouteSection.riderDestinationRank) {
//                             riderCumDuration += drouteNode.routeNode?.driverTransitTime!
//                         }
//                     }
//                     if (classifiedRouteSection.driverRoute.originNodeId !== drouteNode.nodeId
//                         &&
//                         classifiedRouteSection.driverRoute.destinationNodeId !== drouteNode.nodeId) {
//
//                         // !["ORIGIN", "DESTINATION"].includes(drouteNode.status!)) {
//                         driverCumDuration += drouteNode.routeNode?.driverTransitTime!
//                     }
//                     currentScheduledNode = drouteNode;
//                 }
//
//             }
//             // );
//             // );
//
//             classifiedRouteSection.riderCumulativeDuration = Math.round(riderCumDuration);
//             classifiedRouteSection.riderCumulativeDistance = parseFloat(riderCumDistance.toFixed(2));
//
//             classifiedRouteSection.driverRouteDistance = parseFloat(driverCumDistance.toFixed(1));
//             classifiedRouteSection.driverRouteDuration = Math.round(driverCumDuration);
//
//         } else {
//             let firstNodeDeparture: Moment = moment.utc(classifiedRouteSection.routeOriginDepartureTime);
//             let lastNodeArrival: Moment = moment.utc(classifiedRouteSection.routeDestinationArrivalTime);
//
//             let primaryFirstNodeDistance: number = classifiedRouteSection.driverRoute.routeNodes![classifiedRouteSection.riderOriginRank].cumDistance!;
//             let primaryLastNodeDistance: number = classifiedRouteSection.driverRoute.routeNodes![classifiedRouteSection.riderDestinationRank].cumDistance!;
//
//             classifiedRouteSection.riderCumulativeDuration = parseFloat(lastNodeArrival.diff(firstNodeDeparture, "minutes", true).toFixed(1));
//             classifiedRouteSection.riderCumulativeDistance = parseFloat((primaryLastNodeDistance - primaryFirstNodeDistance).toFixed(2));
//         }
//
//         return classifiedRouteSection;
//     }
//
//     //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//
//     async checkQOSMetrics(classifiedRoutes: Array<ClassifiedRouteDto>, riderDirectRouteDistance: number, riderDirectRouteDuration: number
//                           // riderTransitFlexibility: number
//     ): Promise<Record<string, any>> {
//         //  Promise<Array<ClassifiedRouteDto>> {
//
//         let outputLog: string = "";
//
//         const qualityCriteriaFilteredRoutes: Array<ClassifiedRouteDto> = [];
//
//         await Promise.all(classifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRouteDto) => {
//
//             let hasFixedRoute: boolean = false;
//
//             let routeChain: string = `Route ${primaryClassifiedRoute.driverRoute.routeId}(${primaryClassifiedRoute.riderOriginRank}-${primaryClassifiedRoute.riderDestinationRank})${primaryClassifiedRoute.intersectingRoute ? `->${primaryClassifiedRoute.intersectingRoute.driverRoute.routeId}(${primaryClassifiedRoute.intersectingRoute.riderOriginRank}-${primaryClassifiedRoute.intersectingRoute.riderDestinationRank})` : ""}`;
//             routeChain = routeChain.concat(`${primaryClassifiedRoute.intersectingRoute?.intersectingRoute ? `->${primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRoute.routeId}(${primaryClassifiedRoute.intersectingRoute.intersectingRoute.riderOriginRank}-${primaryClassifiedRoute.intersectingRoute.intersectingRoute.riderDestinationRank})` : ""}`);
//             outputLog = outputLog.concat(`${routeChain}\n`);
//
//             let riderRouteDistance: number = 0;
//             let riderRouteDuration: number = 0;
//
//             let distanceQuality: number;
//             let durationQuality: number;
//             let hasGoodQuality: boolean = true;
//
//             // primary
//             riderRouteDistance += parseFloat(primaryClassifiedRoute.riderCumulativeDistance!.toFixed(2));
//             riderRouteDuration += Math.round(primaryClassifiedRoute.riderCumulativeDuration!);
//
//             outputLog = outputLog.concat(`->${primaryClassifiedRoute.driverRoute.routeId}\n`);
//             outputLog = outputLog.concat(`    riderDistance=${primaryClassifiedRoute.riderCumulativeDistance!}, riderDuration=${primaryClassifiedRoute.riderCumulativeDuration!}\n`);
//
//             if (!primaryClassifiedRoute.driverRoute.fixedRoute) {
//                 outputLog = outputLog.concat(`    Flex Route variables , directDriverRouteDistance=${primaryClassifiedRoute.driverRouteDirectDistance}, directDriverRouteDuration=${primaryClassifiedRoute.driverRouteDirectDuration}, driverRouteDistance=${primaryClassifiedRoute.driverRouteDistance}, driverRouteDuration=${primaryClassifiedRoute.driverRouteDuration}\n`);
//
//                 distanceQuality = parseFloat((primaryClassifiedRoute.driverRouteDistance! / primaryClassifiedRoute.driverRouteDirectDistance!).toFixed(2));
//                 durationQuality = parseFloat((primaryClassifiedRoute.driverRouteDuration! / primaryClassifiedRoute.driverRouteDirectDuration!).toFixed(2));
//
//                 outputLog = outputLog.concat(`    Flex route metrics distanceQuality=${distanceQuality}, durationQuality=${durationQuality}, overallQuality=${distanceQuality * durationQuality}\n`);
//
//                 if (distanceQuality > 1.50 || durationQuality > 1.50 || (distanceQuality * durationQuality) > 1.70) {
//                     hasGoodQuality = false
//                 }
//             } else {
//                 hasFixedRoute = true
//             }
//
//             if (primaryClassifiedRoute.intersectingRoute) {
//
//                 //secondary
//                 riderRouteDistance += parseFloat(primaryClassifiedRoute.intersectingRoute.riderCumulativeDistance!.toFixed(2));
//                 riderRouteDuration += Math.round(primaryClassifiedRoute.intersectingRoute.riderCumulativeDuration! + primaryClassifiedRoute.intersectingRoute.transferWaitTime);
//
//                 outputLog = outputLog.concat(`->${primaryClassifiedRoute.intersectingRoute.driverRoute.routeId}\n`);
//
//                 outputLog = outputLog.concat(`    riderDistance=${primaryClassifiedRoute.intersectingRoute.riderCumulativeDistance!}, riderDuration=${primaryClassifiedRoute.intersectingRoute.riderCumulativeDuration!}\n`);
//
//                 if (!primaryClassifiedRoute.intersectingRoute.driverRoute.fixedRoute) {
//
//                     outputLog = outputLog.concat(`    Flex Route variables , directDriverRouteDistance=${primaryClassifiedRoute.intersectingRoute.driverRouteDirectDistance}, directDriverRouteDuration=${primaryClassifiedRoute.intersectingRoute.driverRouteDirectDuration}, driverRouteDistance=${primaryClassifiedRoute.intersectingRoute.driverRouteDistance}, driverRouteDuration=${primaryClassifiedRoute.intersectingRoute.driverRouteDuration}\n`);
//
//                     distanceQuality = parseFloat((primaryClassifiedRoute.intersectingRoute.driverRouteDistance! / primaryClassifiedRoute.intersectingRoute.driverRouteDirectDistance!).toFixed(2));
//                     durationQuality = parseFloat((primaryClassifiedRoute.intersectingRoute.driverRouteDuration! / primaryClassifiedRoute.intersectingRoute.driverRouteDirectDuration!).toFixed(2));
//
//                     outputLog = outputLog.concat(`    Flex route metrics distanceQuality=${distanceQuality}, durationQuality=${durationQuality}, overallQuality=${distanceQuality * durationQuality}\n`);
//
//                     if (distanceQuality > 1.50 || durationQuality > 1.50 || (distanceQuality * durationQuality) > 1.70) {
//                         hasGoodQuality = false
//                     }
//                 } else {
//                     hasFixedRoute = true
//                 }
//
//                 if (primaryClassifiedRoute.intersectingRoute.intersectingRoute) {
//
//                     //tertiary
//                     riderRouteDistance += parseFloat(primaryClassifiedRoute.intersectingRoute.intersectingRoute.riderCumulativeDistance!.toFixed(2));
//                     riderRouteDuration += Math.round(primaryClassifiedRoute.intersectingRoute.intersectingRoute.riderCumulativeDuration! + primaryClassifiedRoute.intersectingRoute.intersectingRoute.transferWaitTime);
//
//                     outputLog = outputLog.concat(`->${primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRoute.routeId}\n`);
//
//                     outputLog = outputLog.concat(`    riderDistance=${primaryClassifiedRoute.intersectingRoute.intersectingRoute.riderCumulativeDistance!}, riderDuration=${primaryClassifiedRoute.intersectingRoute.intersectingRoute.riderCumulativeDuration!}\n`);
//
//                     if (!primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRoute.fixedRoute) {
//
//                         outputLog = outputLog.concat(`    Flex Route variables , directDriverRouteDistance=${primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRouteDirectDistance}, directDriverRouteDuration=${primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRouteDirectDuration}, driverRouteDistance=${primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRouteDistance}, driverRouteDuration=${primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRouteDuration}\n`);
//
//                         distanceQuality = parseFloat((primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRouteDistance! / primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRouteDirectDistance!).toFixed(2));
//                         durationQuality = parseFloat((primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRouteDuration! / primaryClassifiedRoute.intersectingRoute.intersectingRoute.driverRouteDirectDuration!).toFixed(2));
//
//                         outputLog = outputLog.concat(`    Flex route metrics distanceQuality=${distanceQuality}, durationQuality=${durationQuality}, overallQuality=${distanceQuality * durationQuality}\n`);
//
//                         if (distanceQuality > 1.50 || durationQuality > 1.50 || (distanceQuality * durationQuality) > 1.70) {
//                             hasGoodQuality = false
//                         }
//                     } else {
//                         hasFixedRoute = true
//                     }
//                 }
//             }
//
//             distanceQuality = parseFloat((riderRouteDistance / riderDirectRouteDistance).toFixed(2));
//
//             // removing it (RTF)
//             durationQuality = parseFloat((riderRouteDuration / (riderDirectRouteDuration
//                 // + riderTransitFlexibility
//             )).toFixed(2));
//
//             outputLog = outputLog.concat(`Rider Total Distance Metrics\n`);
//             outputLog = outputLog.concat(`    totalRiderDistance=${riderRouteDistance}, totalRiderDuration=${riderRouteDuration}\n`);
//             outputLog = outputLog.concat(`    riderDistanceQuality=${distanceQuality}, riderDurationQuality=${durationQuality}, riderOverallQuality=${distanceQuality * durationQuality}\n`);
//
//             if (((distanceQuality > 1.25 || durationQuality > 2.00 || (distanceQuality * durationQuality) > 1.50) && !hasFixedRoute) || ((distanceQuality > 1.50 || durationQuality > 2.00 || (distanceQuality * durationQuality) > 2.50) && hasFixedRoute)) {
//                 hasGoodQuality = false;
//             }
//
//             outputLog = outputLog.concat(`Route is ${hasGoodQuality ? `Accepted` : `Rejected`}\n`);
//
//             primaryClassifiedRoute.timeQuality = parseFloat(durationQuality.toFixed(2));
//             primaryClassifiedRoute.distanceQuality = parseFloat(distanceQuality.toFixed(2));
//             primaryClassifiedRoute.overallQuality = parseFloat((distanceQuality * durationQuality).toFixed(2));
//
//             if (hasGoodQuality) {
//                 qualityCriteriaFilteredRoutes.push(primaryClassifiedRoute);
//             }
//
//             outputLog = outputLog.concat(`******************************************************************************************************************************************************************************************************\n\n`);
//
//         }));
//
//         return {output: outputLog, data: qualityCriteriaFilteredRoutes};
//     }
//
//     async spuriousRouteElimination(classifiedRoutes: Array<ClassifiedRouteDto>): Promise<Record<string, any>> {
//         //  Promise<Array<ClassifiedRouteDto>> {
//
//         let outputLog: string = "";
//
//         const nonSpuriousRoutes: Map<string, ClassifiedRouteDto> = new Map<string, ClassifiedRouteDto>();
//
//         await Promise.all(classifiedRoutes.map(async (classifiedRoute: ClassifiedRouteDto) => {
//             let routeKey: string = `${classifiedRoute.driverRoute.routeId}${classifiedRoute.intersectingRoute ? `->${classifiedRoute.intersectingRoute.driverRoute.routeId}` : ``}${classifiedRoute.intersectingRoute?.intersectingRoute ? `->${classifiedRoute.intersectingRoute.intersectingRoute.driverRoute.routeId}` : ``}`
//
//             outputLog = outputLog.concat(`${routeKey}\n`);
//
//             if (!classifiedRoute.intersectingRoute) {
//                 outputLog = outputLog.concat(`Direct Route Adding\n`);
//                 nonSpuriousRoutes.set(routeKey, classifiedRoute);
//             } else {
//                 if (nonSpuriousRoutes.has(routeKey)) {
//                     if (classifiedRoute.intersectingRoute) {
//                         if (classifiedRoute.intersectingRoute.intersectingRoute) {
//                             //tertiary
//                             if (moment(classifiedRoute.intersectingRoute.intersectingRoute.routeDestinationArrivalTime).isBefore(moment(nonSpuriousRoutes.get(routeKey)?.routeDestinationArrivalTime))) {
//                                 outputLog = outputLog.concat(`2-stop route already in unique routes but is arriving before so replace it\n`);
//                                 nonSpuriousRoutes.set(routeKey, classifiedRoute);
//                             } else {
//                                 outputLog = outputLog.concat(`2-stop route already in unique routes but is arriving after so reject it\n`);
//                             }
//                         } else {
//                             //secondary
//                             if (moment(classifiedRoute.intersectingRoute.routeDestinationArrivalTime).isBefore(moment(nonSpuriousRoutes.get(routeKey)?.routeDestinationArrivalTime))) {
//                                 outputLog = outputLog.concat(`1-stop route already in unique routes but is arriving before so replace it\n`);
//                                 nonSpuriousRoutes.set(routeKey, classifiedRoute);
//                             } else {
//                                 outputLog = outputLog.concat(`1-stop route already in unique routes but is arriving after so reject it\n`);
//                             }
//                         }
//                     }
//                 } else {
//                     outputLog = outputLog.concat(`Not in unique routes adding\n`);
//                     nonSpuriousRoutes.set(routeKey, classifiedRoute);
//                 }
//             }
//
//         }));
//
//         return {output: outputLog, data: Array.from(nonSpuriousRoutes.values())};
//
//     }
// }