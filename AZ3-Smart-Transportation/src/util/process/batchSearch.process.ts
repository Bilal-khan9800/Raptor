// import {promises as fsPromises} from "fs";
// import {RouteService} from "../../service/route.service";
// import {CoordinateDto, NodeDto, RiderRouteDto} from "../interface.utility";
// import {NodeRepository} from "../../database_configuration/repository/node.repository";
// import moment from "moment";
// import fs from "fs/promises";
// import path from "path";
// import {RiderTripRepository} from "../../database_configuration/repository/riderTrip.repository";
// import {RouteController} from "../../controller/route.controller";
//
//
// async function batchSearchRoutes() {
//     try {
//         const fileName: string = process.argv[6];
//         const scheduleFastestRoute: boolean = process.argv[7] === "true";
//
//         process.send!('status:preparing bulk data from file to search');
//         let batchSearchData: Array<Record<string, any>> | null = JSON.parse(await fsPromises.readFile(path.resolve(__dirname, "../", "tempFiles", "batchSearch.json"), {encoding: "utf8"}));
//
//
//         process.send!('status:Define initial header');
//         let outputLog: string = "Origin Node Id,Destination Node Id,Departure Time,Departure Time Flexibility,Total Search Time,Direct Drive Time,Direct Drive Distance,Search Option Number,Total Routes Identified,Option Available Route Number,Primary Route Id,Primary Route Start Time,Primary Route Duration,Primary to Secondary Wait Time,Secondary Route Id,Secondary Route Start Time,Secondary Route Duration,Secondary to Tertiary Wait Time,Tertiary Route Id,Tertiary Route Start Time,Tertiary Route Duration,Distance Quality,Duration Quality,Considered Direct Routes,Considered First Leg Routes,Considered SecondLegRoutes\n";
//         const routeService: RouteService = new RouteService();
//
//         process.send!('status:Start searching for each option');
//         for (let [indx, riderRequest] of batchSearchData!.entries()) {
//             process.send!(`status:Searching option# ${indx + 1}`);
//
//             let originNodeToSearch: NodeDto | null = await new NodeRepository().findNodeByPK(riderRequest.originNodeId);
//             let destinationNodeToSearch: NodeDto | null = await new NodeRepository().findNodeByPK(riderRequest.destinationNodeId);
//
//             if (originNodeToSearch === null || destinationNodeToSearch === null) {
//                 outputLog = outputLog.concat(`${riderRequest.originNodeId},${riderRequest.destinationNodeId},${riderRequest.departureTime},${riderRequest.timeFlexibility},0,,,${indx + 1},0,,,,,,,,,,,,,,,,,\n`)
//                 continue;
//             }
//             let routeOptions: any = await routeService.findMatchingRoutes(
//                 {latitude: originNodeToSearch!.lat, longitude: originNodeToSearch!.long} as CoordinateDto,
//                 {latitude: destinationNodeToSearch!.lat, longitude: destinationNodeToSearch!.long} as CoordinateDto,
//                 moment.utc(riderRequest.departureTime, "M/D/YYYY H:mm").format("YYYY-MM-DD HH:mm"),
//                 parseInt(riderRequest.timeFlexibility, 10), sessionToken, "web", "",
//                 "", false, undefined
//             )
//
//             let requestedRiderRoute: RiderRouteDto | null;
//
//             try {
//                 if (scheduleFastestRoute) {
//                     requestedRiderRoute = await new RiderTripRepository().createRiderRoute({
//                         patronAccountId: riderRequest.patronAccountId,
//                         originAddress: `${originNodeToSearch.address}, ${originNodeToSearch.city}, ${originNodeToSearch.stateProvince}`,
//                         destinationAddress: `${destinationNodeToSearch.address}, ${destinationNodeToSearch.city}, ${destinationNodeToSearch.stateProvince}`,
//                         originNodeId: originNodeToSearch.nodeId,
//                         destinationNodeId: destinationNodeToSearch.nodeId,
//                         departureTime: moment.tz(riderRequest.departureTime, "M/D/YYYY H:mm", "America/Los_Angeles").utc().toISOString(),
//                         // status: "REQUESTED",  // It is removed because now it is by default PENDING
//                         dbmTag: riderRequest.dbmTag,
//                         timeFlexibility: riderRequest.timeFlexibility,
//                     }, {});
//                 }
//             } catch (error: any) {
//             }
//
//             for (let [idx, routeOption] of routeOptions.data.matchingRoutes.entries()) {
//                 try {
//                     if (scheduleFastestRoute) {
//                         await new RouteController().scheduleSelectedRoute({
//                             ...routeOption.routeOption,
//                             riderRouteId: requestedRiderRoute!.rrouteId
//                         }, undefined, undefined);
//                     }
//                 } catch (error: any) {
//                 }
//                 outputLog = outputLog.concat(`${routeOptions.data.originNode},${routeOptions.data.destinationNode},${riderRequest.departureTime},${riderRequest.timeFlexibility},${Math.round(routeOptions.data.algorithmRunningTime)},${routeOption.riderRouteDirectDuration},${routeOption.riderRouteDirectDistance},${indx + 1},${routeOptions.data.totalRoutesIdentified},${idx + 1},${routeOption.primary.drouteId},${routeOption.primary.originDepartureTime},${routeOption.primary.routeDuration},${routeOption.secondary?.transferWaitTime ?? ""},${routeOption.secondary?.drouteId ?? ""},${routeOption.secondary?.originDepartureTime ?? ""},${routeOption.secondary?.routeDuration ?? ""},${routeOption.tertiary?.transferWaitTime ?? ""},${routeOption.tertiary?.drouteId ?? ""},${routeOption.tertiary?.originDepartureTime ?? ""},${routeOption.tertiary?.routeDuration ?? ""},${routeOption.distanceQuality},${routeOption.timeQuality},${routeOptions.data.directLegConsidered.join("-")},${routeOptions.data.firstLegConsidered.join("-")},${routeOptions.data.secondLegConsidered.join("-")}\n`)
//             }
//             if (!routeOptions.data.matchingRoutes.length) {
//                 outputLog = outputLog.concat(`${routeOptions.data.originNode},${routeOptions.data.destinationNode},${riderRequest.departureTime},${riderRequest.timeFlexibility},${Math.round(routeOptions.data.algorithmRunningTime)},${routeOptions.data.riderRouteDirectDuration},${routeOptions.data.riderRouteDirectDistance},${indx + 1},${routeOptions.data.totalRoutesIdentified},,,,,,,,,,,,,,,${routeOptions.data.directLegConsidered.join("-")},${routeOptions.data.firstLegConsidered.join("-")},${routeOptions.data.secondLegConsidered.join("-")}\n`)
//             }
//         }
//
//         process.send!('status:Writing final file');
//         await fs.writeFile(path.resolve(__dirname, "../", "logs", `batch_search_${fileName}.out.csv`), outputLog);
//
//     } catch (error: any) {
//         process.send!(`status:Error-${error.message}`);
//         await new Promise(resolve => setTimeout(resolve, 3000));
//     } finally {
//         process.send!('status:Cleaning up');
//         await fsPromises.writeFile(path.resolve(__dirname, "../", "tempFiles", "batchSearch.json"), '[]', {encoding: 'utf8'});
//     }
// }
//
//
// batchSearchRoutes().then(_r => {
// })