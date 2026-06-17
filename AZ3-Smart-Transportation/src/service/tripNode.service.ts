import dotenv from "dotenv";
import {Op} from "sequelize";
import {TripNodeRepository} from "../database_configuration/repository/tripNode.repository";
// import {AgencyNodeRepository} from "../database_configuration/repository/agencyNode.repository";
import {CustomError, TripNodeDto,} from "../util/interface.utility";
// import {NodeRepository} from "../database_configuration/repository/node.repository";
// import { SessionRepository } from "../database_configuration/repository/session.repository";
// import moment from "moment";
// import { createReadStream, promises as fsPromises } from "fs";
// import { Moment } from "moment-timezone";
// import { TripTemplateRepository } from "../database_configuration/repository/tripTemplate.repository";
// import { createObjectCsvStringifier } from "csv-writer";
// import { ObjectCsvStringifier } from "csv-writer/src/lib/csv-stringifiers/object";
// import { TripResourceRepository } from "../database_configuration/repository/tripResource.repository";
// import archiver, { Archiver } from "archiver";
// import path from "path";
// import ProcessSocket from "../util/socketProcess.utility";
// import { UserRepository } from "../database_configuration/repository/user.repository";
// import {RiderDriverRouteMatchingStrategy} from "./driverRiderMatchingAlgorithm/riderDriverRouteMatchingStrategy.class";
// import { TripNodeRepository } from "../database_configuration/repository/tripNode.repository";
// import { sequelize } from "../database_configuration/db.config";
// import { RiderTripNodeRepository } from "../database_configuration/repository/riderTrip.repository";
// import { TripPassengerRepository } from "../database_configuration/repository/tripPassenger.repository";
// import { NodeServiceRepository } from "../database_configuration/repository/nodeService.repository";
// import { NodeTypeRepository } from "../database_configuration/repository/nodeType.repository";
// import { Trip } from "src/database_configuration/db.config";

dotenv.config({quiet: true});

export class TripNodeService {
    private tripNodeRepository: TripNodeRepository;
    // private agencyNodeRepository: AgencyNodeRepository;
    // private routeNodeRepository: TripNodeRepository;
    // private nodeRepository: NodeRepository;
    // private userRepository: UserRepository;
    // private sessionRepository: SessionRepository;
    // private routeTemplateRepository: TripTemplateRepository;
    // private routeResourceRepository: TripResourceRepository;
    // private riderRouteRepository: RiderTripNodeRepository;
    // private passengerRouteRepository: TripPassengerRepository;
    // private nodeServiceRepository: NodeServiceRepository;
    // private nodeTypeRepository: NodeTypeRepository;

    constructor() {
        this.tripNodeRepository = new TripNodeRepository();
        // this.agencyNodeRepository = new AgencyNodeRepository();
        // this.routeNodeRepository = new TripNodeRepository();
        // this.userRepository = new UserRepository();
        // this.nodeRepository = new NodeRepository();
        // this.routeTemplateRepository = new TripTemplateRepository();
        // this.routeResourceRepository = new TripResourceRepository();
        // this.sessionRepository = new SessionRepository();
        // this.riderRouteRepository = new RiderTripNodeRepository();
        // this.passengerRouteRepository = new TripPassengerRepository();
        // this.nodeServiceRepository = new NodeServiceRepository();
        // this.nodeTypeRepository = new NodeTypeRepository();
    }

    async getTripPageCount(): Promise<any> {
        let whereCondition: Record<string, any> = {}
        const tripsCount: number = await this.tripNodeRepository.countTripNodes({whereCondition})

        if (tripsCount < 1) {
            throw new CustomError("No Trips Found", 404);
        }

        return {status: 200, data: {tripsCount: tripsCount}};
    }

    async listTripNodes(_tagListStr: string | undefined, pageNumber: number, _sessionToken: string): Promise<Record<string, any>> {

        let whereCondition: Record<string, any> = {};

        const tagList: Array<string> = _tagListStr?.split(",").map((tag) => tag.trim()) || [];
        if (tagList.length) {
            whereCondition = {
                [Op.or]: tagList.map((tag) => {
                    return {dbmTag: tag};
                }),
            };
        }

        const tripList: TripNodeDto[] =
            await this.tripNodeRepository.findTripNodes({
                where: whereCondition,
                attributes: {exclude: ["capacity", "maxWait", "departureFlexibility", "tripTemplateId"]},
                include: [
                    {
                        association: "shape", // Alias for Shape
                        attributes: ["id", "shapeId"], // Fields from Shape
                        include: [
                            {
                                association: "shapePoints", // Alias for ShapePoints
                                attributes: ["shapePointId", "latitude", "longitude", "sequence"], // Fields from ShapePoint
                            },
                        ],
                    },
                ],

                order: [
                    ["id", "ASC"],
                ],
                limit: 10,
                offset: (pageNumber - 1) * 10,
            });

        if (tripList.length < 1) {
            throw new CustomError("No Trips Found", 404);
        }

        return {status: 200, data: {trips: tripList}};
    }

    async getTripNodes(
        tripId: number,
        showSystemNodes: boolean = false,
        showAgencyNodes: boolean = false
    ): Promise<{ status: number; data: { tripNodes: TripNodeDto[] } }> {
        try {
            const whereCondition: Record<string, any> = {
                tripId: tripId
            };

            const include: any[] = [];

            // Add agency node association with nested system node if requested
            if (showAgencyNodes || showSystemNodes) {
                const agencyNodeInclude: any = {
                    association: 'agencyNode',
                    required: false
                };

                if (showSystemNodes) {
                    agencyNodeInclude.include = [{
                        association: 'parentSystemNode',
                        required: false
                    }];
                }

                include.push(agencyNodeInclude);
            }

            const tripNodes = await this.tripNodeRepository.findTripNodes({
                where: whereCondition,
                attributes: [
                    'tripNodeId',
                    'permutationId',
                    'arrivalTime',
                    'departureTime',
                    'maxWait',
                    'rank',
                    'capacity',
                    'capacityUsed',
                    'cumDistance',
                    'cumTime',
                    'status',
                    'timeToDestination',
                    'stopPenalty'
                ],
                include: include,
                order: [
                    ['rank', 'ASC']
                ]
            });

            if (!tripNodes || tripNodes.length === 0) {
                throw new CustomError("No Trip Nodes Found", 404);
            }

            const formattedTripNodes = tripNodes.map((node: any) => {
                const {agencyNode, ...rest} = node;

                return {
                    ...rest,
                    agencyNode: agencyNode || null,
                    systemNode: agencyNode?.parentSystemNode || null
                };
            });

            return {
                status: 200,
                data: {
                    tripNodes: formattedTripNodes as TripNodeDto[]
                }
            };
        } catch (error) {
            if (error instanceof CustomError) {
                throw error;
            }
            throw new CustomError("Failed to fetch trip nodes", 500);
        }
    }

    // async listRoutesByDriverId(driverId: number, pageNumber: number): Promise<Record<string, any>> {
    //     const routeList: RouteAssociatedNodeDto[] =
    //         await this.tripNodeRepository.findRoutes({
    //             where: {
    //                 driverId: driverId,
    //             },
    //             include: [
    //                 {
    //                     association: "origin",
    //                 },
    //                 {
    //                     association: "destination",
    //                 },
    //                 {
    //                     association: "driver",
    //                     attributes: ["firstName", "lastName"]
    //                 },
    //             ],
    //             order: [
    //                 ["driverId", "ASC"],
    //                 ["routeId", "ASC"],
    //             ],
    //             limit: 10,
    //             offset: (pageNumber - 1) * 10,
    //         });
    //     if (routeList.length < 1) {
    //         throw new CustomError("No Driver Route Found", 404);
    //     }
    //     await Promise.all(
    //         routeList.map(async (route) => {
    //             route.departureTime = route.departureTime ? normalizeTimeZone(route.departureTime as string) : route.departureTime;
    //         }));
    //     return { status: 200, data: { routes: routeList } };
    // }

    // async deleteRouteById(routeId: number): Promise<Record<string, any>> {
    //     const deletedRouteCount: number = await this.tripNodeRepository.deleteRoute({
    //         where: {
    //             routeId: routeId,
    //         },
    //     });
    //     if (deletedRouteCount) {
    //         return {status: 200, data: {message: "Route Deleted Successfully"},};
    //     } else {
    //         throw new CustomError("No Route exists with this id", 404);
    //     }
    // }

    // async batchImportRoutes(fileToImport: Express.Multer.File, accountId: number | undefined | null, sessionToken: string, isCsvResourceId: string): Promise<Record<string, any>> {
    //     if (await ProcessSocket.getInstance().isProcessRunningForToken("RouteBatch", sessionToken)) {
    //         return {
    //             status: 422,
    //             data: {message: "Another import process already running"},
    //         };
    //     }
    //     if (!isValidFileHeader(fileToImport.buffer, ["Route Name", "Origin Node Id", "Destination Node Id", "Departure Time", "Departure Flexibility", "Route Resource Id", "Route Template Id", "Database Management Tag"])) {
    //         throw new CustomError("Invalid column name or length", 422);
    //     }

    //     // find session and get user id, account id as this will be used if a user is logged in as admin it
    //     //  will have a commercial/transit account id to associate that route to.
    //     const session: SessionDto | null = await this.sessionRepository.findSession({
    //         where: {
    //             sessionToken: sessionToken,
    //         },
    //         include: [
    //             {
    //                 association: "user",
    //                 required: true,
    //                 attributes: ["email", "userId", "accountId", "timeZone"],
    //                 include: [
    //                     {
    //                         association: "role",
    //                         required: true,
    //                         attributes: ["roleType"]
    //                     },
    //                 ],
    //             },
    //         ],
    //     });
    //     // If user was not logged in at all. How he managed to bypass auth middleware.
    //     if (!session) {
    //         throw new CustomError("Session not found", 404);
    //     }
    //     // if a user role is not super admin,
    //     // then get the selected user account id else it is confirmed
    //     // that super admin must have chosen some account id from the list
    //     if (session.user?.role?.roleType !== "Admin") {
    //         accountId = session.user?.accountId ?? null;
    //     } else if (isCsvResourceId === "false" && !accountId) { // else if a role was not admin and accountId not provided still throw error to provide id
    //         throw new CustomError("Transit/Commercial account id not provided", 409);
    //     }
    //     if (isCsvResourceId === "true") {
    //         accountId = null;
    //     }
    //     // const userTZ: UserDto | null = await this.userRepository.findUser({
    //     //     where: {
    //     //         accountId: accountId
    //     //     },
    //     //     attributes: ["timeZone"]
    //     // });

    //     const routeBatchMetaData: Array<Record<string, any>> = await prepareBatchTransitImportData(fileToImport.buffer, ["routeName", "originNodeId", "destinationNodeId", "departureTime", "departureFlexibility", "outbResourceId", "routeTemplateId", "databaseManagementTag"]);


    //     await fsPromises.writeFile(path.resolve(__dirname, "../", "util", "tempFiles", "routeTemp.json"), JSON.stringify(routeBatchMetaData), {encoding: "utf8"});

    //     const utilProcessFile = process.env.IS_PROD === 'true' ? "routeBatchImport.process.js" : "routeBatchImport.process.ts";
    //     ProcessSocket.getInstance().forkProcess(path.join(__dirname, "../", "util", "process", utilProcessFile), "RouteBatch", session.user?.email.trim() ?? "", session?.user?.timeZone ?? "America/Los_Angeles", accountId);

    //     return {status: 200, data: {message: "Nodes import in progress"}};
    // }

    // async getRouteDistinctTagList(): Promise<Record<string, any>> {
    //     const routeTagListRaw: RouteAssociatedNodeDto[] = await this.tripNodeRepository.findRoutes({
    //         attributes: [[fn("DISTINCT", col("dbm_tag")), "dbmTag"]],
    //         order: [["dbmTag", "ASC"]],
    //     });
    //     const routeTagList: Array<string | undefined> = routeTagListRaw.map((routeTag) => routeTag.dbmTag?.trim());

    //     return {status: 200, data: {routeTagList: routeTagList}};
    // }

    // async deleteRouteByTags(tagListStr: string): Promise<Record<string, any>> {
    //     let whereCondition: Record<string, any> = {};
    //     const tagList: Array<string> = tagListStr?.split(",").map((tag) => tag.trim()) || [];
    //     if (tagList.length) {
    //         whereCondition = {
    //             [Op.or]: tagList.map((tag) => {
    //                 return {dbmTag: tag};
    //             }),
    //         };
    //     }
    //     const deletedRouteCount: number = await this.tripNodeRepository.deleteRoute({
    //         where: whereCondition,
    //     });
    //     if (deletedRouteCount) {
    //         return {status: 200, data: {message: "Routes By Tags Deleted Successfully"}};
    //     } else {
    //         throw new CustomError("NO Route exists with mentioned tag(s)", 404);
    //     }
    // }

    // async getRoutePageCount(_tagListStr: string | undefined, _accountId: string | undefined): Promise<Record<string, any>> {
    //     let routesCount: number;

    //     if (!_tagListStr) {
    //         if (!_accountId) {
    //             routesCount = await this.tripNodeRepository.countRoutes({});
    //         } else {
    //             routesCount = await this.tripNodeRepository.countRoutes({
    //                 where: {
    //                     accountId: parseInt(_accountId, 10),
    //                 },
    //             });
    //         }
    //     } else {
    //         let whereCondition: Record<string, any> = {};
    //         const tagList: Array<string> = _tagListStr?.split(",").map((tag) => tag.trim()) || [];
    //         if (tagList.length) {
    //             whereCondition = {
    //                 [Op.or]: tagList.map((tag) => {
    //                     return { dbmTag: tag };
    //                 }),
    //             };
    //         }
    //         routesCount = await this.tripNodeRepository.countRoutes({
    //             where: whereCondition,
    //         });
    //     }
    //     return { status: 200, data: { routesCount: Math.ceil(routesCount) } };
    // }

    // async deleteRoutesByFilters(filterFormData: FilterForm, driverId: number): Promise<Record<string, any>> {
    //     let whereCondition: Record<string, any> = {};
    //     const filterEntries: Array<any> = Object.entries(filterFormData);
    //     const filterConditions: Array<any> = filterEntries.map(([filterKey, filterValue]: [string, any]) => {
    //         if (filterKey === "departureTime") {
    //             const { start, end } = filterValue;
    //             if (start && end) {
    //                 return {
    //                     [filterKey]: {
    //                         [Op.gte]: start,
    //                         [Op.lte]: end,
    //                     },
    //                 };
    //             } else {
    //                 return;
    //             }
    //         }
    //         if (filterValue) {
    //             return { [filterKey]: filterValue };
    //         } else {
    //             return;
    //         }
    //     }).filter(Boolean);
    //     if (driverId !== undefined && driverId) {
    //         filterConditions.push({ driverId: driverId });
    //     }
    //     whereCondition = { [Op.and]: filterConditions };
    //     const deletedRouteCount: number = await this.tripNodeRepository.deleteRoute({
    //         where: whereCondition,
    //     });
    //     if (deletedRouteCount) {
    //         return { status: 200, data: { message: "Driver Route(s) Deleted Successfully" } };
    //     } else {
    //         throw new CustomError("No driver route exists by these filters", 404);
    //     }
    // }

    // async listLogFileNames(fileGroupName: string, _fileMimeType: string): Promise<Record<string, any>> {
    //     return fsPromises.readdir(path.resolve(__dirname, "../", "util", "logs")).then((files) => {
    //         const filesList = files.filter((file) =>
    //             // path.extname(file) === fileMimeType &&
    //             // path.basename(file).includes(fileGroupName));
    //             fileGroupName.split(",").some(group => path.basename(file).includes(group)))
    //         if (filesList.length) {
    //             return {status: 200, data: {fileNameList: filesList}};
    //         } else {
    //             return {status: 404, data: {message: "No logs available"}};
    //         }
    //     }).catch((error: any) => {
    //         return {status: 400, data: {message: error.message}};
    //     });
    // }

    // async deleteLogByName(fileName: string): Promise<Record<string, any>> {
    //     return fsPromises.unlink(path.resolve(__dirname, "../", "util", "logs", `${fileName}`)).then(() => {
    //         return {status: 200, data: {message: "Log deleted successfully"}};
    //     }).catch(() => {
    //         throw new CustomError("File not found", 404);
    //     });
    // }

    // async downloadLogFiles(fileName: string, fileGroupName: string, _fileMimeType: string): Promise<Record<string, any>> {

    //     return fsPromises.readdir(path.resolve(__dirname, "../", "util", "logs")).then((files: string[]) => {
    //         let filesList: string[];

    //         if (fileName === "allFiles") {
    //             filesList = files.filter((file) =>
    //                 // path.extname(file) === fileMimeType &&
    //                 fileGroupName.split(",").some(group => path.basename(file).includes(group)));
    //             // path.basename(file).includes(fileGroupName));
    //         } else {
    //             filesList = files.filter((file) =>
    //                 // path.extname(file) === fileMimeType &&
    //                 path.basename(file) === fileName);
    //         }
    //         if (filesList.length === 0) {
    //             return {status: 404, data: {message: "No file Found"}};
    //         }

    //         const zip: Archiver = archiver("zip");
    //         filesList.forEach(async (file: string) => {
    //             const filePath: string = path.resolve(__dirname, "../", "util", "logs", `${file}`);
    //             zip.append(createReadStream(filePath), {name: file});
    //         });

    //         return {status: 200, data: {zip: zip}};
    //     });
    // }

    // async transitImportRoutes(fileToImport: Express.Multer.File, scheduledWeekdays: string, scheduledStartDate: string, scheduledEndDate: string, accountId: number | undefined, sessionToken: string): Promise<Record<string, any>> {

    //     // find session and get user id, account id as this will be used if a user is logged in as admin it
    //     //  will have a commercial/transit account id to associate that route to.
    //     const session: SessionDto | null = await this.sessionRepository.findSession({
    //         where: {
    //             sessionToken: sessionToken,
    //         },
    //         include: [
    //             {
    //                 association: "user",
    //                 required: true,
    //                 attributes: ["email", "userId", "accountId"],
    //                 include: [
    //                     {
    //                         association: "role",
    //                         required: true,
    //                         attributes: ["roleType"]
    //                     },
    //                 ],
    //             },
    //         ],
    //     });
    //     // If user was not logged in at all. How he managed to bypass auth middleware.
    //     if (!session) {
    //         throw new CustomError("Session not found", 404);
    //     }
    //     // if a user role is admin, then get the selected user account id
    //     if (session.user?.role?.roleType !== "Admin") {
    //         accountId = session.user?.accountId;
    //     } else if (!accountId) { // else if a role was not admin and accountId not provided still throw error to provide id
    //         throw new CustomError("Transit/Commercial account id not provided", 409);
    //     }
    //     // if
    //     const userTZ: UserDto | null = await this.userRepository.findUser({
    //         where: {
    //             accountId: accountId
    //         },
    //         attributes: ["timeZone"]
    //     });

    //     // validate file header (columns)
    //     if (!isValidFileHeader(fileToImport.buffer, ["Route Name", "Origin Node Id", "Destination Node Id", "Arrival Time", "Departure Time", "Route Resource Id", "Route Template Id", "Database Management Tag"])) {
    //         throw new CustomError("Invalid column name or length", 422);
    //     }

    //     // read data from file and store in an initial data structure it is the same as Excel file but in memory
    //     const routeTransitMetaData: Array<Record<string, any>> = await prepareBatchTransitImportData(fileToImport.buffer, ["routeName", "originNodeId", "destinationNodeId", "arrivalTime", "departureTime", "outbResourceId", "routeTemplateId", "databaseManagementTag"]);

    //     // now group routes by the same name it will return a Map having routeName keys
    //     const routeTransitMetaDataGrouped: Record<string, any> = await this.prepareTransitRouteMetaBatchData(routeTransitMetaData, scheduledWeekdays, scheduledStartDate, scheduledEndDate, accountId!, userTZ?.timeZone ?? "America/Los_Angeles");

    //     // check for different assertions and conditions to check on data
    //     const assertedRouteTransitMetaDataGrouped: Record<string, any> = await this.assertRouteMetaTransitGroupData(routeTransitMetaDataGrouped);

    //     // if all ok at end, prepare final data structure according to schema of a database
    //     const finalTransitRoutesToImport: Array<Record<string, any>> = await this.prepareFinalTransitRouteGroupToImport(Object.values(assertedRouteTransitMetaDataGrouped));

    //     if (!(await importRoutes(finalTransitRoutesToImport))) {
    //         throw new CustomError("Transit route import failed", 500)
    //     }

    //     return {status: 200, data: {message: "Transit route import completed"}};
    // }

    // async prepareTransitRouteMetaBatchData(routeTransitMetaData: Array<Record<string, any>>, scheduledWeekdays: string, scheduledStartDate: string, scheduledEndDate: string, accountId: number, timeZone: string): Promise<any> {
    //     try {
    //         // get a list of all dates the match to days between timeframe
    //         const activeDates: Array<string> = getActiveDateList(scheduledWeekdays, scheduledStartDate, scheduledEndDate);

    //         // to store grouped data of routes
    //         const routeTransitMetaDataGrouped: Record<string, any> = {};

    //         // get all route templates from db at once
    //         const routeTemplates: Map<number, any> = new Map<number, any>();
    //         const routeResources: Map<number, any> = new Map<number, any>();
    //         await Promise.all((await this.routeTemplateRepository.findRouteTemplates({
    //             where: {
    //                 routeTemplateId: {
    //                     [Op.in]: [...new Set((await Promise.all(routeTransitMetaData.map(async (routeTransitMeta: Record<string, any>) => {
    //                         return routeTransitMeta.routeTemplateId
    //                     }))).filter((value) => {
    //                         return value
    //                     }))]
    //                 }
    //             }
    //         })).map(async (routeTemplate: RouteTemplateDto) => {
    //             routeTemplates.set(routeTemplate.routeTemplateId, {
    //                 defMaxWait: routeTemplate.defMaxWait,
    //                 defCapacity: routeTemplate.defCapacity,
    //                 fixedRoute: routeTemplate.fixedRoute
    //             })
    //         }));

    //         // get all resources from database at once
    //         await Promise.all((await this.routeResourceRepository.findRouteResources({
    //             where: {
    //                 routeResourceId: {
    //                     [Op.in]: [...new Set((await Promise.all(routeTransitMetaData.map(async (routeTransitMeta: Record<string, any>) => {
    //                         return routeTransitMeta.outbResourceId;
    //                     }))).filter((value) => {
    //                         return value
    //                     }))]
    //                 }
    //             }
    //         })).map(async (routeResource: RouteResourceDto) => {
    //             routeResources.set(routeResource.routeResourceId, {
    //                 defMaxWait: routeResource.defMaxWait,
    //                 defCapacity: routeResource.defCapacity
    //             });
    //         }));

    //         // if there is more than one date, then one route will be N times when N is length of dates list
    //         let key: any;
    //         //iterate through all dates
    //         await Promise.all(activeDates.map(async (_activeDate: string, i: number) => {
    //             // changing active date variable by reference for current route,
    //             // that's why saving it to restore later at the end of each route
    //             const oldActiveDateTime: string = activeDates[i];

    //             // iterate through all routes
    //             await Promise.all(routeTransitMetaData.map(async (routeMeta: Record<string, any>) => {

    //                 // get last arrival date and first departure date by concatenating time and dates
    //                 let arrivalDateTime: Moment | null = !routeMeta.arrivalTime.trim() ? null : moment.tz(activeDates[i].concat(" ").concat(routeMeta.arrivalTime.trim()), "YYYY-MM-DD HH:mm", timeZone).utc();
    //                 let departureDateTime: Moment | null = !routeMeta.departureTime.trim() ? null : moment.tz(activeDates[i].concat(" ").concat(routeMeta.departureTime.trim()), "YYYY-MM-DD HH:mm", timeZone).utc();

    //                 // if arrival time is not null, then take as a key of route
    //                 if (!arrivalDateTime) {
    //                     key = departureDateTime?.clone().toISOString();
    //                 }
    //                 // one route can repeat on multiple dates, so we add date index and key to it to make it unique
    //                 // check if this key is not in grouped data then add it set data structure for route and first route node
    //                 // if we don't get route resource or rute template we set it to null and remove that route in assertion later
    //                 if (!Object.keys(routeTransitMetaDataGrouped).includes(routeMeta.routeName.concat(i).concat(key))) {
    //                     routeTransitMetaDataGrouped[routeMeta.routeName.concat(i).concat(key)] = {
    //                         originNodeId: null,
    //                         destinationNodeId: null,
    //                         departureTime: departureDateTime,
    //                         capacity: routeTemplates.get(parseInt(routeMeta.routeTemplateId as string, 10) as number)?.defCapacity ?? null,
    //                         maxWait: routeTemplates.get(parseInt(routeMeta.routeTemplateId as string, 10) as number)?.defMaxWait ?? null,
    //                         // status: "NEW",
    //                         // driverId: routeMeta.driverId,
    //                         dbmTag: routeMeta.databaseManagementTag,
    //                         routeName: routeMeta.routeName,
    //                         // intermediateNodesList: null,
    //                         fixedRoute: routeTemplates.get(parseInt(routeMeta.routeTemplateId as string, 10) as number) ? routeTemplates.get(parseInt(routeMeta.routeTemplateId as string, 10) as number).fixedRoute : true,
    //                         routeTemplateId: routeTemplates.get(parseInt(routeMeta.routeTemplateId as string, 10) as number) ? parseInt(routeMeta.routeTemplateId as string, 10) as number : null,
    //                         departureFlexibility: 0,
    //                         accountId: accountId,
    //                         routeNodes: {initial: [], final: []}
    //                     };

    //                     routeTransitMetaDataGrouped[routeMeta.routeName.concat(i).concat(key)].routeNodes.initial.push({
    //                         originNodeId: parseInt(routeMeta.originNodeId, 10),
    //                         destinationNodeId: parseInt(routeMeta.destinationNodeId, 10),
    //                         arrivalTime: arrivalDateTime,
    //                         departureTime: departureDateTime,
    //                         outbResourceId: routeResources.has(parseInt(routeMeta.outbResourceId as string, 10) as number) ? parseInt(routeMeta.outbResourceId as string, 10) as number : null,
    //                         capacity: routeResources.has(parseInt(routeMeta.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routeMeta.outbResourceId as string, 10) as number).defCapacity : routeTransitMetaDataGrouped[routeMeta.routeName.concat(i).concat(key)].capacity,
    //                         maxWait: routeResources.has(parseInt(routeMeta.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routeMeta.outbResourceId as string, 10) as number).defMaxWait : routeTransitMetaDataGrouped[routeMeta.routeName.concat(i).concat(key)].maxWait
    //                     });
    //                 } else { // else if key is already in grouped data, then start adding nodes
    //                     // get departure time of the last node inserted.
    //                     // we will use it to get arrival time of the next node
    //                     let previousDepartureDateTime: any = routeTransitMetaDataGrouped[routeMeta.routeName.concat(i).concat(key)].routeNodes.initial.slice(-1)[0].departureTime;

    //                     // in this case,
    //                     // I handled what if previousDepartureDateTime was such that adding duration to it
    //                     // causes next day
    //                     // it will handle it
    //                     if (previousDepartureDateTime > arrivalDateTime!) {
    //                         while (previousDepartureDateTime > arrivalDateTime!) {
    //                             arrivalDateTime = arrivalDateTime!.clone().add(1, "days");
    //                         }
    //                         // also modify active dates time
    //                         activeDates[i] = arrivalDateTime!.clone().format("YYYY-MM-DD");
    //                     }
    //                     // same as above
    //                     if (arrivalDateTime && departureDateTime && arrivalDateTime > departureDateTime) {
    //                         while (arrivalDateTime > departureDateTime) {
    //                             departureDateTime = departureDateTime.clone().add(1, "days");
    //                         }
    //                         activeDates[i] = departureDateTime.clone().format("YYYY-MM-DD");
    //                     }

    //                     // add route Node
    //                     routeTransitMetaDataGrouped[routeMeta.routeName.concat(i).concat(key)].routeNodes.initial.push({
    //                         originNodeId: parseInt(routeMeta.originNodeId, 10),
    //                         destinationNodeId: routeMeta.destinationNodeId ? parseInt(routeMeta.destinationNodeId, 10) : null,
    //                         arrivalTime: arrivalDateTime,
    //                         departureTime: departureDateTime,
    //                         outbResourceId: routeResources.has(parseInt(routeMeta.outbResourceId as string, 10) as number) ? parseInt(routeMeta.outbResourceId as string, 10) as number : null,
    //                         capacity: routeResources.has(parseInt(routeMeta.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routeMeta.outbResourceId as string, 10) as number).defCapacity : routeTransitMetaDataGrouped[routeMeta.routeName.concat(i).concat(key)].capacity,
    //                         maxWait: routeResources.has(parseInt(routeMeta.outbResourceId as string, 10) as number) ? routeResources.get(parseInt(routeMeta.outbResourceId as string, 10) as number).defMaxWait : routeTransitMetaDataGrouped[routeMeta.routeName.concat(i).concat(key)].maxWait
    //                     });

    //                     // if we do not have departure time means it was last node so reset the active date in a list to old active date
    //                     if (!departureDateTime) {
    //                         activeDates[i] = oldActiveDateTime;
    //                     }
    //                 }
    //             }));
    //         }));

    //         return routeTransitMetaDataGrouped;
    //     } catch (error: any) {
    //     }
    // }

    // async assertRouteMetaTransitGroupData(routeMetaTransitGroups: Record<string, any>): Promise<Record<string, any>> {
    //     // which routes to delete if assertion fails
    //     const keysToDelete: Array<string> = [];

    //     // list of failed routes and reason to store in file later
    //     const failedRoutes: Array<Record<string, any>> = [];

    //     // loop through all routes
    //     for (let routeName in routeMetaTransitGroups) {

    //         // assert if all nodes have valid route_resource
    //         // if (!(routeMetaTransitGroups[routeName].routeNodes.initial.every((routeNode: Record<string, any>) => { return routeNode.outbResourceId }))) {
    //         //     failedRoutes.push({ failedRouteName: routeName, error: "Invalid route resource Id(s)" });
    //         //     keysToDelete.push(routeName);
    //         // } else {
    //         // assert if route template id is present adn not null as it is needed
    //         if (!routeMetaTransitGroups[routeName].routeTemplateId) {
    //             failedRoutes.push({failedRouteName: routeName, error: "Invalid route template"});
    //             keysToDelete.push(routeName);
    //         } else {
    //             // Set of all nodes in a route
    //             const distinctNodes: Set<number> = new Set<number>();
    //             // loop through all routes and add in a distinct set.
    //             await Promise.all(routeMetaTransitGroups[routeName].routeNodes.initial.map(async (routeNode: Record<string, any>) => {
    //                 routeNode.originNodeId ? distinctNodes.add(routeNode.originNodeId) : undefined;
    //                 routeNode.destinationNodeId ? distinctNodes.add(routeNode.destinationNodeId) : undefined;
    //             }));

    //             // get origin/destination nodes that are distinct, ideally only first origin,
    //             // and the last destination node is distinct and 1-1
    //             let distinctOriginDestinationRouteNodesId: Record<string, any> = extractOrigDestNodeId(routeMetaTransitGroups[routeName].routeNodes.initial.slice(0, -1));

    //             // check if origin/dest nodes are not null and the destination node is equal to the last node of route
    //             if (distinctOriginDestinationRouteNodesId.originNodeId && distinctOriginDestinationRouteNodesId.destinationNodeId &&
    //                 // distinctOriginDestinationRouteNodesId.originNodeIdDistinctOriginDestinationRouteNodesId.destinationNodeId === routeMetaTransitGroups[routeName].routeNodes.initial[routeMetaTransitGroups[routeName].routeNodes.initial.length - 1].originNode
    //                 distinctOriginDestinationRouteNodesId.destinationNodeId === routeMetaTransitGroups[routeName].routeNodes.initial.slice(-1)[0].originNodeId) {

    //                 // now check if all node ids are in a system if any node id is wrong,
    //                 // then the length of distinct nodes and system nodes will not mach
    //                 // also in import file for a particular route
    //                 // the distinct node length will be the same as rows in file
    //                 if ((await this.nodeRepository.findNodes({where: {nodeId: [...distinctNodes]}})).length === distinctNodes.size && distinctNodes.size == routeMetaTransitGroups[routeName].routeNodes.initial.length) {

    //                     // if assertion checks out, then set origin and destination node
    //                     routeMetaTransitGroups[routeName].originNodeId = distinctOriginDestinationRouteNodesId.originNodeId;
    //                     routeMetaTransitGroups[routeName].destinationNodeId = distinctOriginDestinationRouteNodesId.destinationNodeId;

    //                     // if (await this.driverRepository.findDriverByPK(parseInt(routeMetaTransitGroups[routeName].driverId, 10))) {
    //                     // now sort all nodes by arrival destination time
    //                     routeMetaTransitGroups[routeName].routeNodes.initial = sortRouteNodeListByNodeStop(routeMetaTransitGroups[routeName].routeNodes.initial, distinctOriginDestinationRouteNodesId.originNodeId);

    //                     // now check,
    //                     // if transit stop continuity is as expected,
    //                     // i.e., dest of first is an origin of second and so on
    //                     if (!isRoutesDateSorted(routeMetaTransitGroups[routeName].routeNodes.initial)) {
    //                         failedRoutes.push({
    //                             failedRouteName: routeName,
    //                             error: "Route Dates not sorted. Route Nodes have invalid dates"
    //                         });
    //                         keysToDelete.push(routeName);
    //                     }
    //                     // } else {
    //                     //     failedRoutes.push({ failedRouteName: routeName, error: "Invalid driver Id" });
    //                     //     keysToDelete.push(routeName);
    //                     // }
    //                 } else {
    //                     failedRoutes.push({failedRouteName: routeName, error: "Invalid Node(s)"});
    //                     keysToDelete.push(routeName);
    //                 }
    //             } else {
    //                 failedRoutes.push({failedRouteName: routeName, error: "Invalid Origin Destination Node"});
    //                 keysToDelete.push(routeName);
    //             }
    //         }
    //         // }
    //     }

    //     // at end delete all failed asserted routes
    //     await Promise.all(keysToDelete.map((key: string) => {
    //         delete routeMetaTransitGroups[key];
    //     }));

    //     // store failed assertion routes to a log file
    //     try {
    //         if (failedRoutes.length) {
    //             const csvStringifier: ObjectCsvStringifier = createObjectCsvStringifier({
    //                 header: [
    //                     {id: "failedRouteName", title: "Failed Route Name"},
    //                     {id: "error", title: "Reason"},
    //                 ]
    //             });
    //             const csvContent: string = csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(failedRoutes);
    //             await fsPromises.writeFile(path.resolve(__dirname, "../", "util", "logs", `${new Date().toLocaleString().replace(/[/.,\s:]/g, "_")}_transit_driver_routes.csv`), csvContent, {encoding: "utf8"});
    //         }
    //     } catch (error: any) {
    //     }

    //     // return grouped asserted routes to the main method
    //     return routeMetaTransitGroups;
    // }

    // async prepareFinalTransitRouteGroupToImport(routeTransitMetaDataGroupedArray: any): Promise<any> {
    //     try {
    //         routeTransitMetaDataGroupedArray = (await Promise.all(routeTransitMetaDataGroupedArray.map(async (routeMeta: Record<string, any>) => {
    //             // let distinctOriginDestinationRouteNodesId: Record<string, any> = extractOrigDestNodeId(routeMeta.routeNodes.initial.slice(0, -1));

    //             // if (distinctOriginDestinationRouteNodesId.originNodeId && distinctOriginDestinationRouteNodesId.originNodeId
    //             // distinctOriginDestinationRouteNodesId.destinationNodeId &&
    //             //     distinctOriginDestinationRouteNodesId.originNodeId
    //             //     distinctOriginDestinationRouteNodesId.destinationNodeId === routeMeta.routeNodes.initial[routeMeta.routeNodes.initial.length - 1].originNode) {

    //             // routeMeta.routeNodes.initial = sortRouteNodeListByNodeStop(routeMeta.routeNodes.initial, distinctOriginDestinationRouteNodesId.originNodeId);

    //             // routeMeta.originNode = distinctOriginDestinationRouteNodesId.originNode;
    //             // routeMeta.destinationNode = distinctOriginDestinationRouteNodesId.originNodeId;
    //             // distinctOriginDestinationRouteNodesId.destinationNodeId;

    //             let departureTime: Moment = routeMeta.departureTime;

    //             routeMeta.departureTime = routeMeta.departureTime.clone().toISOString();

    //             let arrivalTime: Moment | null = null as any as Moment;

    //             let tempRouteNode: Record<string, any> = {
    //                 routeId: null,
    //                 outbResourceId: routeMeta.routeNodes.initial[0].outbResourceId,
    //                 nodeId: routeMeta.originNodeId,
    //                 arrivalTime: arrivalTime?.clone().toISOString() ?? null,
    //                 departureTime: departureTime.clone().toISOString(),
    //                 rank: 0,
    //                 capacity: routeMeta.routeNodes.initial[0].capacity,
    //                 maxWait: routeMeta.routeNodes.initial[0].maxWait,
    //                 capacityUsed: 0,
    //                 cumDistance: 0,
    //                 cumTime: 0,
    //                 status: "ORIGIN",
    //             };

    //             routeMeta.routeNodes.final.push(tempRouteNode);

    //             let cumTime: number = 0;
    //             let cumDistance: number = 0;

    //             for (let [index, rNode] of routeMeta.routeNodes.initial.slice(1).entries()) {
    //                 let routeOriginNode: NodeDto | null = await getNodeObjectByNodeId(routeMeta.routeNodes.initial[index].originNodeId);
    //                 let routeDestinationNode: NodeDto | null = await getNodeObjectByNodeId(rNode.originNodeId);

    //                 if (routeOriginNode !== null && routeDestinationNode !== null) {
    //                     let calculatedDistanceDurationBetweenNodes: Record<string, any> = await getDistanceDurationBetweenNodes({
    //                         longitude: routeOriginNode?.long,
    //                         latitude: routeOriginNode?.lat
    //                     }, {longitude: routeDestinationNode?.long, latitude: routeDestinationNode?.lat});

    //                     if (Object.values(calculatedDistanceDurationBetweenNodes).every((value) => value !== null)) {
    //                         if (!rNode.departureTime) {
    //                             cumTime += moment.duration(rNode.arrivalTime.diff(departureTime)).asMinutes();
    //                         } else {
    //                             cumTime += moment.duration(rNode.departureTime.diff(departureTime)).asMinutes();
    //                         }
    //                         departureTime = rNode.departureTime;

    //                         cumDistance += calculatedDistanceDurationBetweenNodes.distance;

    //                         if (
    //                             index == routeMeta.routeNodes.initial.length - 2
    //                         ) {
    //                             tempRouteNode = {
    //                                 routeId: null,
    //                                 outbResourceId: rNode.outbResourceId,
    //                                 nodeId: rNode.originNodeId,
    //                                 arrivalTime: rNode.arrivalTime.clone().toISOString(),
    //                                 departureTime: null,
    //                                 rank: index + 1,
    //                                 capacity: rNode.capacity,
    //                                 capacityUsed: 0,
    //                                 maxWait: rNode.maxWait,
    //                                 cumDistance: (cumDistance / 1609.344).toFixed(2),
    //                                 cumTime: cumTime.toFixed(2),
    //                                 status: "DESTINATION"
    //                             };
    //                         } else {
    //                             tempRouteNode = {
    //                                 routeId: null,
    //                                 outbResourceId: rNode.outbResourceId,
    //                                 nodeId: rNode.originNodeId,
    //                                 arrivalTime: rNode.arrivalTime.clone().toISOString(),
    //                                 maxWait: rNode.maxWait,
    //                                 departureTime: routeMeta.routeNodes.initial[index + 1].departureTime.clone().toISOString(),
    //                                 rank: index + 1,
    //                                 capacity: rNode.capacity,
    //                                 capacityUsed: 0,
    //                                 cumDistance: (cumDistance / 1609.344).toFixed(2),
    //                                 cumTime: cumTime.toFixed(2),
    //                                 status: "SCHEDULED"
    //                             };
    //                         }
    //                         routeMeta.routeNodes.final.push(tempRouteNode);
    //                     }
    //                 }
    //             }
    //             // }
    //             return routeMeta;
    //         }))).filter(Boolean);

    //         routeTransitMetaDataGroupedArray = routeTransitMetaDataGroupedArray.map((routeFinal: Record<string, any>) => {
    //             if (routeFinal.routeNodes.initial.length === routeFinal.routeNodes.final.length) {
    //                 return routeFinal;
    //             } else {
    //                 return;
    //             }
    //         }).filter(Boolean);

    //         return routeTransitMetaDataGroupedArray;
    //     } catch (error: any) {
    //     }
    // }

    // Display route between time frame
    // Takes
    // NodeId on which to search for intersecting routes.
    // Departure time.
    // Departure flexibility, Add to departure time to get a window
    // if we need partial routes (i.e., from searched node to destination for a route or from rank 0 to rank n)
    // async displayRoutesAtNodeBetweenTimeFrame(nodeId: number, departureDateTimeWindow: string, departureFlexibility: number, isPartial: number, timeLimit: number, sessionToken: string): Promise<Record<string, any>> {

    //     // Get time zone from sessionToken
    //     const session: SessionDto | null = await this.sessionRepository.findSession({
    //         where: {
    //             sessionToken: sessionToken,
    //         },
    //         include: [
    //             {
    //                 association: "user",
    //                 required: true,
    //                 attributes: ["timeZone"]
    //             },
    //         ],
    //     });

    //     // make a time window between departure
    //     let dateTimeStartWindow: string = moment.tz(departureDateTimeWindow, "YYYY-MM-DD HH:mm", session?.user?.timeZone ?? "America/Los_Angeles").clone().utc().toISOString();
    //     let dateTimeEndWindow: string = moment.tz(departureDateTimeWindow, "YYYY-MM-DD HH:mm", session?.user?.timeZone ?? "America/Los_Angeles").clone().add(departureFlexibility, "minutes").utc().toISOString();

    //     // we are getting all routes on the provided nodeId
    //     const routes: Array<RouteAssociatedNodeDto> | null = await getRoutesBetweenTimeFrame(dateTimeStartWindow, dateTimeEndWindow, [nodeId]);

    //     // If no route is found between time frame, then return error.
    //     if (!routes.length) {
    //         throw new CustomError("No Route found in on this node in given time window", 404);
    //     }

    //     // Data structure to hold arrival times of route arriving at a particular node.
    //     // It is an array of Records.
    //     // Where the key is nodeId (number) and
    //     // value is Array of Record contain routeId and arrivalTime of that route at this node,
    //     // it takes routeId and arrival time at that node.
    //     // For arriving route it can be any rank for that node.
    //     let nodePointIntersectingRouteArrivalTimes: Array<Record<number, Array<{
    //         routeId: number;
    //         arrivalTime: Date | string;
    //         routeInitialDepartureTime?: Date | string;
    //         routeName?: string;

    //     }>>> = [];

    //     // Iterate through all routes and get sections of route the need
    //     // either partial (from searched node to destination)
    //     // or complete from route origin (rank 0) to route destination (rank n)
    //     // we will store in routeDataPlainJSON
    //     let routeDataPlainJSON: Array<Record<string, any>> = (await Promise.all(routes.map(async (route: RouteAssociatedNodeDto) => {
    //         if (route.originNodeId == nodeId || route.destinationNodeId == nodeId) {
    //             return;
    //         }

    //         // Get rider origin rank for the particular route as searched nodeId will have different rank for different routes
    //         let riderOriginRank: number = Infinity;
    //         let originRankNodeCumulativeTime: number = Infinity;

    //         // find rider origin rank
    //         await Promise.all(route.routeNodes!.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //             if (routeNode.nodeId === nodeId) {
    //                 riderOriginRank = routeNode.rank ?? Infinity;
    //                 originRankNodeCumulativeTime = routeNode.cumTime ?? 0;
    //             }
    //         }));

    //         // Now we retime route if the origin node is potential.
    //         // It takes
    //         // route
    //         // origin rank
    //         // returns modified route with new arrival departure times at each route node
    //         route.routeNodes = await retimeRoute(route.routeNodes!, riderOriginRank)

    //         // Iterate through all routeNodes of route
    //         await Promise.all(route.routeNodes!.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //             // This is a cyclic field variable it doesn't add a time window of node to list
    //             if (routeNode.cumTime! - originRankNodeCumulativeTime > timeLimit) {
    //                 return;
    //             }
    //             // if rank of node is greater than the origin rank of that route, and we need a partial route
    //             if (routeNode.rank! >= riderOriginRank && isPartial == 0) {
    //                 // Find index in an array by nodeId in NPIRAT.
    //                 // If an element not found will return -1.
    //                 // Else will return index.

    //                 const nodeIdIndex = nodePointIntersectingRouteArrivalTimes.findIndex(record => record.hasOwnProperty(routeNode.nodeId));

    //                 // Get time record at that node for arriving route
    //                 const timeRecord = {
    //                     routeId: routeNode.routeId,
    //                     // arrivalTime: normalizeTimeZone((routeNode.arrivalTime ?? routeNode.departureTime!) as string),
    //                     arrivalTime: (routeNode.arrivalTime ?? routeNode.departureTime!) as string,
    //                     routeName: route.routeName,
    //                     // routeInitialDepartureTime: normalizeTimeZone((route.departureTime) as string)
    //                     routeInitialDepartureTime: normalizeTimeZone(route.departureTime as string, session?.user?.timeZone ?? "America/Los_Angeles")
    //                 };
    //                 // If that node id was not present, add it
    //                 if (nodeIdIndex === -1) {
    //                     nodePointIntersectingRouteArrivalTimes.push({[routeNode.nodeId]: [timeRecord]});
    //                 } else { // else get index and add it
    //                     nodePointIntersectingRouteArrivalTimes[nodeIdIndex][routeNode.nodeId].push(timeRecord);
    //                 }
    //                 // If we need a complete route above code block will not be executed
    //             } else if (routeNode.rank! <= riderOriginRank && isPartial == 1) {
    //                 // Find index in an array by nodeId in NPIRAT.
    //                 // If an element not found will return -1.
    //                 // Else will return index.
    //                 const nodeIdIndex = nodePointIntersectingRouteArrivalTimes.findIndex(record => record.hasOwnProperty(routeNode.nodeId));

    //                 // Get time record at that node for arriving route
    //                 const timeRecord = {
    //                     routeId: routeNode.routeId,
    //                     // arrivalTime: normalizeTimeZone((routeNode.arrivalTime ?? routeNode.departureTime!) as string),
    //                     arrivalTime: (routeNode.arrivalTime ?? routeNode.departureTime!) as string,
    //                     routeName: route.routeName,
    //                     // routeInitialDepartureTime: normalizeTimeZone((route.departureTime) as string)
    //                     routeInitialDepartureTime: normalizeTimeZone(route.departureTime as string, session?.user?.timeZone ?? "America/Los_Angeles")
    //                 };
    //                 // If that node id was not present, add it
    //                 if (nodeIdIndex === -1) {
    //                     nodePointIntersectingRouteArrivalTimes.push({[routeNode.nodeId]: [timeRecord]});
    //                 } else { // else get index and add it
    //                     nodePointIntersectingRouteArrivalTimes[nodeIdIndex][routeNode.nodeId].push(timeRecord);
    //                 }
    //                 // If we need a complete route above code block will not be executed
    //             } else if (isPartial == 2) {
    //                 // Find index in an array by nodeId in NPIRAT.
    //                 // If an element not found will return -1.
    //                 // Else will return index.
    //                 const nodeIdIndex = nodePointIntersectingRouteArrivalTimes.findIndex(record => record.hasOwnProperty(routeNode.nodeId));

    //                 // Get time record at that node for arriving route
    //                 const timeRecord = {
    //                     routeId: routeNode.routeId,
    //                     // arrivalTime: normalizeTimeZone((routeNode.arrivalTime ?? routeNode.departureTime!) as string)
    //                     arrivalTime: (routeNode.arrivalTime ?? routeNode.departureTime!) as string,
    //                     routeName: route.routeName,
    //                     routeInitialDepartureTime: normalizeTimeZone(route.departureTime as string, session?.user?.timeZone ?? "America/Los_Angeles")
    //                 };

    //                 // If that node id was not present, add it
    //                 if (nodeIdIndex === -1) {
    //                     nodePointIntersectingRouteArrivalTimes.push({[routeNode.nodeId]: [timeRecord]});
    //                 } else { // else get index and add it
    //                     nodePointIntersectingRouteArrivalTimes[nodeIdIndex][routeNode.nodeId].push(timeRecord);
    //                 }
    //             }
    //         }));

    //         // Now we get long lat values of that particular route
    //         // It takes
    //         // route id
    //         // originNodeId -> if it is a partial route then give the node id which user is searching else give origin node of route.
    //         // destinationNodeId -> either the last node of route or where the destination was found.
    //         // In this case, it is the last node.
    //         // Then we give node id if the route was complete else infinity
    //         let osrmRoute: Array<[number, number]> = await getOptionOsrmRouteSection(route.routeId, isPartial == 0 ? nodeId : route.originNodeId, isPartial == 1 ? nodeId : route.destinationNodeId, isPartial == 2 ? nodeId : Infinity);

    //         // this is not included
    //         // let driverRouteNodesHavingOSRMRoute: Array<NodeDto> = [];
    //         // let searchNodeRank: number = Infinity;
    //         // await Promise.all(route.routeNodes!.map(async
    //         // (routeNode: RouteNodeAssociatedRouteDto) => {
    //         //     if (routeNode.nodeId === nodeId) {
    //         //         searchNodeRank = routeNode.rank!
    //         //     }
    //         // }));
    //         // route.routeNodes!.forEach((routeNode: RouteNodeAssociatedRouteDto) => {
    //         //     if (routeNode.rank! === searchNodeRank) {
    //         //         driverRouteNodesHavingOSRMRoute.push(routeNode.node!);
    //         //     } else if (["SCHEDULED", "ORIGIN", "DESTINATION"].includes(routeNode.status!.trim())) {
    //         //         if (isPartial && routeNode.rank! > searchNodeRank) {
    //         //             driverRouteNodesHavingOSRMRoute.push(routeNode.node!);
    //         //         } else if (!isPartial) {
    //         //             driverRouteNodesHavingOSRMRoute.push(routeNode.node!);
    //         //         }
    //         //     }
    //         // });
    //         // let tmpOsrmRouteArray: Array<any> = new Array<any>(driverRouteNodesHavingOSRMRoute.length - 1);
    //         // await Promise.all(driverRouteNodesHavingOSRMRoute!.slice(0, -1).map(async (routeNode: NodeDto, k: number) => {
    //         //     let nodePointA: NodeDto = driverRouteNodesHavingOSRMRoute![k];
    //         //     let nodePointB: NodeDto = driverRouteNodesHavingOSRMRoute![k + 1];
    //         //     const routeInfo: Record<string, any> = await getRouteDetailsByOSRM({ longitude: nodePointA.long!, latitude: nodePointA.lat! }, { longitude: nodePointB.long!, latitude: nodePointB.lat! });
    //         //     tmpOsrmRouteArray[k] = routeInfo.routes[0].geometry.coordinates;
    //         // }));
    //         // for (let i = 0; i < route.routeNodes!.length - 1; ++i) {
    //         //     osrmRoute = osrmRoute.concat(!tmpOsrmRouteArray[i] ? [] : tmpOsrmRouteArray[i]);
    //         // }
    //         // end isn't included

    //         // Once we have osrm options, return modified route and generated osrm route.
    //         return {
    //             ...route,
    //             osrmRoute: osrmRoute,
    //         };
    //     }))).filter(Boolean) as Array<Record<string, any>>;


    //     // Once we have our route data with osrm route,
    //     // we will Iterate through each and remove the node which we were searching as we will include it separately and only once
    //     routeDataPlainJSON = await Promise.all(routeDataPlainJSON.map(async (routeOsrm: Record<string, any>) => {

    //         // get rank of searched node in that particular route
    //         let searchNodeRank: number = Infinity;
    //         let originRankNodeCumulativeTime: number = Infinity;

    //         await Promise.all(routeOsrm.routeNodes!.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //             if (routeNode.nodeId === nodeId) {
    //                 searchNodeRank = routeNode.rank!
    //                 originRankNodeCumulativeTime = routeNode.cumTime ?? 0;
    //             }
    //         }));

    //         // Once we have got the node rank, we will filter it with all nodes less than that rank. But also get arrival time at that node and save it with that route
    //         let arrivalTimeAtNode: string = "";
    //         // Filter the routeNodes list.
    //         routeOsrm.routeNodes = routeOsrm.routeNodes!.filter((routeNode: RouteNodeAssociatedRouteDto) => {
    //             // if node id matched get arrival time
    //             if (routeNode.nodeId === nodeId) {
    //                 // arrivalTimeAtNode = moment(routeNode.arrivalTime, "YYYY-MM-DD HH:mm").utcOffset(0, true).format("YYYY-MM-DD HH:mm");
    //                 // arrivalTimeAtNode = moment.utc(routeNode.arrivalTime).toISOString()
    //                 arrivalTimeAtNode = (routeNode.arrivalTime ?? routeNode.departureTime) as string
    //             }
    //             // return only those that have rank greater or equal than searched node rank.
    //             // and in the case of cyclic time, they have timeLimit less than delta(current, origin) time
    //             return (isPartial == 0 ? routeNode.rank! >= searchNodeRank : isPartial == 1 ? routeNode.rank! <= searchNodeRank : true) && (routeNode.cumTime! - originRankNodeCumulativeTime <= timeLimit)
    //         });
    //         routeOsrm.arrivalTimeAtNode = arrivalTimeAtNode
    //         return routeOsrm;
    //     }));

    //     // The node point on which we did our search between time frame gets its data too
    //     const nodeToSearch: NodeDto | null = await this.nodeRepository.findNodeByPK(nodeId);

    //     // This is just normalizing dates according to time zone values and converting it to user-readable date string
    //     await Promise.all(routeDataPlainJSON.map(async (route: Record<string, any>) => {
    //         route.departureTime = route.departureTime ? normalizeTimeZone(route.departureTime, session?.user?.timeZone ?? "America/Los_Angeles") : route.departureTime;
    //         route.arrivalTimeAtNode = route.arrivalTimeAtNode ? normalizeTimeZone(route.arrivalTimeAtNode, session?.user?.timeZone ?? "America/Los_Angeles") : route.arrivalTimeAtNode;
    //         await Promise.all(route.routeNodes.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //             routeNode.arrivalTime = routeNode.arrivalTime ? normalizeTimeZone(routeNode.arrivalTime as string, session?.user?.timeZone ?? "America/Los_Angeles") : routeNode.arrivalTime;
    //             routeNode.departureTime = routeNode.departureTime ? normalizeTimeZone(routeNode.departureTime as string, session?.user?.timeZone ?? "America/Los_Angeles") : routeNode.departureTime;
    //         }));
    //     }));

    //     // For all intersecting arrival times,
    //     // this is just normalizing dates according to time zone values and converting it to user-readable date string.
    //     await Promise.all(nodePointIntersectingRouteArrivalTimes.map(async (intersectingArrivalTime: Record<string, any>) => {
    //         Object.entries(intersectingArrivalTime).forEach(([, nodePointValue]) => {
    //             nodePointValue.forEach((intersectingData: Record<string, any>) => {
    //                 intersectingData.arrivalTime = intersectingData.arrivalTime ? normalizeTimeZone(intersectingData.arrivalTime, session?.user?.timeZone ?? "America/Los_Angeles") : intersectingData.arrivalTime;
    //                 intersectingData.routeIntialDepartureTime = intersectingData.routeIntialDepartureTime ? normalizeTimeZone(intersectingData.routeIntialDepartureTime, session?.user?.timeZone ?? "America/Los_Angeles") : intersectingData.routeIntialDepartureTime;
    //             });
    //         });
    //     }));


    //     return {
    //         status: 200, data: {
    //             routeData: routeDataPlainJSON, searchedNode: nodeToSearch,
    //             nodeDepartureDateTimeWindow: departureDateTimeWindow,
    //             nodeDepartureFlexibility: departureFlexibility,
    //             nodePointIntersectingRouteArrivalTimes: nodePointIntersectingRouteArrivalTimes,
    //             totalRoutes: routeDataPlainJSON.length
    //         }
    //     };
    // }

    // async displayRouteById(routeId: number): Promise<any> {
    //     const route: RouteAssociatedNodeDto | null = await new TripNodeRepository().findRoute({
    //         where: {
    //             routeId: routeId,
    //         },
    //         include: [
    //             {association: "originNode"},
    //             {association: "destinationNode"},
    //             {
    //                 association: "routeNodes",
    //                 required: true,
    //                 include: [{association: "routeNode"}],
    //             },
    //         ],
    //         order: [["routeNodes", "rank", "ASC"]],
    //     });

    //     if (!route) {
    //         throw new CustomError("No Driver Route Found", 404);
    //     }

    //     route.routeNodes = route.routeNodes?.slice(1, -1);

    //     let osrmRoute: Array<[number, number]> = await getOptionOsrmRouteSection(routeId, route.originNodeId, route.destinationNodeId);

    //     // let tmpOsrmRouteArray: Array<any> = new Array<any>(route.routeNodes!.length - 1);
    //     // let routeNodesHavingOSRMRoute: Array<NodeDto> = [];

    //     // route.routeNodes!.forEach((routeNode: RouteNodeAssociatedRouteDto) => {
    //     //     if (["SCHEDULED", "ORIGIN", "DESTINATION"].includes(routeNode.status!.trim())) {
    //     //         routeNodesHavingOSRMRoute.push(routeNode.node!);
    //     //     }
    //     // });

    //     // await Promise.all(routeNodesHavingOSRMRoute!.slice(0, -1).map(async (routeNode: NodeDto, k: number) => {
    //     //     let nodePointA: NodeDto = routeNodesHavingOSRMRoute![k];
    //     //     let nodePointB: NodeDto = routeNodesHavingOSRMRoute![k + 1];

    //     //     const routeInfo: Record<string, any> = await getRouteDetailsByOSRM({ longitude: nodePointA.long!, latitude: nodePointA.lat! }, { longitude: nodePointB.long!, latitude: nodePointB.lat! });
    //     //     tmpOsrmRouteArray[k] = routeInfo.routes[0].geometry.coordinates;
    //     // }));

    //     // for (let i = 0; i < route.routeNodes!.length - 1; ++i) {
    //     //     osrmRoute = osrmRoute.concat(!tmpOsrmRouteArray[i] ? [] : tmpOsrmRouteArray[i]);
    //     // }

    //     return {status: 200, data: {routeData: {...route, osrmRoute: osrmRoute}}};
    // }

    // //Main module to schedule rider requested route.
    // In case of web only route options will be provided
    // route options contain primary, secondary and tertiary route id, starting and ending node.
    // It also contains rider route id (only in case of web)
    // in case of mobile side.
    // Search Meta will also be provided.
    // Such that it contains origin and destination address, departure time and time flexibility
    // async scheduleSelectedRoute(routeOptions: RouteOption, searchMeta: SearchMeta | undefined, sessionToken: string | undefined, transaction: Transaction): Promise<any> {

    //     // Also, a boolean to check at an end if any error occurred.
    //     let transactionError: boolean = false;

    //     // In the case of web from rider route check if rider route id provided is valid and is available.
    //     let riderRoute: RiderRouteDto | null;
    //     if (routeOptions.riderRouteId) {
    //         riderRoute = await this.riderRouteRepository.findRiderRouteByPK(routeOptions.riderRouteId!, ["rrouteId", "status"]);

    //         // check if rider route available
    //         if (riderRoute === null) {
    //             throw new CustomError("Invalid Rider Route request", 400);
    //         }
    //         // Also check if rider route is not already scheduled.
    //         if (riderRoute!.status === "SCHEDULED") {
    //             throw new CustomError("Requested route is already scheduled", 400);
    //         }

    //         //  In the case of iOS side or mobile side request, we need to create entry in rider routes first.
    //     } else {
    //         // In case of mobile request, we did not get any patron id,
    //         // so we will retrieve patron id from session token.
    //         // We also take time zone for time
    //         const session: SessionDto | null = await this.sessionRepository.findSession({
    //             where: {
    //                 sessionToken: sessionToken,
    //             },
    //             include: [
    //                 {
    //                     association: "user",
    //                     required: true,
    //                     attributes: ["timeZone"],
    //                     include: [
    //                         {
    //                             association: "account",
    //                             required: true,
    //                             attributes: ["patronAccountId"],
    //                             where: {
    //                                 patronAccountId: {
    //                                     [Op.not]: null
    //                                 }
    //                             }
    //                         },
    //                     ],
    //                 },
    //             ],
    //         });

    //         // If we did not get any user or patron account against session token, then session is invalid.
    //         // User either don't have an account or don't have a patron account type
    //         if (!session) {
    //             throw new CustomError("Invalid request", 400);
    //         }
    //         // Now prepare the data for rider route to create
    //         let riderRouteToCreate: Record<string, any> | null = await prepareRiderRoute({
    //             patronAccountId: session.user?.account?.patronAccountId,
    //             originCoordinates: searchMeta!.originCoordinates,
    //             destinationCoordinates: searchMeta!.destinationCoordinates,
    //             timeFlexibility: searchMeta!.timeFlexibility,
    //             departureTime: searchMeta!.departureTime,
    //         }, session.user?.timeZone ?? "America/Los_Angeles", "YYYY-MM-DD HH:mm", true);

    //         // If rider route to create is null, then either origin/destination search address is wrong
    //         if (riderRouteToCreate === null) {
    //             throw new CustomError("Invalid requested route.", 400);
    //         }

    //         // Adding this part to handle backup node search. In case a backup node is used it will be included in route option, so we will use it for making new route in case of iOS request.
    //         riderRouteToCreate.originNodeId = routeOptions.primary!.originNode;
    //         riderRouteToCreate.destinationNodeId = routeOptions.tertiary?.destinationNode || routeOptions.secondary?.destinationNode || routeOptions.primary!.destinationNode;


    //         // Now we will first check
    //         // if any route
    //         // having same origin and destination node and the same departure time for the same user exists already.
    //         const checkRiderRoute: Array<RiderRouteDto> = await this.riderRouteRepository.findRiderRoutes({
    //             where: {
    //                 patronAccountId: riderRouteToCreate.patronAccountId,
    //                 originNodeId: riderRouteToCreate.originNodeId,
    //                 destinationNodeId: riderRouteToCreate.destinationNodeId,
    //                 departureTime: {
    //                     [Op.between]: [
    //                         moment.utc(riderRouteToCreate.departureTime).clone().subtract(5, 'minutes').toISOString(),
    //                         moment.utc(riderRouteToCreate.departureTime).clone().add(5, 'minutes').toISOString()
    //                     ]
    //                 },
    //                 status: {
    //                     [Op.in]: ["SCHEDULED", "PENDING"]
    //                 }
    //             },
    //             attributes: ["rrouteId", "status"]
    //         });

    //         if (checkRiderRoute.length) {
    //             // If any scheduled route exists, we can't schedule it again for the same patron and node ids.
    //             if (checkRiderRoute.some((riderRoute: RiderRouteDto) => {
    //                 return riderRoute.status === "SCHEDULED";
    //             })) {
    //                 throw new CustomError("Route already scheduled against rider within ±5 minute(s) of departure time", 400);
    //             }
    //             riderRoute = checkRiderRoute[0];
    //         } else {
    //             // If all good, then we can first set status to request and tag to mobile search.
    //             // riderRouteToCreate.status = "REQUESTED";    // I think this will be removed
    //             riderRouteToCreate.dbmTag = "Mobile Search";
    //             // create rider route
    //             riderRoute = await this.riderRouteRepository.createRiderRoute(riderRouteToCreate, {}, transaction);
    //         }
    //     }

    //     // Something unexpected happened in the above code segment.
    //     if (riderRoute === null) {
    //         throw new CustomError("Unable to schedule route", 500);
    //     }

    //     // Now we get route ids for primary, secondary or tertiary (if available)
    //     let routeIdList: Array<number> = [routeOptions.primary?.drouteId!];
    //     if (routeOptions.secondary) {
    //         routeIdList.push(routeOptions.secondary.drouteId)
    //         if (routeOptions.tertiary) {
    //             routeIdList.push(routeOptions.tertiary.drouteId)
    //         }
    //     }

    //     // This wil be used to make order of nodes in the route passenger table.
    //     let routePassengerImportRank: number = 0;
    //     // this will contain final data of selected routeNodes with each route in order of routePassengerImportRank
    //     const batchRoutePassengerImportData: Array<Record<string, any>> = [];

    //     // We get all routes to schedule and also get all route nodes in order of rank.
    //     // We will exclude locked nodes.
    //     const routeLegs: Array<RouteAssociatedNodeDto> = await new TripNodeRepository().findRoutes({
    //         where: {
    //             routeId: routeIdList,
    //             "$routeNodes.status$": {
    //                 [Op.ne]: "LOCKED"
    //             }
    //         },
    //         include: [
    //             {
    //                 association: "routeNodes",
    //                 required: true,
    //                 include: [{association: "routeNode"}],
    //             }
    //         ],
    //         order: [["routeNodes", "rank", "ASC"]],
    //     });

    //     // In case of flexible routes we will need to lock all potential nodes that aren't going to be scheduled
    //     let routeNodeIdsToLock: Array<number> = [];


    //     // This is for keeping the order of route legs or transfers from one route to another,
    //     // we need to travers primary first then secondary then tertiary at last,
    //     // As, while getting routes from a database, we can't keep order of routes legs.
    //     let routeLegIdx: number = 0;
    //     // Iterate till we have processed all legs
    //     while (routeLegIdx !== routeLegs.length) {
    //         // await Promise.all(routeLegs.map(async (route: RouteAssociatedNodeDto) => {
    //         // Get origin and destination rank of each leg
    //         let originRank: number = Infinity;
    //         let destinationRank: number = Infinity;

    //         // Get primary or secondary or tertiary route based on routeLeg Index
    //         let route: RouteAssociatedNodeDto;

    //         // But for this, we need to iterate our route list each time and find the route we need.
    //         await Promise.all(routeLegs.map(async (_route: RouteAssociatedNodeDto) => {
    //             if (routeLegIdx === 0 && _route.routeId === routeOptions.primary?.drouteId) {
    //                 route = _route;
    //             } else if (routeLegIdx === 1 && _route.routeId === routeOptions.secondary?.drouteId) {
    //                 route = _route;
    //             } else if (routeLegIdx === 2 && _route.routeId === routeOptions.tertiary?.drouteId) {
    //                 route = _route;
    //             }
    //         }));

    //         // Now we get rank of origin and destination nodes from node id.
    //         await Promise.all(route!.routeNodes!.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //             if (routeNode.nodeId === (routeLegIdx === 0 ? routeOptions.primary?.originNode : routeLegIdx === 1 ? routeOptions.secondary?.originNode : routeOptions.tertiary?.originNode)) {
    //                 originRank = routeNode.rank!;
    //             } else if (routeNode.nodeId === (routeLegIdx === 0 ? routeOptions.primary?.destinationNode : routeLegIdx === 1 ? routeOptions.secondary?.destinationNode : routeOptions.tertiary?.destinationNode)) {
    //                 destinationRank = routeNode.rank!;
    //             }
    //         }));


    //         // if (route.routeId == routeOptions.primary?.drouteId) {
    //         //     await Promise.all(route.routeNodes!.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //         //         if (routeNode.nodeId === routeOptions.primary?.originNode) {
    //         //             originRank = routeNode.rank!;
    //         //         } else if (routeNode.nodeId === routeOptions.primary?.destinationNode) {
    //         //             destinationRank = routeNode.rank!;
    //         //         }
    //         //     }));
    //         // } else if (routeOptions.secondary && route.routeId == routeOptions.secondary?.drouteId) {
    //         //     await Promise.all(route.routeNodes!.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //         //         if (routeNode.nodeId === routeOptions.secondary?.originNode) {
    //         //             originRank = routeNode.rank!;
    //         //         } else if (routeNode.nodeId === routeOptions.secondary?.destinationNode) {
    //         //             destinationRank = routeNode.rank!;
    //         //         }
    //         //     }));
    //         // } else if (routeOptions.tertiary && route.routeId == routeOptions.tertiary?.drouteId) {
    //         //     await Promise.all(route.routeNodes!.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //         //         if (routeNode.nodeId === routeOptions.tertiary?.originNode) {
    //         //             originRank = routeNode.rank!;
    //         //         } else if (routeNode.nodeId === routeOptions.tertiary?.destinationNode) {
    //         //             destinationRank = routeNode.rank!;
    //         //         }
    //         //     }));
    //         // }

    //         // Now this is part for only flex routes.
    //         if (!route!.fixedRoute) {
    //             // First, we retime nodes based on origin rank.
    //             route!.routeNodes = await retimeRoute(route!.routeNodes!, originRank);
    //             // Then we retime again based on destination rank.
    //             route!.routeNodes = await retimeRoute(route!.routeNodes, destinationRank);

    //             // Now as potential nodes will become locked, so origin,
    //             // destination and scheduled nodes will have to be re-ranked.
    //             // The First node (origin)
    //             // is always ranked 0. We will not mess up ranks of potential nodes
    //             // as these will help us
    //             // when we cancel this scheduled route or reset it after completion.
    //             let rankToUpdate: number = 0;
    //             for (let routeNode of route!.routeNodes!) {
    //                 // If that node is potential, we simply add it to a locked list.
    //                 // Will update all locked nodes later.
    //                 if (routeNode.status === "POTENTIAL") {
    //                     routeNodeIdsToLock.push(routeNode.routeNodeId);
    //                 }
    //                 // If it is scheduled or destination node then we wil;
    //                 // update its rank, time, status, cumulative distance and duration.
    //                 // Note that we did not change the origin node, so it remains unaffected.
    //                 // Also, earlier we were doing everything in memory.
    //                 // Now that we have finalized everything, we are writing back.
    //                 if (routeNode.status === "SCHEDULED" || routeNode.status === "DESTINATION" || routeNode.status === "ORIGIN") {
    //                     try {

    //                         // if the available capacity is exhausted,
    //                         // then we simply reject the route
    //                         // but should have checked it while calculating route options.
    //                         if (routeNode.capacity === routeNode.capacityUsed) {
    //                             await transaction.rollback();
    //                             throw new CustomError("Can't schedule route. Ride is already full", 409);
    //                         }

    //                         // Update the node for that particular route
    //                         // that is going
    //                         // to be part of passenger scheduled route
    //                         await this.routeNodeRepository.updateRouteNode({
    //                             status: routeNode.status,
    //                             arrivalTime: routeNode.arrivalTime,
    //                             departureTime: routeNode.departureTime,
    //                             cumTime: routeNode.cumTime,
    //                             cumDistance: routeNode.cumDistance,
    //                             capacityUsed: (routeNode.rank! >= originRank && routeNode.rank! < destinationRank) ? routeNode.capacityUsed! + 1 : routeNode.capacityUsed!,
    //                             rank: rankToUpdate
    //                         }, {
    //                             routeNodeId: routeNode.routeNodeId
    //                         }, transaction);

    //                         // update the rank.
    //                         ++rankToUpdate;
    //                     } catch (error: any) {
    //                         transactionError = true;
    //                         // await transaction.rollback();
    //                     }
    //                 }
    //             }
    //             // Once we are done with updating the status of each node.
    //             // We are going
    //             // to make this flex route as a fixed route
    //             // because now there is no potential node in it
    //             try {
    //                 await this.tripNodeRepository.updateRoute({fixedRoute: true}, {routeId: route!.routeId}, transaction);
    //             } catch (error: any) {
    //                 transactionError = true;
    //                 // await transaction.rollback();
    //             }
    //             // Now that we have the origin and destination rank of that particular route,
    //             // we will add it to passenger data
    //             // to be imported note that rank id being updated also.
    //             batchRoutePassengerImportData.push({
    //                 rrouteId: riderRoute.rrouteId,
    //                 routeNodeId: route!.routeNodes![originRank].routeNodeId,
    //                 rrouteRank: routePassengerImportRank++
    //             })
    //             batchRoutePassengerImportData.push({
    //                 rrouteId: riderRoute.rrouteId,
    //                 routeNodeId: route!.routeNodes![destinationRank].routeNodeId,
    //                 rrouteRank: routePassengerImportRank++
    //             })
    //             // Else if route was fixed route already.
    //             // Then we will just add all nodes to passenger data from origin to destination rank.
    //             // There will be at least 2 nodes and at most n where 'n' is number of stops in route
    //         } else {
    //             for (let routeNode of route!.routeNodes!.slice(originRank, destinationRank + 1)) {

    //                 if (routeNode.capacity === routeNode.capacityUsed) {
    //                     await transaction.rollback();
    //                     throw new CustomError("Can't schedule route. Ride is already full", 409);
    //                 }

    //                 try {
    //                     await this.routeNodeRepository.updateRouteNode({
    //                         capacityUsed: (routeNode.rank! >= originRank && routeNode.rank! < destinationRank) ? routeNode.capacityUsed! + 1 : routeNode.capacityUsed!,
    //                     }, {
    //                         routeNodeId: routeNode.routeNodeId
    //                     }, transaction);
    //                 } catch (error: any) {
    //                     transactionError = true;
    //                     // await transaction.rollback();
    //                 }

    //                 batchRoutePassengerImportData.push({
    //                     rrouteId: riderRoute.rrouteId,
    //                     routeNodeId: routeNode.routeNodeId,
    //                     rrouteRank: routePassengerImportRank++
    //                 });
    //             }
    //         }
    //         // }));
    //         // Once done with one leg process next leg
    //         ++routeLegIdx;
    //     }

    //     // Once we have updated all route nodes, we will update all current potential nodes that need to be locked
    //     try {
    //         if (routeNodeIdsToLock.length) {
    //             await this.routeNodeRepository.updateRouteNode({
    //                 status: "LOCKED"
    //             }, {
    //                 routeNodeId: {
    //                     [Op.in]: routeNodeIdsToLock
    //                 }
    //             }, transaction);
    //         }
    //     } catch (error: any) {
    //         transactionError = true;
    //         // await transaction.rollback();
    //     }

    //     // At last, it is finally time to add all route passenger nodes to route passenger table
    //     try {
    //         if (batchRoutePassengerImportData.length) {
    //             await this.passengerRouteRepository.batchImportPassengerRoutes(batchRoutePassengerImportData, transaction);
    //         }
    //     } catch (error: any) {
    //         transactionError = true;
    //         // await transaction.rollback();
    //     }

    //     // Now change the status of route from requested to schedule
    //     try {
    //         await this.riderRouteRepository.updateRiderRoute({status: "SCHEDULED"}, {rrouteId: riderRoute.rrouteId}, transaction);
    //     } catch (error: any) {
    //         transactionError = true;
    //         // await transaction.rollback();
    //     }

    //     // if transaction went well then commit else rollback and send error to user.
    //     if (transactionError) {
    //         await transaction.rollback();
    //         return {status: 500, data: {message: "Couldn't schedule ride"}};
    //     } else {
    //         // await transaction.rollback();
    //         await transaction.commit();
    //     }
    //     return {status: 200, data: {message: "Route scheduled successfully", riderRouteId: riderRoute.rrouteId}};
    // }

    // async cancelScheduledRoute(riderRouteId: number): Promise<any> {

    //     // Make one transaction object for a database. Commit if successful else rollback.
    //     let transactionError: boolean = false;
    //     const transaction: Transaction = await sequelize.transaction();

    //     // Get route leg ids for which rider route was scheduled. Also check if originally route is flex.
    //     // We will get only flex routes and separate routeNodeIds for each leg
    //     // It is grouped by certain node on the rider routes. So that we can know if more than one rider has scheduled on this node
    //     const routeToPassengerRouteNodeIds: Array<any> = await this.tripNodeRepository.findRoutes({
    //         attributes: [
    //             "routeId",
    //             [Sequelize.fn('array_agg', Sequelize.col("routeNodes.routeNodePassengers.route_node_id")), "rider_route_node_ids"]
    //         ],
    //         include: [
    //             {
    //                 association: "routeNodes",
    //                 required: true,
    //                 include: [
    //                     {
    //                         association: "routeNodePassengers",
    //                         required: true,
    //                         attributes: [],
    //                         order: [["rroute_rank", "ASC"]]
    //                     }
    //                 ],
    //                 attributes: []
    //             },
    //             {
    //                 association: "routeTemplate",
    //                 required: true,
    //                 attributes: ["fixedRoute"]
    //             }
    //         ],
    //         where: {
    //             // "$routeTemplate.fixed_route$": false,
    //             "$routeNodes.routeNodePassengers.rroute_id$": riderRouteId
    //         },
    //         group: ["Route.route_id", "routeTemplate.route_template_id"],
    //     });


    //     if (routeToPassengerRouteNodeIds.length === 0) {
    //         throw new CustomError("No scheduled route found", 400)
    //     }

    //     // For routeNodeIds in routePassenger check if any node occurs more than once in the routes.
    //     // If it occurs, then it means that we don't have to change nodes to flex and retime.
    //     // Remove route from routePassengers.
    //     const routeNodeIdCount: Record<string, number> = ((await this.passengerRouteRepository.findRoutePassengers({
    //         where: {
    //             "routeNodeId": {
    //                 [Op.in]: (await Promise.all(routeToPassengerRouteNodeIds.map(async (routeToPassengerRouteNodeId) => {
    //                     if (!routeToPassengerRouteNodeId.routeTemplate.fixedRoute) {
    //                         return routeToPassengerRouteNodeId["rider_route_node_ids"]
    //                     }
    //                 }))).flat()
    //             }
    //         },
    //         attributes: [
    //             'route_node_id',
    //             [sequelize.fn('COUNT', sequelize.col('route_node_id')), 'routeNodesCount'],
    //         ],
    //         group: ["route_node_id"]
    //     })) as any as Array<Record<string, any>>).reduce((acc, item) => {
    //         acc[item.route_node_id] = parseInt(item["routeNodesCount"] as string, 10);
    //         return acc;
    //     }, {});

    //     // iterate through returned routes that were scheduled against the rider route requested
    //     await Promise.all(routeToPassengerRouteNodeIds.map(async (routeToPassengerRouteNodeId) => {

    //         // Get all nodes of that route that are present in route passengers for that particular route id
    //         try {
    //             const scheduledRouteNodesWithCapacityUsed: Array<RouteNodeAssociatedRouteDto> = await this.routeNodeRepository.findRouteNodes({
    //                 where: {
    //                     routeNodeId: {
    //                         [Op.in]: routeToPassengerRouteNodeId["rider_route_node_ids"]
    //                     }
    //                 },
    //                 attributes: ["routeId", "routeNodeId", "rank", "capacityUsed"],
    //                 order: [["routeId", "ASC"], ["rank", "ASC"]]
    //             });

    //             // free capacity for each node (stop accordingly).
    //             await Promise.all(scheduledRouteNodesWithCapacityUsed.slice(0, -1).map(async (scheduledRouteNodeCapacityUsed: RouteNodeAssociatedRouteDto) => {
    //                 await this.routeNodeRepository.updateRouteNode({
    //                     capacityUsed: scheduledRouteNodeCapacityUsed.capacityUsed! - 1
    //                 }, {
    //                     routeNodeId: scheduledRouteNodeCapacityUsed.routeNodeId
    //                 }, transaction);
    //             }));
    //         } catch (error: any) {
    //             transactionError = true;
    //         }

    //         if (!routeToPassengerRouteNodeId.routeTemplate.fixedRoute) {
    //             // For (let routeToPassengerRouteNodeId of routeToPassengerRouteNodeIds) {
    //             // We will check if one route was scheduled by more than one rider.
    //             // If so, then we can't restore nodes original status.
    //             // Instead, cancel route
    //             let hasMultipleRoutes: boolean = false;
    //             await Promise.all(routeToPassengerRouteNodeId["rider_route_node_ids"].map(async (id: number) => {
    //                 if (routeNodeIdCount[id.toString()] > 1) {
    //                     hasMultipleRoutes = true;
    //                 }
    //             }));

    //             if (!hasMultipleRoutes) {
    //                 // if route leg was requested by single user then make an updated routeNode array.
    //                 let updatedRouteNodes: Array<RouteNodeAssociatedRouteDto> = [];

    //                 // Get all nodes of that route that are either scheduled or origin or destination status
    //                 const scheduledRouteNodes: Array<RouteNodeAssociatedRouteDto> = await this.routeNodeRepository.findRouteNodes({
    //                     where: {
    //                         routeId: routeToPassengerRouteNodeId.routeId,
    //                         status: {
    //                             [Op.in]: ["SCHEDULED", "DESTINATION", "ORIGIN"]
    //                         }
    //                     },
    //                     include: [
    //                         {
    //                             association: "routeNode",
    //                             attributes: ["driverTransitTime"]
    //                         }
    //                     ],
    //                     attributes: ["routeNodeId", "arrivalTime", "departureTime", "rank", "cumDistance", "cumTime", "status", "routeId", "nodeId", "capacityUsed"],
    //                     order: [["rank", "ASC"]]
    //                 });

    //                 // get all nodes of route that are locked
    //                 const lockedRouteNodes: Array<RouteNodeAssociatedRouteDto> = await this.routeNodeRepository.findRouteNodes({
    //                     where: {
    //                         routeId: routeToPassengerRouteNodeId.routeId,
    //                         status: "LOCKED"
    //                     },
    //                     include: [
    //                         {
    //                             association: "routeNode",
    //                             attributes: ["driverTransitTime"]
    //                         }
    //                     ],
    //                     order: [["rank", "ASC"]],
    //                     attributes: ["routeNodeId", "arrivalTime", "departureTime", "rank", "cumDistance", "cumTime", "status", "routeId", "nodeId"]
    //                 })

    //                 // If we add the length of scheduled nodes and locked nodes, we get the length of all nodes in route.
    //                 // But for now they are not in their original order.

    //                 // mainIdx will be used to keep rank in order for every iteration we will know which rank should be placed
    //                 let mainIdx: number = 0;

    //                 // Keep track of which scheduled node was sorted in updated nodes.
    //                 let scheduledIdx: number = 0;

    //                 // Keep on iterating till length of locked route nodes
    //                 // Edge case
    //                 // needed to add destination route node too from scheduled route node
    //                 // when locked routeNodes are all traversed.
    //                 for (let i = 0; i < lockedRouteNodes.length || scheduledIdx < scheduledRouteNodes.length;) {
    //                     // Check if we have to take node from locked nodes.
    //                     // If mainIdx rank matched current locked route node rank
    //                     // else take scheduled routeNode
    //                     if (i === lockedRouteNodes.length || lockedRouteNodes[i].rank !== mainIdx) {
    //                         // If scheduled route node is origin or destination, then don't change status. Else make it potential.
    //                         scheduledRouteNodes[scheduledIdx].status = ["ORIGIN", "DESTINATION"].includes(scheduledRouteNodes[scheduledIdx].status!) ? scheduledRouteNodes[scheduledIdx].status : "POTENTIAL";
    //                         // update rank if an updated routeNodes list has, a routeNode take last one
    //                         scheduledRouteNodes[scheduledIdx].rank = updatedRouteNodes.length ? updatedRouteNodes[updatedRouteNodes.length - 1].rank! + 1 : 0;
    //                         // In case if rank is not 0, remove departure time
    //                         if (scheduledRouteNodes[scheduledIdx].rank !== 0) {
    //                             scheduledRouteNodes[scheduledIdx].departureTime = null;
    //                         }
    //                         // updated routeNodes List will have one more rank
    //                         updatedRouteNodes.push(scheduledRouteNodes[scheduledIdx]);

    //                         // As we have added the current node from scheduled routeNodes, now we will use next base on rank
    //                         ++scheduledIdx;
    //                         // Also update main rank idx
    //                         ++mainIdx;
    //                         // else if rank matched with the current route node
    //                     } else {
    //                         // Convert to potential earlier it was locked
    //                         lockedRouteNodes[i].status = "POTENTIAL";
    //                         lockedRouteNodes[i].rank = updatedRouteNodes.length ? updatedRouteNodes[updatedRouteNodes.length - 1].rank! + 1 : 0;
    //                         updatedRouteNodes.push(lockedRouteNodes[i]);
    //                         ++mainIdx;
    //                         // We are going to iterate to the next locked node
    //                         ++i;
    //                     }
    //                 }
    //                 // In the end, retime route from origin forcefully. It will retime all nodes till
    //                 updatedRouteNodes = await retimeRoute(updatedRouteNodes, 0, null, true);

    //                 // Now start updating route (change to flex route),
    //                 // riderRoute (change status to "NEW"), routeNodes, and routePassenger accordingly

    //                 // First update route back to flex route options
    //                 try {
    //                     await this.tripNodeRepository.updateRoute({fixedRoute: false}, {routeId: routeToPassengerRouteNodeId.routeId}, transaction);
    //                 } catch (error: any) {
    //                     transactionError = true;
    //                 }

    //                 // Earlier routePassenger deletion and riderRoute update was here
    //                 // (Just to remember the refactoring I did)

    //                 // Now update routeNodes change status back along with other attributes.
    //                 if ((await this.routeNodeRepository.batchImportRouteNodes(
    //                     await Promise.all(updatedRouteNodes.map(async (routeNode: RouteNodeAssociatedRouteDto): Promise<Record<string, any>> => {
    //                         return {
    //                             arrivalTime: routeNode.arrivalTime, departureTime: routeNode.departureTime,
    //                             rank: routeNode.rank, cumDistance: routeNode.cumDistance,
    //                             cumTime: routeNode.cumTime, status: routeNode.status,
    //                             routeNodeId: routeNode.routeNodeId,
    //                             routeId: routeNode.routeId,
    //                             nodeId: routeNode.nodeId
    //                         }
    //                     })), transaction, "update"
    //                 )).length !== updatedRouteNodes.length) {
    //                     transactionError = true;
    //                 }
    //             }

    //             if (transactionError) {
    //                 return;
    //             }
    //             // }
    //         }
    //     }));

    //     // Now update rider route status back to PENDING (will check if we can add "CANCELLED" status later)
    //     try {
    //         await this.riderRouteRepository.updateRiderRoute({status: "PENDING"}, {rrouteId: riderRouteId}, transaction);
    //     } catch (error: any) {
    //         transactionError = true;
    //     }

    //     // Now delete routePassenger entries holding main routeNodes for route
    //     try {
    //         await this.passengerRouteRepository.deleteRoutePassengers({
    //                 where: {
    //                     rrouteId: riderRouteId
    //                 }
    //             }
    //             , transaction);
    //     } catch (error: any) {
    //         transactionError = true;
    //     }

    //     if (transactionError) {
    //         await transaction.rollback();
    //         return {status: 500, data: {message: "Couldn't cancel scheduled route"}};
    //     } else {
    //         await transaction.commit();
    //     }

    //     return {status: 200, data: {message: "Scheduled route cancelled successfully"}};
    // }

    // This is redundant now. As status has been changed to either scheduled or pending
    // async cancelRequestedRoute(riderRouteId: number): Promise<any> {
    //     const requestedRoute: RiderRouteDto | null = await this.riderRouteRepository.findRiderRouteByPK(riderRouteId)

    //     if (requestedRoute === null) {
    //         throw new CustomError("Route not found", 400);
    //     }
    //     if (requestedRoute.status !== "REQUESTED") {
    //         throw new CustomError("Route is not in requested phase", 400);
    //     }

    //     await this.riderRouteRepository.updateRiderRoute({
    //         status: "PENDING"
    //     }, {
    //         rrouteId: riderRouteId
    //     });

    //     return {status: 200, data: {message: "Requested route cancelled successfully"}};
    // }

    // async getOptionOsrmRoute(routeOptions: RouteOption): Promise<any> {

    //     if (routeOptions.renderDriverRoute) {
    //         let routeIdList: Array<number> = [routeOptions.primary?.drouteId!];
    //         if (routeOptions.secondary) {
    //             routeIdList.push(routeOptions.secondary.drouteId)
    //             if (routeOptions.tertiary) {
    //                 routeIdList.push(routeOptions.tertiary.drouteId)
    //             }
    //         }

    //         await Promise.all((await new RouteRepository().findRoutes({
    //             where: {
    //                 routeId: routeIdList
    //             },
    //             attributes: ["routeId", "originNodeId", "destinationNodeId"]
    //         })).map(async (route: RouteAssociatedNodeDto) => {
    //             if (routeOptions.primary?.drouteId === route.routeId) {
    //                 routeOptions.primary.originNode = route.originNodeId;
    //                 routeOptions.primary.destinationNode = route.destinationNodeId;
    //             } else if (routeOptions.secondary && routeOptions.secondary?.drouteId === route.routeId) {
    //                 routeOptions.secondary.originNode = route.originNodeId;
    //                 routeOptions.secondary.destinationNode = route.destinationNodeId;
    //             } else if (routeOptions.tertiary && routeOptions.tertiary?.drouteId === route.routeId) {
    //                 routeOptions.tertiary.originNode = route.originNodeId;
    //                 routeOptions.tertiary.destinationNode = route.destinationNodeId;
    //             }
    //         }));
    //     }

    //     let osrmRoute: OsrmCoordinates = {primary: [], secondary: [], tertiary: []};

    //     osrmRoute.primary = await getOptionOsrmRouteSection(routeOptions.primary?.drouteId!, routeOptions.primary?.originNode!, routeOptions.primary?.destinationNode!);
    //     if (routeOptions.secondary) {
    //         osrmRoute.secondary = await getOptionOsrmRouteSection(routeOptions.secondary.drouteId, routeOptions.secondary?.originNode!, routeOptions.secondary?.destinationNode!);
    //     }
    //     if (routeOptions.tertiary) {
    //         osrmRoute.tertiary = await getOptionOsrmRouteSection(routeOptions.tertiary.drouteId, routeOptions.tertiary?.originNode!, routeOptions.tertiary?.destinationNode!);
    //     }

    //     return {status: 200, data: {routeOptionOsrmDetails: osrmRoute}};
    // }

    // async getOptionOsrmRouteList(routeList: Array<number>): Promise<any> {

    //     let osrmRouteList: Array<Record<string, any>> = [];

    //     await Promise.all((await new RouteRepository().findRoutes({
    //         where: {
    //             routeId: routeList,
    //             "$routeNodes.status$": {
    //                 [Op.ne]: "LOCKED"
    //             }
    //         },
    //         include: [
    //             {association: "originNode"},
    //             {association: "destinationNode"},
    //             {
    //                 association: "routeNodes",
    //                 required: true,
    //                 include: [{association: "routeNode"}],
    //             },
    //         ],
    //         order: [["routeNodes", "rank", "ASC"]],
    //     })).map(async (route: RouteAssociatedNodeDto) => {
    //         route.routeNodes = route.routeNodes?.slice(1, -1);

    //         route.departureTime = normalizeTimeZone(route.departureTime as string, "America/Los_Angeles")

    //         osrmRouteList.push({
    //             ...route,
    //             osrmRoute: await getOptionOsrmRouteSection(route.routeId, route.originNodeId, route.destinationNodeId)
    //         });
    //     }));


    //     return {status: 200, data: {routeOsrmList: osrmRouteList}};
    // }

    // async findMatchingRoutes(originCoordinates: CoordinateDto, destinationCoordinates: CoordinateDto, departureDateTime: string, departureFlexibility: number, sessionToken: string | undefined, requestType: string, riderOriginAddress: string, riderDestinationAddress: string, generateLog: boolean = true, _rrouteId: number | undefined): Promise<any> {
    //     if (!["ios", "web"].includes(requestType)) {
    //         throw new CustomError("Unknown request", 400);
    //     }

    //     const [session, originNode, destinationNode] = await Promise.all([
    //         this.getSessionData(sessionToken),
    //         // we find the origin/destination node that is nearest to user.
    //         findNearestNode(originCoordinates, undefined, true),
    //         findNearestNode(destinationCoordinates, undefined, true)
    //     ]);


    //     // const [auxiliaryOriginNode, auxiliaryDestinationNode] = await Promise.all([
    //     //     findNearestNode({
    //     //             longitude: originNode.smallestDistanceNode.long,
    //     //             latitude: originNode.smallestDistanceNode.lat
    //     //         }, originNode.smallestDistanceNode.nodeId
    //     //     ),
    //     //     findNearestNode({
    //     //             longitude: destinationNode.smallestDistanceNode.long,
    //     //             latitude: destinationNode.smallestDistanceNode.lat
    //     //         }, destinationNode.smallestDistanceNode.nodeId
    //     //     )
    //     // ]);

    //     // In case if we don't find route options using origin/destination node then we need to find second-nearest node to the user.
    //     const [auxiliaryOriginNode, auxiliaryDestinationNode] = await Promise.all([
    //         findNearestNode(originCoordinates, originNode.smallestDistanceNode.nodeId, true),
    //         findNearestNode(destinationCoordinates, destinationNode.smallestDistanceNode.nodeId, true)
    //     ]);


    //     let combination: 1 | 2 | 3 | 4 | 5 = 1;

    //     const directDistanceDuration = await getDistanceDurationBetweenNodes(
    //         {longitude: originNode.smallestDistanceNode.long, latitude: originNode.smallestDistanceNode.lat},
    //         {longitude: destinationNode.smallestDistanceNode.long, latitude: destinationNode.smallestDistanceNode.lat}
    //     );

    //     const riderRouteDirectDistance = parseFloat((directDistanceDuration.distance / 1609.34).toFixed(1));
    //     const riderRouteDirectDuration = Math.round(directDistanceDuration.duration / 60);

    //     const routeStrategy = new RiderDriverRouteMatchingStrategy();

    //     const algoStartTime = Date.now();
    //     let matchingRoutesWithQosMetrics: Record<string, any>;
    //     do {
    //         matchingRoutesWithQosMetrics = await routeStrategy.getRiderDriverRoutes(
    //             departureDateTime,
    //             departureFlexibility,
    //             combination === 1 || combination === 2 ? originNode.smallestDistanceNode : auxiliaryOriginNode.smallestDistanceNode,
    //             combination === 1 || combination === 3 ? destinationNode.smallestDistanceNode : auxiliaryDestinationNode.smallestDistanceNode,
    //             riderRouteDirectDistance,
    //             riderRouteDirectDuration,
    //             riderOriginAddress,
    //             riderDestinationAddress,
    //             session?.user?.timeZone ?? "America/Los_Angeles",
    //             generateLog
    //         );

    //         ++combination;

    //     } while (matchingRoutesWithQosMetrics.finalClassifiedRoutes.length < 1 && combination < 5);

    //     const algoTime = (Date.now() - algoStartTime) / 1000;

    //     if (_rrouteId && combination - 1 !== 1 && combination - 1 !== 4) {
    //         await this.riderRouteRepository.updateRiderRoute({
    //             originNodeId: combination - 1 === 1 || combination - 1 === 2 ? originNode.smallestDistanceNode.nodeId : auxiliaryOriginNode.smallestDistanceNode.nodeId,
    //             destinationNodeId: combination - 1 === 1 || combination - 1 === 3 ? destinationNode.smallestDistanceNode.nodeId : auxiliaryDestinationNode.smallestDistanceNode.nodeId
    //         }, {
    //             rrouteId: _rrouteId
    //         });
    //     }

    //     return requestType === "ios"
    //         ? this.handleIOSRequest(matchingRoutesWithQosMetrics, session, riderRouteDirectDistance, riderRouteDirectDuration)
    //         : this.handleWebRequest(matchingRoutesWithQosMetrics, session, riderRouteDirectDistance, riderRouteDirectDuration, algoTime,
    //             combination - 1 === 1 || combination - 1 === 2 ? originNode.smallestDistanceNode : auxiliaryOriginNode.smallestDistanceNode,
    //             combination - 1 === 1 || combination - 1 === 3 ? destinationNode.smallestDistanceNode : auxiliaryDestinationNode.smallestDistanceNode
    //         );
    // }

    // New method for handling iOS requests
    // async handleIOSRequest(matchingRoutesWithQosMetrics: any, session: SessionDto | null, _riderRouteDirectDistance: number, _riderRouteDirectDuration: number): Promise<any> {
    //     let routeOptions: Array<RouteOption> = [];
    //     let unqLogoIds: Record<number, string> = {};
    //     let unqServiceLogos: Record<number, string> = {};
    //     let unqNodeLogos: Record<number, string> = {};

    //     await Promise.all(matchingRoutesWithQosMetrics.finalClassifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRouteDto) => {
    //         let routeOption: RouteOption = {};
    //         let totalDistance: number = (primaryClassifiedRoute.riderCumulativeDistance ?? 0) +
    //             (primaryClassifiedRoute.intersectingRoute?.riderCumulativeDistance ?? 0) +
    //             (primaryClassifiedRoute.intersectingRoute?.intersectingRoute?.riderCumulativeDistance ?? 0);

    //         const processRoute = (route: any, key: 'primary' | 'secondary' | 'tertiary') => {
    //             if (!route) return;

    //             let firstNode: RouteNodeAssociatedRouteDto = route.driverRoute.routeNodes![route.riderOriginRank];
    //             let lastNode: RouteNodeAssociatedRouteDto = route.driverRoute.routeNodes![route.riderDestinationRank];

    //             routeOption[key] = {
    //                 originNode: firstNode.nodeId,
    //                 destinationNode: lastNode.nodeId,
    //                 drouteId: route.driverRoute.routeId,
    //                 originDepartureTime: normalizeTimeZone(firstNode.departureTime as string, session?.user?.timeZone ?? "America/Los_Angeles"),
    //                 destinationArrivalTime: normalizeTimeZone(lastNode.arrivalTime as string, session?.user?.timeZone ?? "America/Los_Angeles"),
    //                 drouteName: route.driverRoute.routeName!,
    //                 distanceRatio: route.riderCumulativeDistance! / totalDistance,
    //                 duration: Math.round(route.riderCumulativeDuration!),
    //                 originLocation: firstNode.routeNode?.location!,
    //                 originDescription: firstNode.routeNode?.description!,
    //                 logoId: route.driverRoute.routeTemplateId,
    //                 originNodeLogoId: firstNode.routeNode?.nodeTypeId!,
    //                 originServiceLogos: firstNode.routeNode?.services?.map((service: NodeServiceDto) => {
    //                     unqServiceLogos[service.serviceId] = "";
    //                     return service.serviceId;
    //                 }) || []
    //             };

    //             if (key === 'primary' && !primaryClassifiedRoute.intersectingRoute) {
    //                 routeOption[key].destinationNodeLogoId = lastNode.routeNode?.nodeTypeId!;
    //                 routeOption[key].destinationLocation = lastNode.routeNode?.location!;
    //                 routeOption[key].destinationDescription = lastNode.routeNode?.description!;
    //                 routeOption[key].destinationServiceLogos = lastNode.routeNode?.services?.map((service: NodeServiceDto) => {
    //                     unqServiceLogos[service.serviceId] = "";
    //                     return service.serviceId;
    //                 }) || [];
    //             }

    //             unqLogoIds[route.driverRoute.routeTemplateId] = "";
    //             unqNodeLogos[firstNode.routeNode?.nodeTypeId!] = "";
    //             unqNodeLogos[lastNode.routeNode?.nodeTypeId!] = "";
    //         };

    //         processRoute(primaryClassifiedRoute, 'primary');
    //         processRoute(primaryClassifiedRoute.intersectingRoute, 'secondary');
    //         processRoute(primaryClassifiedRoute.intersectingRoute?.intersectingRoute, 'tertiary');

    //         let ratioSum: number = (routeOption.primary?.distanceRatio ?? 0) + (routeOption.secondary?.distanceRatio ?? 0) + (routeOption.tertiary?.distanceRatio ?? 0);
    //         let scaleFactor: number = 10 / ratioSum;

    //         ['primary', 'secondary', 'tertiary'].forEach(key => {
    //             // if (routeOption[key as string]) {
    //             if (key === 'primary' && routeOption.primary) {
    //                 routeOption.primary.distanceRatio = parseFloat((routeOption.primary.distanceRatio! * scaleFactor).toFixed(2));
    //             }
    //             if (key === 'secondary' && routeOption.secondary) {
    //                 routeOption.secondary.distanceRatio = parseFloat((routeOption.secondary.distanceRatio! * scaleFactor).toFixed(2));
    //             }
    //             if (key === 'tertiary' && routeOption.tertiary) {
    //                 routeOption.tertiary.distanceRatio = parseFloat((routeOption.tertiary.distanceRatio! * scaleFactor).toFixed(2));
    //             }
    //             // }
    //         });

    //         routeOptions.push(routeOption);
    //     }));

    //     await Promise.all([
    //         this.routeTemplateRepository.findRouteTemplates({
    //             where: {routeTemplateId: {[Op.in]: Object.keys(unqLogoIds)}},
    //             attributes: ["routeTemplateId", "logo"]
    //         }),
    //         this.nodeServiceRepository.findNodeServices({
    //             where: {serviceId: {[Op.in]: Object.keys(unqServiceLogos)}},
    //             attributes: ["serviceId", "logo"]
    //         }),
    //         this.nodeTypeRepository.findNodeTypes({
    //             where: {nodeTypeId: {[Op.in]: Object.keys(unqNodeLogos)}},
    //             attributes: ["nodeTypeId", "logo"]
    //         })
    //     ]).then(([routeTemplates, nodeServices, nodeTypes]) => {
    //         routeTemplates.forEach((routeTemplate: RouteTemplateDto) => {
    //             unqLogoIds[routeTemplate.routeTemplateId] = routeTemplate.logo ?? "";
    //         });
    //         nodeServices.forEach((serviceLogo: NodeServiceDto) => {
    //             unqServiceLogos[serviceLogo.serviceId] = serviceLogo.logo ?? "";
    //         });
    //         nodeTypes.forEach((nodeType: NodeTypeDto) => {
    //             unqNodeLogos[nodeType.nodeTypeId] = nodeType.logo ?? "";
    //         });
    //     });

    //     return {
    //         status: 200,
    //         data: {
    //             matchingRouteOptions: routeOptions,
    //             routeLogoList: unqLogoIds,
    //             nodeLogoList: unqNodeLogos,
    //             serviceLogoList: unqServiceLogos
    //         }
    //     };
    // }

    // New method for handling web requests
    // async handleWebRequest(matchingRoutesWithQosMetrics: any, session: SessionDto | null, riderRouteDirectDistance: number, riderRouteDirectDuration: number, algorithmRunningTime: number, originNode: NodeDto, destinationNode: NodeDto): Promise<any> {
    //     let earliestDepartureTime: Moment | null = null;
    //     let latestDepartureTime: Moment | null = null;
    //     let earliestArrivalTime: Moment | null = null;
    //     let latestArrivalTime: Moment | null = null;
    //     let totalRoutesIdentified: number = matchingRoutesWithQosMetrics.finalClassifiedRoutes.length;
    //     let shortestDuration: number = Number.POSITIVE_INFINITY;
    //     let longestDuration: number = Number.NEGATIVE_INFINITY;

    //     let osrmRoutesList: Array<Record<string, any>> = [];
    //     let routeOptions: Array<calculatedRoute> = [];

    //     const userTimeZone = session?.user?.timeZone ?? "America/Los_Angeles";

    //     await Promise.all(matchingRoutesWithQosMetrics.finalClassifiedRoutes.map(async (primaryClassifiedRoute: ClassifiedRouteDto, idx: number) => {
    //         let routeOption: calculatedRoute = {
    //             timeQuality: primaryClassifiedRoute.timeQuality ?? 0,
    //             distanceQuality: primaryClassifiedRoute.distanceQuality ?? 0,
    //             overallQuality: primaryClassifiedRoute.overallQuality ?? 0,
    //             routeCumulativeDuration: 0,
    //             routeCumulativeDistance: 0,
    //             riderRouteDirectDistance,
    //             riderRouteDirectDuration
    //         };

    //         const processRoute = (route: any, key: 'primary' | 'secondary' | 'tertiary') => {
    //             if (!route) return;

    //             let firstNode: RouteNodeAssociatedRouteDto = route.driverRoute.routeNodes![route.riderOriginRank];
    //             let lastNode: RouteNodeAssociatedRouteDto = route.driverRoute.routeNodes![route.riderDestinationRank];

    //             route.driverRoute.routeNodes!.forEach((routeNode: RouteNodeAssociatedRouteDto) => {
    //                 routeNode.departureTime = routeNode.departureTime ? normalizeTimeZone(routeNode.departureTime as string, userTimeZone) : routeNode.departureTime;
    //                 routeNode.arrivalTime = routeNode.arrivalTime ? normalizeTimeZone(routeNode.arrivalTime as string, userTimeZone) : routeNode.arrivalTime;
    //             });

    //             routeOption[key] = {
    //                 drouteId: route.driverRoute.routeId,
    //                 originNode: firstNode.nodeId,
    //                 destinationNode: lastNode.nodeId,
    //                 originDepartureTime: firstNode.departureTime as string,
    //                 destinationArrivalTime: lastNode.arrivalTime as string,
    //                 routeDuration: Math.round(route.riderCumulativeDuration ?? 0),
    //                 routeDistance: parseFloat(route.riderCumulativeDistance?.toFixed(1) ?? '0'),
    //                 drouteNodes: route.driverRoute.routeNodes!,
    //                 drouteName: route.driverRoute.routeName!,
    //                 originNodeDescription: firstNode.routeNode?.description!,
    //                 originNodeLocation: firstNode.routeNode?.location!,
    //                 destinationNodeDescription: lastNode.routeNode?.description!,
    //                 destinationNodeLocation: lastNode.routeNode?.location!,
    //                 transferWaitTime: key !== 'primary' ? route.transferWaitTime : 0
    //             };

    //             if (!route.driverRoute.fixedRoute) {
    //                 routeOption[key]!.driverRouteDistance = route.driverRouteDistance;
    //                 routeOption[key]!.driverRouteDuration = route.driverRouteDuration;
    //                 routeOption[key]!.driverRouteDirectDistance = route.driverRouteDirectDistance;
    //                 routeOption[key]!.driverRouteDirectDuration = route.driverRouteDirectDuration;
    //             }

    //             routeOption.routeCumulativeDuration += (route.riderCumulativeDuration ?? 0) + (key !== 'primary' ? route.transferWaitTime : 0);
    //             routeOption.routeCumulativeDistance += route.riderCumulativeDistance ?? 0;

    //             let nodeDepartureTime: Moment = moment.utc(firstNode.departureTime, "YYYY-MM-DD h:mm:ss A");
    //             earliestDepartureTime = !earliestDepartureTime || nodeDepartureTime.isBefore(earliestDepartureTime)
    //                 ? nodeDepartureTime
    //                 : earliestDepartureTime;

    //             latestDepartureTime = !latestDepartureTime || nodeDepartureTime.isAfter(latestDepartureTime)
    //                 ? nodeDepartureTime
    //                 : latestDepartureTime;
    //         };

    //         processRoute(primaryClassifiedRoute, 'primary');
    //         processRoute(primaryClassifiedRoute.intersectingRoute, 'secondary');
    //         processRoute(primaryClassifiedRoute.intersectingRoute?.intersectingRoute, 'tertiary');

    //         routeOption.routeCumulativeDistance = parseFloat(routeOption.routeCumulativeDistance.toFixed(1));
    //         routeOption.routeOption = {
    //             primary: {
    //                 drouteId: routeOption.primary!.drouteId,
    //                 originNode: routeOption.primary!.originNode,
    //                 destinationNode: routeOption.primary!.destinationNode
    //             },
    //             secondary: routeOption.secondary ? {
    //                 drouteId: routeOption.secondary.drouteId,
    //                 originNode: routeOption.secondary.originNode,
    //                 destinationNode: routeOption.secondary.destinationNode
    //             } : undefined,
    //             tertiary: routeOption.tertiary ? {
    //                 drouteId: routeOption.tertiary.drouteId,
    //                 originNode: routeOption.tertiary.originNode,
    //                 destinationNode: routeOption.tertiary.destinationNode
    //             } : undefined
    //         };

    //         routeOptions.push(routeOption);

    //         const osrmRoute = await this.getOptionOsrmRoute(routeOption.routeOption);
    //         osrmRoutesList.push({
    //             osrmRoute: [].concat(osrmRoute.data.routeOptionOsrmDetails.primary, osrmRoute.data.routeOptionOsrmDetails.secondary, osrmRoute.data.routeOptionOsrmDetails.tertiary),
    //             routeOptionNumber: `Option ${idx + 1}`
    //         });

    //         longestDuration = Math.max(longestDuration, routeOption.routeCumulativeDuration);
    //         shortestDuration = Math.min(shortestDuration, routeOption.routeCumulativeDuration);
    //     }));

    //     routeOptions.forEach((routeOption: calculatedRoute) => {
    //         const lastRoute = routeOption.tertiary || routeOption.secondary || routeOption.primary;
    //         const nodeArrivalTime: Moment = moment.utc(lastRoute!.destinationArrivalTime, "YYYY-MM-DD h:mm:ss A");
    //         earliestArrivalTime = !earliestArrivalTime || nodeArrivalTime.isBefore(earliestArrivalTime)
    //             ? nodeArrivalTime
    //             : earliestArrivalTime;

    //         latestArrivalTime = !latestArrivalTime || nodeArrivalTime.isAfter(latestArrivalTime)
    //             ? nodeArrivalTime
    //             : latestArrivalTime;
    //     });

    //     routeOptions.sort((a: calculatedRoute, b: calculatedRoute): number => {
    //         return a.routeCumulativeDuration !== b.routeCumulativeDuration
    //             ? a.routeCumulativeDuration - b.routeCumulativeDuration
    //             : a.routeCumulativeDistance - b.routeCumulativeDistance;
    //     });

    //     return {
    //         status: 200,
    //         data: {
    //             riderRouteDirectDistance,
    //             riderRouteDirectDuration,
    //             directLegConsidered: matchingRoutesWithQosMetrics.directLegConsidered,
    //             firstLegConsidered: matchingRoutesWithQosMetrics.firstLegConsidered,
    //             secondLegConsidered: matchingRoutesWithQosMetrics.secondLegConsidered,
    //             totalRoutesIdentified,
    //             algorithmRunningTime,
    //             earliestDepartureTime: earliestDepartureTime ? (earliestDepartureTime as Moment).format("YYYY-MM-DD h:mm:ss A") : "",
    //             latestDepartureTime: latestDepartureTime ? (latestDepartureTime as Moment).format("YYYY-MM-DD h:mm:ss A") : "",
    //             earliestArrivalTime: earliestArrivalTime ? (earliestArrivalTime as Moment).format("YYYY-MM-DD h:mm:ss A") : "",
    //             latestArrivalTime: latestArrivalTime ? (latestArrivalTime as Moment).format("YYYY-MM-DD h:mm:ss A") : "",
    //             longestDuration,
    //             shortestDuration,
    //             matchingRoutes: routeOptions,
    //             originNode: originNode.nodeId,
    //             originNodeAddress: `${originNode.description ?? ""} ${originNode.address ?? ""} ${originNode.city ?? ""} ${originNode.stateProvince ?? ""}`,
    //             destinationNode: destinationNode.nodeId,
    //             destinationNodeAddress: `${destinationNode.description ?? ""} ${destinationNode.address ?? ""} ${destinationNode.city ?? ""} ${destinationNode.stateProvince ?? ""}`,
    //             osrmRoutesList
    //         }
    //     };
    // }

    // async calculateCapacityAnalytics(startDateTimeRange: string, endDateTimeRange: string): Promise<any> {

    //     // Get all routes either fixed or flexible. In case of flexible we are filtering nodes that are locked
    //     const routesInWindow: Array<RouteAssociatedNodeDto> = await this.tripNodeRepository.findRoutes({
    //         where: {
    //             departureTime: {
    //                 [Op.between]: [
    //                     moment.tz(startDateTimeRange, "America/Los_Angeles").utc().toISOString(),
    //                     moment.tz(endDateTimeRange, "America/Los_Angeles").utc().toISOString()
    //                 ]
    //             },
    //             "$routeNodes.status$": {
    //                 [Op.ne]: "LOCKED"
    //             }
    //         },
    //         attributes: ["routeId"],
    //         include: [
    //             {
    //                 association: "routeNodes",
    //                 required: true,
    //                 attributes: ["capacityUsed", "cumDistance"],
    //             },
    //             {
    //                 association: "routeTemplate",
    //                 required: true,
    //                 attributes: ["defCapacity", "fixedRoute"]
    //             }
    //         ],
    //         order: [["routeNodes", "rank", "ASC"]]
    //     });

    //     // initialize available and used capacity to 0 for used and fixed both routes.
    //     let availableFixedRouteCapacity: number = 0;
    //     let availableFlexRouteCapacity: number = 0;
    //     let usedFixedRouteCapacity: number = 0;
    //     let usedFlexRouteCapacity: number = 0;
    //     let usedVehicleMiles: number = 0;
    //     let driverRoutesLeastOnePassenger: Set<number> = new Set<number>();


    //     await Promise.all(routesInWindow.map(async (routeInWindow: RouteAssociatedNodeDto) => {

    //         // Now iterate through each route and multiply capacity with distance. It will give total distance miles available.
    //         let available: number = (routeInWindow.routeTemplate?.defCapacity ?? 1) * (routeInWindow.routeNodes?.at(-1)?.cumDistance ?? 1);
    //         if (routeInWindow.routeTemplate?.fixedRoute) {
    //             availableFixedRouteCapacity += available;
    //         } else {
    //             availableFlexRouteCapacity += available;
    //         }

    //         let hasLeastOnePassenger: boolean = false;

    //         // Now iterate through each node stop of that particular route and multiply capacity used with distance so far at node.
    //         // This will give us distance used by the riders
    //         await Promise.all(routeInWindow.routeNodes!.slice(0, -1).map(async (routeNode: RouteNodeAssociatedRouteDto, index: number) => {

    //             // if driver route has at least one rider route scheduled on any of its edge
    //             if (routeNode.capacityUsed && !hasLeastOnePassenger) {
    //                 hasLeastOnePassenger = true;
    //             }
    //             let used: number = (routeNode.capacityUsed ?? 1) * ((routeInWindow.routeNodes?.at(index + 1)?.cumDistance ?? 1) - (routeNode.cumDistance ?? 1));
    //             if (routeInWindow.routeTemplate?.fixedRoute) {
    //                 usedFixedRouteCapacity += used;
    //             } else {
    //                 usedFlexRouteCapacity += used;
    //             }
    //         }));

    //         // if at least one scheduled then add it to use vehicle miles and driver routes with at lesat one passenger scheduled
    //         if (hasLeastOnePassenger && !routeInWindow.routeTemplate?.fixedRoute) {
    //             usedVehicleMiles += routeInWindow.routeNodes?.at(-1)?.cumDistance ?? 1;
    //             driverRoutesLeastOnePassenger.add(routeInWindow.routeId);
    //         }

    //     }));

    //     // Count total rider routes that were requested but how many were scheduled.
    //     const scheduledRiderRouteCount: number = await this.riderRouteRepository.countRiderRoutes({
    //         where: {
    //             status: "SCHEDULED"
    //         }
    //     });

    //     // Here also returning aggregation of used and fixed routes.
    //     return {
    //         status: 200, data: {
    //             availableFixedRouteCapacity: Math.round(availableFixedRouteCapacity),
    //             availableFlexRouteCapacity: Math.round(availableFlexRouteCapacity),
    //             cumulativeAvailableRouteCapacity: Math.round(availableFixedRouteCapacity + availableFlexRouteCapacity),
    //             usedFixedRouteCapacity: Math.round(usedFixedRouteCapacity),
    //             usedFlexRouteCapacity: Math.round(usedFlexRouteCapacity),
    //             cumulativeUsedRouteCapacity: Math.round(usedFlexRouteCapacity + usedFixedRouteCapacity),
    //             riderScheduledRoutes: scheduledRiderRouteCount,
    //             usedVehicleMiles: Math.round(usedVehicleMiles),
    //             driverRoutesLeastOnePassenger: driverRoutesLeastOnePassenger.size
    //         }
    //     };
    // }

    // async getRidersScheduledOnNode(nodeId: number): Promise<any> {
    //     const riderRoutesOnNode: Array<RouteNodeAssociatedRouteDto> = await this.routeNodeRepository.findRouteNodes({
    //         where: {
    //             nodeId: nodeId
    //         },
    //         attributes: ["routeNodeId"],
    //         include: [
    //             {
    //                 association: "routeNodePassengers",
    //                 required: true,
    //                 attributes: ["routePassengerId"],
    //                 include: [
    //                     {
    //                         association: "passengerRoute",
    //                         required: true,
    //                         attributes: ["rrouteId"],
    //                         include: [
    //                             {
    //                                 association: "patronAccount",
    //                                 required: true,
    //                                 attributes: ["firstName", "lastName"]
    //                             }
    //                         ]
    //                     }
    //                 ]
    //             }
    //         ]
    //     });

    //     let formattedRiderRoutesOnNode: Array<Record<string, any>> = [];

    //     if (riderRoutesOnNode.length > 0 && riderRoutesOnNode[0]?.routeNodePassengers) {
    //         formattedRiderRoutesOnNode = await Promise.all(riderRoutesOnNode[0].routeNodePassengers.map(async (routeNodePassenger: RoutePassengerDto) => {
    //             return {
    //                 riderRouteId: routeNodePassenger.passengerRoute?.rrouteId,
    //                 passengerName: routeNodePassenger.passengerRoute?.patronAccount?.firstName.concat(` ${routeNodePassenger.passengerRoute?.patronAccount?.lastName}`)
    //             }
    //         }));
    //     }

    //     return {status: 200, data: {formattedRiderRoutesOnNode: formattedRiderRoutesOnNode}};
    // }

    // async requestedRouteOptionDetail(routeOption: RouteOption, sessionToken: string): Promise<any> {

    //     const session: SessionDto | null = await this.sessionRepository.findSession({
    //         where: {
    //             sessionToken: sessionToken,
    //         },
    //         include: [
    //             {
    //                 association: "user",
    //                 required: true,
    //                 attributes: ["timeZone"],
    //             },
    //         ]
    //     });

    //     let unqLogoIds: Record<number, string> = {};


    //     let routeIdList: Array<number> = [routeOption.primary?.drouteId!];
    //     if (routeOption.secondary) {
    //         routeIdList.push(routeOption.secondary.drouteId)
    //         if (routeOption.tertiary) {
    //             routeIdList.push(routeOption.tertiary.drouteId)
    //         }
    //     }

    //     const routeLegs: Array<RouteAssociatedNodeDto> = await new RouteRepository().findRoutes({
    //         where: {
    //             routeId: routeIdList,
    //             "$routeNodes.status$": {
    //                 [Op.ne]: "LOCKED"
    //             }
    //         },
    //         include: [
    //             {
    //                 association: "routeNodes",
    //                 required: true,
    //                 include: [
    //                     {
    //                         association: "routeNode"
    //                     }
    //                 ],
    //             }
    //         ],
    //         order: [["routeNodes", "rank", "ASC"]],
    //     });


    //     let totalRiderDistance: number = 0;
    //     let routeLegIdx: number = 0;
    //     // Iterate till we have processed all legs
    //     while (routeLegIdx !== routeLegs.length) {
    //         // await Promise.all(routeLegs.map(async (route: RouteAssociatedNodeDto) => {
    //         // Get origin and destination rank of each leg
    //         let originRank: number = Infinity;
    //         let destinationRank: number = Infinity;

    //         // Get primary or secondary or tertiary route based on routeLeg Index
    //         let route: RouteAssociatedNodeDto;

    //         // But for this, we need to iterate our route list each time and find the route we need.
    //         await Promise.all(routeLegs.map(async (_route: RouteAssociatedNodeDto) => {
    //             if (routeLegIdx === 0 && _route.routeId === routeOption.primary?.drouteId) {
    //                 route = _route;
    //             } else if (routeLegIdx === 1 && _route.routeId === routeOption.secondary?.drouteId) {
    //                 route = _route;
    //             } else if (routeLegIdx === 2 && _route.routeId === routeOption.tertiary?.drouteId) {
    //                 route = _route;
    //             }
    //         }));

    //         // Now we get rank of origin and destination nodes from node id.
    //         await Promise.all(route!.routeNodes!.map(async (routeNode: RouteNodeAssociatedRouteDto) => {
    //             if (routeNode.nodeId === (routeLegIdx === 0 ? routeOption.primary?.originNode : routeLegIdx === 1 ? routeOption.secondary?.originNode : routeOption.tertiary?.originNode)) {
    //                 originRank = routeNode.rank!;
    //             } else if (routeNode.nodeId === (routeLegIdx === 0 ? routeOption.primary?.destinationNode : routeLegIdx === 1 ? routeOption.secondary?.destinationNode : routeOption.tertiary?.destinationNode)) {
    //                 destinationRank = routeNode.rank!;
    //             }
    //         }));


    //         // Now this is part for only flex routes.
    //         if (!route!.fixedRoute) {
    //             // First, we retime nodes based on origin rank.
    //             route!.routeNodes = await retimeRoute(route!.routeNodes!, originRank);
    //             // Then we retime again based on destination rank.
    //             route!.routeNodes = await retimeRoute(route!.routeNodes, destinationRank);
    //         }

    //         let sectionToUpdate: RouteDetail = routeLegIdx === 0 ? routeOption.primary! : routeLegIdx === 1 ? routeOption.secondary! : routeOption.tertiary!;

    //         sectionToUpdate.duration = Math.round(moment(route!.routeNodes![destinationRank].arrivalTime as string).clone().diff(moment(route!.routeNodes![originRank].departureTime as string), "minutes", true));
    //         sectionToUpdate.originDepartureTime = normalizeTimeZone(route!.routeNodes![originRank].departureTime as string, session?.user?.timeZone ?? "America/Los_Angeles");
    //         sectionToUpdate.destinationArrivalTime = normalizeTimeZone(route!.routeNodes![destinationRank].arrivalTime as string, session?.user?.timeZone ?? "America/Los_Angeles");
    //         sectionToUpdate.drouteName = route!.routeName;
    //         sectionToUpdate.originLocation = route!.routeNodes![originRank].routeNode!.location;
    //         sectionToUpdate.originDescription = route!.routeNodes![originRank].routeNode!.description;
    //         sectionToUpdate.logoId = route!.routeTemplateId;
    //         sectionToUpdate.distanceRatio = route!.routeNodes![destinationRank].cumDistance! - route!.routeNodes![originRank].cumDistance!;

    //         unqLogoIds[sectionToUpdate.logoId] = ""

    //         totalRiderDistance += sectionToUpdate.distanceRatio;

    //         if (routeLegs.length - 1 === routeLegIdx) {
    //             sectionToUpdate.destinationLocation = route!.routeNodes![destinationRank].routeNode!.location;
    //             sectionToUpdate.destinationDescription = route!.routeNodes![destinationRank].routeNode!.description;
    //         }

    //         // Once done with one leg process next leg
    //         ++routeLegIdx;
    //     }

    //     let ratioSum: number = ((routeOption.primary?.distanceRatio ?? 0) / totalRiderDistance) + ((routeOption.secondary?.distanceRatio ?? 0) / totalRiderDistance) + ((routeOption.tertiary?.distanceRatio ?? 0) / totalRiderDistance);
    //     let scaleFactor: number = 10 / ratioSum;

    //     routeOption.primary!.distanceRatio = parseFloat(((routeOption.primary!.distanceRatio! / totalRiderDistance) * scaleFactor).toFixed(2));
    //     if (routeOption.secondary) {
    //         routeOption.secondary.distanceRatio = parseFloat(((routeOption.secondary.distanceRatio! / totalRiderDistance) * scaleFactor).toFixed(2));
    //     }
    //     if (routeOption.tertiary) {
    //         routeOption.tertiary.distanceRatio = parseFloat(((routeOption.tertiary.distanceRatio! / totalRiderDistance) * scaleFactor).toFixed(2));
    //     }

    //     await Promise.all((await this.routeTemplateRepository.findRouteTemplates({
    //         where: {
    //             routeTemplateId: {
    //                 [Op.in]: Object.keys(unqLogoIds)
    //             }
    //         },
    //         attributes: ["routeTemplateId", "logo"]
    //     })).map(async (routeTemplate: RouteTemplateDto) => {
    //         unqLogoIds[routeTemplate.routeTemplateId] = routeTemplate.logo !== null ? routeTemplate.logo : ""
    //     }));

    //     return {status: 200, data: {routeOptionDetails: routeOption, routeLogoList: unqLogoIds}}
    // }

    // private async getSessionData(sessionToken: string | undefined): Promise<SessionDto | null> {
    //     if (!sessionToken) return null;
    //     return this.sessionRepository.findSession({
    //         where: {sessionToken},
    //         include: [{
    //             association: "user",
    //             required: true,
    //             attributes: ["timeZone"],
    //             include: [{
    //                 association: "account",
    //                 attributes: ["accountId", "patronAccountId"]
    //             }]
    //         }]
    //     });
    // }
}