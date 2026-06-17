// import dotenv from "dotenv";
// import {RiderTripRepository} from "../database_configuration/repository/riderTrip.repository";
// import {
//     CustomError,
//     OsrmCoordinates,
//     RiderRouteDto,
//     RouteOption,
//     RoutePassengerDto,
//     SessionDto
// } from "../util/interface.utility";
// import {
//     getGeographicCoordinatesByAddress,
//     getScheduledRiderRouteDetail,
//     importRiderRoutes,
//     isValidFileHeader,
//     normalizeTimeZone,
//     prepareBatchTransitImportData,
//     prepareRiderRoute
// } from "../util/helper.utility";
// import {SessionRepository} from "../database_configuration/repository/session.repository";
// import ProcessSocket from "../util/socketProcess.utility";
// import {promises as fsPromises} from "fs";
// import path from "path";
// import {TripPassengerRepository} from "../database_configuration/repository/tripPassenger.repository";
// import moment from "moment-timezone";
// import {Op} from "sequelize";
// import {RouteService} from "./route.service";
//
// dotenv.config({ quiet: true });
//
// export class RiderRouteService {
//     private riderRouteRepository: RiderTripRepository;
//     private sessionRepository: SessionRepository;
//     private routePassengerRepository: TripPassengerRepository;
//
//
//     constructor() {
//         this.riderRouteRepository = new RiderTripRepository();
//         this.sessionRepository = new SessionRepository();
//         this.routePassengerRepository = new TripPassengerRepository();
//     }
//
//     async listRiderRoutes(pageNumber: number, sessionToken: string): Promise<Record<string, any>> {
//         const session: SessionDto | null = await this.sessionRepository.findSession({
//             where: {
//                 sessionToken: sessionToken,
//             }, include: [{
//                 association: "user", required: true, attributes: ["timeZone"]
//             },],
//         });
//         const riderRouteList: RiderRouteDto[] = await this.riderRouteRepository.findRiderRoutes({
//             order: [["rrouteId", "ASC"],], limit: 10, offset: (pageNumber - 1) * 10,
//         });
//
//         if (riderRouteList.length < 1) {
//             throw new CustomError("No Rider Route Found", 404);
//         }
//         await Promise.all(riderRouteList.map(async (riderRoute) => {
//             riderRoute.departureTime = normalizeTimeZone(riderRoute.departureTime as string, session?.user?.timeZone ?? "America/Los_Angeles");
//         }));
//
//         return {status: 200, data: {riderRoutes: riderRouteList}};
//     }
//
//     async getRiderRoutePageCount(): Promise<Record<string, any>> {
//         let riderRoutesCount: number;
//         riderRoutesCount = await this.riderRouteRepository.countRiderRoutes({});
//
//         return {status: 200, data: {riderRoutesCount: Math.ceil(riderRoutesCount)}};
//     }
//
//     // async batchImportRiderRoutes(fileToImport: Express.Multer.File, sessionToken: string): Promise<Record<string, any>> {
//     //     if (!isValidFileHeader(fileToImport.buffer, ["Patron Id", "Origin Address", "Destination Address", "Departure Time", "Time Flexibility", "Rider Route Tag"])) {
//     //         throw new CustomError("Invalid column name or length", 422);
//     //     }
//     //
//     //     // find session and get user id, account id as this will be used if a user is logged in as admin it
//     //     //  will have a commercial/transit account id to associate that route to.
//     //     const session: SessionDto | null = await this.sessionRepository.findSession({
//     //         where: {
//     //             sessionToken: sessionToken,
//     //         }, include: [{
//     //             association: "user", required: true, attributes: ["email", "userId", "accountId", "timeZone"]
//     //         },],
//     //     });
//     //     // If user was not logged in at all. How he managed to bypass auth middleware.
//     //     if (!session) {
//     //         throw new CustomError("Session not found", 404);
//     //     }
//     //
//     //     let riderRouteBatchMetaData: Array<Record<string, any>> = await prepareBatchTransitImportData(fileToImport.buffer, ["patronAccountId", "originAddress", "destinationAddress", "departureTime", "timeFlexibility", "dbmTag"]);
//     //
//     //     let riderRouteBatchMetaDataChecked: Record<string, Array<Record<string, any>>> = {};
//     //
//     //     await Promise.all(riderRouteBatchMetaData.map(async (riderRoute: Record<string, any> | null, idx) => {
//     //         await new Promise(resolve => setTimeout(resolve, 200 * idx));
//     //         riderRoute = await prepareRiderRoute(riderRoute!, session.user?.timeZone ?? "America/Los_Angeles", "M/D/YYYY H:mm")
//     //         if (riderRoute !== null) {
//     //             let routeStr: string = `${riderRoute.patronAccountId}-${riderRoute.originNodeId}-${riderRoute.destinationNodeId}`;
//     //             if (!(routeStr in riderRouteBatchMetaDataChecked)) {
//     //                 riderRouteBatchMetaDataChecked[routeStr] = [];
//     //             }
//     //             let isInRange: boolean = false;
//     //             riderRouteBatchMetaDataChecked[routeStr].forEach((routeInternal: Record<string, any>) => {
//     //                 if (riderRoute.departureTime.isBetween(routeInternal.departureTime.clone().subtract(5, 'minutes'),
//     //                     routeInternal.departureTime.clone().add(5, 'minutes'))) {
//     //                     isInRange = true;
//     //                 }
//     //             });
//     //             if (!isInRange) {
//     //                 const checkRiderRoute: Array<RiderRouteDto> = await this.riderRouteRepository.findRiderRoutes({
//     //                     where: {
//     //                         patronAccountId: riderRoute.patronAccountId,
//     //                         originNodeId: riderRoute.originNodeId,
//     //                         destinationNodeId: riderRoute.destinationNodeId,
//     //                         departureTime: {
//     //                             [Op.between]: [
//     //                                 moment.utc(riderRoute.departureTime).clone().subtract(5, 'minutes').toISOString(),
//     //                                 moment.utc(riderRoute.departureTime).clone().add(5, 'minutes').toISOString()
//     //                             ]
//     //                         },
//     //                         status: {
//     //                             [Op.in]: ["SCHEDULED", "PENDING"]
//     //                         }
//     //                     },
//     //                     attributes: ["rrouteId"]
//     //                 });
//     //
//     //                 if (checkRiderRoute.length < 1) {
//     //                     riderRouteBatchMetaDataChecked[routeStr].push(riderRoute);
//     //                 }
//     //             }
//     //         }
//     //     }));
//     //
//     //     await importRiderRoutes(Object.values(riderRouteBatchMetaDataChecked).flat());
//     //
//     //     return {status: 200, data: {message: "Rider Route(s) imported successfully"}};
//     // }
//
//     async batchImportRiderRoutes(fileToImport: Express.Multer.File, sessionToken: string): Promise<Record<string, any>> {
//         if (!isValidFileHeader(fileToImport.buffer, ["Patron Id", "Origin Address", "Destination Address", "Departure Time", "Time Flexibility", "Rider Route Tag"])) {
//             throw new CustomError("Invalid column name or length", 422);
//         }
//
//         const session = await this.sessionRepository.findSession({
//             where: { sessionToken },
//             include: [{
//                 association: "user",
//                 required: true,
//                 attributes: ["email", "userId", "accountId", "timeZone"]
//             }],
//         });
//
//         if (!session) {
//             throw new CustomError("Session not found", 404);
//         }
//
//         const timezone = session.user?.timeZone ?? "America/Los_Angeles";
//         const riderRouteBatchMetaData = await prepareBatchTransitImportData(fileToImport.buffer, ["patronAccountId", "originAddress", "destinationAddress", "departureTime", "timeFlexibility", "dbmTag"]);
//
//         const riderRouteBatchMetaDataChecked: Record<string, Array<Record<string, any>>> = {};
//
//         await Promise.all(riderRouteBatchMetaData.map(async (riderRoute, idx) => {
//             await new Promise(resolve => setTimeout(resolve, 50 * idx));
//             const preparedRoute = await prepareRiderRoute(riderRoute, timezone, "M/D/YYYY H:mm");
//             if (!preparedRoute) return;
//
//             const routeStr = `${preparedRoute.patronAccountId}-${preparedRoute.originNodeId}-${preparedRoute.destinationNodeId}`;
//             if (!riderRouteBatchMetaDataChecked[routeStr]) {
//                 riderRouteBatchMetaDataChecked[routeStr] = [];
//             }
//
//             const isInRange:boolean = riderRouteBatchMetaDataChecked[routeStr].some(routeInternal =>
//                 preparedRoute.departureTime.isBetween(
//                     routeInternal.departureTime.clone().subtract(5, 'minutes'),
//                     routeInternal.departureTime.clone().add(5, 'minutes')
//                 )
//             );
//
//             if (!isInRange) {
//                 const checkRiderRoute = await this.riderRouteRepository.findRiderRoutes({
//                     where: {
//                         patronAccountId: preparedRoute.patronAccountId,
//                         originNodeId: preparedRoute.originNodeId,
//                         destinationNodeId: preparedRoute.destinationNodeId,
//                         departureTime: {
//                             [Op.between]: [
//                                 moment.utc(preparedRoute.departureTime).subtract(5, 'minutes').toISOString(),
//                                 moment.utc(preparedRoute.departureTime).add(5, 'minutes').toISOString()
//                             ]
//                         },
//                         status: {
//                             [Op.in]: ["SCHEDULED", "PENDING"]
//                         }
//                     },
//                     attributes: ["rrouteId"]
//                 });
//
//                 if (checkRiderRoute.length < 1) {
//                     riderRouteBatchMetaDataChecked[routeStr].push(preparedRoute);
//                 }
//             }
//         }));
//
//         // Convert departureTime moment objects to ISO strings before importing
//         const routesToImport = Object.values(riderRouteBatchMetaDataChecked).flat().map(route => ({
//             ...route,
//             departureTime: route.departureTime.toISOString()
//         }));
//
//         await importRiderRoutes(routesToImport);
//
//         return { status: 200, data: { message: "Rider Route(s) imported successfully" } };
//     }
//
//     async batchProcessFindMatchingRoutes(fileToImport: Express.Multer.File, scheduleFastestRoute: boolean, sessionToken: string): Promise<Record<string, any>> {
//         if (await ProcessSocket.getInstance().isProcessRunningForToken("BatchSearch")) {
//             // return { status: 422, data: { message: "Another import process already running" } }
//             throw new CustomError("Another batch search process already running", 422);
//         }
//
//         if (!isValidFileHeader(fileToImport.buffer, ["Patron Id", "Origin Node Id", "Destination Node Id", "Departure Time", "Time Flexibility", "Rider Route Tag"])) {
//             throw new CustomError("Invalid column name or length", 422);
//         }
//
//         // find session and get user id, account id as this will be used if a user is logged in as admin it
//         //  will have a commercial/transit account id to associate that route to.
//         const session: SessionDto | null = await this.sessionRepository.findSession({
//             where: {
//                 sessionToken: sessionToken,
//             }, include: [{
//                 association: "user", required: true, attributes: ["email", "userId", "accountId", "timeZone"]
//             },],
//         });
//         // If user was not logged in at all. How he managed to bypass auth middleware.
//         if (!session) {
//             throw new CustomError("Session not found", 404);
//         }
//
//         const riderRouteBatchMetaData: Array<Record<string, any>> = await prepareBatchTransitImportData(fileToImport.buffer, ["patronAccountId", "originNodeId", "destinationNodeId", "departureTime", "timeFlexibility", "dbmTag"]);
//         await fsPromises.writeFile(path.resolve(__dirname, "../", "util", "tempFiles", "batchSearch.json"), JSON.stringify(riderRouteBatchMetaData), {encoding: "utf8"});
//
//         const utilProcessFile = process.env.IS_PROD === 'true' ? "batchSearch.process.js" : "batchSearch.process.ts";
//         ProcessSocket.getInstance().forkProcess(path.join(__dirname, "../", "util", "process", utilProcessFile), "BatchSearch", session?.user?.email.trim()!, null, null, null, sessionToken, fileToImport.originalname.slice(0, fileToImport.originalname.lastIndexOf('.')), scheduleFastestRoute);
//
//         return {status: 200, data: {message: "Nodes batch search in progress"}};
//     }
//
//     // When route is scheduled we only need rider route id. As scheduled route is persisted.
//     // We also need requestType as for mobile side we need a different data structure and for web side we need nodes details as well as osrm route.
//     async getScheduledRouteDetail(rrouteId: number, requestType: string, sessionToken: string): Promise<Record<string, any>> {
//         // Take user timezone
//         const session: SessionDto | null = await this.sessionRepository.findSession({
//             where: {
//                 sessionToken: sessionToken,
//             }, include: [{
//                 association: "user", required: true, attributes: ["timeZone"]
//             },],
//         });
//
//         // is request generated from ios then we first take the routeOption object
//         if (requestType === "iOS") {
//             const routeOption: RouteOption = (await getScheduledRiderRouteDetail(rrouteId, session?.user?.timeZone ?? undefined, requestType) as {
//                 routeOption: RouteOption
//             }).routeOption;
//             return await new RouteService().requestedRouteOptionDetail(routeOption, sessionToken);
//         }
//
//         return {
//             status: 200,
//             data: await getScheduledRiderRouteDetail(rrouteId, session?.user?.timeZone ?? undefined, requestType)
//         };
//     }
//
//     async getScheduledRoutesBetweenTimeWindow(nodeId: number, startTime: string, endTime: string, sessionToken: string): Promise<Record<string, any>> {
//         const session: SessionDto | null = await this.sessionRepository.findSession({
//             where: {
//                 sessionToken: sessionToken,
//             }, include: [{
//                 association: "user", required: true, attributes: ["timeZone"]
//             },],
//         });
//
//         // If user was not logged in at all. How he managed to bypass auth middleware.
//         if (!session) {
//             throw new CustomError("Session not found", 404);
//         }
//
//         let uniqueRoutes: Set<number> | Array<number> = new Set<number>();
//         (await this.routePassengerRepository.findRoutePassengers({
//             where: {
//                 [Op.and]: [{"$passengerNode.node_id$": nodeId}, {
//                     [Op.or]: [{
//                         "$passengerNode.departure_time$": {
//                             [Op.between]: [moment.tz(startTime, "YYYY-MM-DD H:mm", session.user?.timeZone ?? "America/Los_Angeles").utc().toISOString(), moment.tz(endTime, "YYYY-MM-DD H:mm", session.user?.timeZone ?? "America/Los_Angeles").utc().toISOString()]
//                         }
//                     }, {
//                         "$passengerNode.arrival_time$": {
//                             [Op.between]: [moment.tz(startTime, "YYYY-MM-DD H:mm", session.user?.timeZone ?? "America/Los_Angeles").utc().toISOString(), moment.tz(endTime, "YYYY-MM-DD H:mm", session.user?.timeZone ?? "America/Los_Angeles").utc().toISOString()]
//                         }
//                     }]
//                 }]
//             }, include: [{
//                 association: "passengerNode", required: "true", attributes: []
//             }], attributes: ["rrouteId"],
//         })).map((riderRoute) => {
//             (uniqueRoutes as Set<number>).add(riderRoute.rrouteId);
//         });
//         uniqueRoutes = Array.from(uniqueRoutes);
//
//         let routesDetailList: Array<{
//             riderRoutes: Array<RoutePassengerDto>, osrmRoute: OsrmCoordinates | Array<[number, number]>
//         } | {
//             riderRoutes: Array<RoutePassengerDto>
//         }> = await Promise.all(uniqueRoutes.map(async (rrouteId: number) => {
//             let riderRouteDetail: {
//                 riderRoutes: Array<RoutePassengerDto>, osrmRoute: Array<[number, number]> | OsrmCoordinates
//             } | {
//                 routeOption: RouteOption
//             } = await getScheduledRiderRouteDetail(rrouteId, session?.user?.timeZone ?? undefined, "web", false);
//
//             return {
//                 riderRouteId: rrouteId, ...(riderRouteDetail as {
//                     riderRoutes: Array<RoutePassengerDto>, osrmRoute: Array<[number, number]> | OsrmCoordinates
//                 })
//             };
//         }));
//
//         return {status: 200, data: {routesDetailList}};
//     }
//
//     async getRiderRouteCoordinateForAddress(rrouteId: number): Promise<any> {
//         const riderRoute: RiderRouteDto | null = await this.riderRouteRepository.findRiderRouteByPK(rrouteId);
//         if (!riderRoute) {
//             throw new CustomError("Rider route not found or invalid id", 404);
//         }
//
//         let originCoordinate: Record<string, any> = await getGeographicCoordinatesByAddress(riderRoute.originAddress, true);
//         if (!originCoordinate.latitude || !originCoordinate.longitude) {
//             originCoordinate = await getGeographicCoordinatesByAddress(riderRoute.originAddress, false);
//         }
//         let destinationCoordinate: Record<string, any> = await getGeographicCoordinatesByAddress(riderRoute.destinationAddress, true);
//         if (!destinationCoordinate.latitude || !destinationCoordinate.longitude) {
//             destinationCoordinate = await getGeographicCoordinatesByAddress(riderRoute.destinationAddress, false);
//         }
//         return {
//             status: 200, data: {
//                 searchMetaData: {
//                     timeFlexibility: riderRoute.timeFlexibility,
//                     originCoordinates: originCoordinate,
//                     departureTime: normalizeTimeZone(riderRoute.departureTime as string, "America/Los_Angeles", "YYYY-MM-DD HH:mm:ss"),
//                     destinationCoordinates: destinationCoordinate,
//                     fromAddress: riderRoute.originAddress,
//                     toAddress: riderRoute.destinationAddress
//                 }
//             }
//         };
//     }
//
//     async isRiderRouteScheduled(rrouteId: number): Promise<any> {
//         const riderRoute: RiderRouteDto | null = await this.riderRouteRepository.findRiderRouteByPK(rrouteId, ["status"]);
//         if (!riderRoute) {
//             throw new CustomError("Rider route not found or invalid id", 404);
//         }
//
//         return {status: 200, data: {isScheduled: riderRoute.status !== "PENDING"}};
//     }
// }