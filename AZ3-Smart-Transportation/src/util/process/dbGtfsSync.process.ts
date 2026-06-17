import {
    Agency,
    AgencyNode,
    CalendarService,
    CalendarServiceDate,
    FareAttribute,
    FareRiderCategory,
    FareRule,
    Route,
    Shape,
    ShapePoint,
    SystemNode,
    Trip,
    TripNode,
    Zone,
} from "../GTFS/class.utility";
import {TripNodeRepository} from "../../database_configuration/repository/tripNode.repository";
import {Transaction} from "sequelize";
import {AgencyAccountDto, OperationType} from "../interface.utility";
import {AgencyNodeRepository} from "../../database_configuration/repository/agencyNode.repository";
import {ZonesRepository} from "../../database_configuration/repository/zones.repository";
import {CalendarServiceRepository} from "../../database_configuration/repository/calendarService.repository";
import {CalendarServiceDateRepository} from "../../database_configuration/repository/calendarServiceDate.repository";
import {RouteRepository} from "../../database_configuration/repository/route.repository";
import {TripRepository} from "../../database_configuration/repository/trip.repository";
import {FareAttributesRepository} from "../../database_configuration/repository/fareAttributes.repository";
import {FareRiderCategoryRepository} from "../../database_configuration/repository/fareRiderCategory.repository";
import {FareRulesRepository} from "../../database_configuration/repository/fareRules.repository";
import {AgencyAccountRepository} from "../../database_configuration/repository/agencyAccount.repository";
import {AccountRepository} from "../../database_configuration/repository/account.repository";
import {UserRepository} from "../../database_configuration/repository/user.repository";
import {ShapeRepository} from "../../database_configuration/repository/shape.repository";
import {ShapePointRepository} from "../../database_configuration/repository/shapePoint.repository";
import {sequelize} from "../../database_configuration/pg.db";
import {
    createSystemNodes,
    fetchSystemAndAgencyNodesFromDB,
    readAgencyDataToBuffer,
    setGlobalConfigValueSync
} from "../helper.utility";
import {flushLogBuffer, writeToLogBuffer} from "../GTFS/logger";
import {read511DataWithClasses} from "../GTFS/gtfsReaderClass.utility";
import {read511DataFromDB} from "../GTFS/dbReaderClass.utility";
import {NodeTemplateRepository} from "../../database_configuration/repository/nodeTemplate.repository";
import * as path from "path";
import * as fsSync from "fs";

import {DateTime} from "luxon";
import {TripPassengerRepository} from "../../database_configuration/repository/tripPassenger.repository";

const MAX_BATCH_SIZE: number = 5000;

/**
 * Persist dBSync flag to globalConfig.json file
 */
async function persistDBSyncFlag(value: boolean): Promise<void> {
    try {
        setGlobalConfigValueSync("dBSync", value);
    } catch (error: any) {
        console.error(`[persistDBSyncFlag] ❌ Error persisting dBSync flag:`, error);
    }
}

async function gtfsToDbSync(): Promise<void> {
    // agencyList: Array<string> = []
    try {
        // console.log("=== GTFS TO DB SYNC STARTED ===");
        process.send!("status:Synchronizing database");

        await new TripPassengerRepository().deleteTripPassengers({where: {}});

        const processMeta: { agenciesList: Array<string>, isGTFS: boolean } = JSON.parse(process.argv[2]);

        let agencyList: Array<string> = processMeta.agenciesList
        //console.log("Agency list to sync:", agencyList);

        let agenciesFileList: Record<
            string,
            {
                agencyData: Record<string, Array<Record<string, any>>>;
                lastUpdatedDate: string;
            }
        > = {};

        //console.log("Reading agency data from buffer/API...");
        await Promise.all(
            agencyList.map(async (agency: string) => {
                //console.log(`Processing agency: ${agency}`);
                agenciesFileList[agency] = await readAgencyDataToBuffer(agency, processMeta.isGTFS);
                // console.log(`✅ Data loaded for ${agency}`);
            })
        );
        // console.log(agenciesFileList);
        // console.log("All agency data loaded successfully");

        let agencies: Array<{ dbData: Agency | null; gtfsData: Agency }> = [];

        //  console.log("Checking database for existing agencies...");
        for (const [agencyId, rawAgency] of Object.entries(agenciesFileList)) {
            // console.log(`\n--- Processing agency: ${agencyId} ---`);

            let dbAgencyFileDate: AgencyAccountDto | null =
                await new AgencyAccountRepository().findAgencyAccount({
                    where: {
                        agencyAccountId: agencyId,
                    },
                });

            // // CRITICAL: Skip non-GTFS agencies that are not manually uploaded
            // // Non-GTFS agencies can ONLY be synced when manually uploaded
            // if (!rawAgency.isManualUpload && dbAgencyFileDate && dbAgencyFileDate.isGtfs === false) {
            //     //console.log(`⏭️  Skipping ${agencyId} - Non-GTFS agency and not manually uploaded`);
            //     writeToLogBuffer(
            //         agencyId,
            //         "INFO",
            //         "Skipped",
            //         "",
            //         `Skipped ${agencyId} - Non-GTFS agency can only be synced when manually uploaded.`
            //     );
            //     continue;
            // }
            //
            // if (dbAgencyFileDate) {
            //     //console.log(`Agency ${agencyId} exists in DB. Last updated: ${dbAgencyFileDate.lastUpdatedDate}`);
            //     //console.log(`New data last updated: ${rawAgency.lastUpdatedDate}`);
            //     //console.log(`🔄 Will UPDATE ${agencyId}`);
            // } else {
            //     //console.log(`✨ Agency ${agencyId} does NOT exist in DB - will INSERT`);
            //     writeToLogBuffer(
            //         agencyId,
            //         "INFO",
            //         "Initial Insert",
            //         "",
            //         `${agencyId} does not exist in the database. Starting initial insert. Last updated date will be ${rawAgency.lastUpdatedDate.toISOString()}.`
            //     );
            // }

            if (dbAgencyFileDate) {
                if (DateTime.fromISO(rawAgency.lastUpdatedDate) <= DateTime.fromISO(dbAgencyFileDate.lastUpdatedDate)) {
                    writeToLogBuffer(
                        agencyId,
                        "INFO",
                        "No Changes",
                        "",
                        `No Changes found for ${agencyId}. Last updated date is ${rawAgency.lastUpdatedDate}.`
                    );
                    continue;
                }
            } else {
                writeToLogBuffer(
                    agencyId,
                    "INFO",
                    "Initial Insert",
                    "",
                    `${agencyId} does not exist in the database. Starting initial insert. Last updated date will be ${rawAgency.lastUpdatedDate}.`
                );
            }
            // console.log(`Reading GTFS data with classes for ${agencyId}...`);
            let gtfsAgency: Agency = await read511DataWithClasses(rawAgency);
            // Set the isManualUpload flag on the gtfsAgency object
            gtfsAgency.isGTFS = processMeta.isGTFS;
            // console.log(`✅ GTFS data read for ${agencyId}`);

            //   console.log(`Reading DB data for ${agencyId}...`);
            const dbAgency: Agency | null = await read511DataFromDB(agencyId);
            //    console.log(`✅ DB data read for ${agencyId}`);

            agencies.push({dbData: dbAgency, gtfsData: gtfsAgency});
            //console.log(`✅ Agency ${agencyId} added to sync queue`);
        }

        //console.log(`\n📊 Total agencies to sync: ${agencies.length}`);

        for (const agencyBundle of Object.values(agencies)) {
            const agencyName = agencyBundle.gtfsData.agencyId;

            if (agencyBundle.dbData) {
                agencyBundle.gtfsData.accountId = agencyBundle.dbData?.accountId!;

                if (
                    agencyBundle.dbData.generateHash() !==
                    agencyBundle.gtfsData.generateHash()
                ) {
                    agencyBundle.gtfsData.syncOperationType = OperationType.Update;
                    writeToLogBuffer(
                        agencyName,
                        "Agency",
                        agencyBundle.gtfsData.accountId,
                        "Update",
                        " ",
                        agencyBundle.dbData,
                        agencyBundle.gtfsData
                    );
                } else {
                    agencyBundle.gtfsData.syncOperationType = OperationType.Ignore;
                }

                //////////////////////////////////////////////////Agency Stops//////////////////////////////////////////////////

                const dbAgencyNodes = agencyBundle.dbData.agencyNodes;
                const gtfsAgencyNodes = agencyBundle.gtfsData!.agencyNodes;

                const dbAgencyStops = new Map<string, AgencyNode>(
                    dbAgencyNodes.map((node) => [node.agencyNodeId, node])
                );

                const gtfsAgencyStops = new Map<string, AgencyNode>(
                    gtfsAgencyNodes.map((node) => [node.agencyNodeId, node])
                );

                gtfsAgencyNodes.forEach((gtfsNode) => {
                    const dbNode = dbAgencyStops.get(gtfsNode.agencyNodeId);
                    if (dbNode) {
                        gtfsNode.id = dbNode.id;
                        if (gtfsNode.generateHash(true) !== dbNode.generateHash()) {
                            gtfsNode.syncOperationType = OperationType.Update;
                            writeToLogBuffer(
                                agencyName,
                                "AgencyNode",
                                gtfsNode.agencyNodeId,
                                "Update",
                                "",
                                dbNode,
                                gtfsNode
                            );
                        } else {
                            gtfsNode.syncOperationType = OperationType.Ignore;
                        }
                    } else {
                        writeToLogBuffer(
                            agencyName,
                            "AgencyNode",
                            gtfsNode.agencyNodeId,
                            "Add",
                            "",
                            null,
                            gtfsNode
                        );
                    }
                });

                dbAgencyNodes.forEach((dbNode) => {
                    if (!gtfsAgencyStops.has(dbNode.agencyNodeId)) {
                        dbNode.syncOperationType = OperationType.Delete;
                        writeToLogBuffer(
                            agencyName,
                            "AgencyNode",
                            dbNode.agencyNodeId,
                            "Delete",
                            "",
                            dbNode,
                            null
                        );
                    }
                });

                //////////////////////////////////////////////////Shapes & Shape Points//////////////////////////////////////////////////

                const dbShapesArr = agencyBundle.dbData!.shapes;
                const gtfsShapesArr = agencyBundle.gtfsData.shapes;

                const dbShapesMap = new Map<string, Shape>(
                    dbShapesArr.map((shape) => [shape.shapeId, shape])
                );

                const gtfsShapesMap = new Map<string, Shape>(
                    gtfsShapesArr.map((shape) => [shape.shapeId, shape])
                );

                gtfsShapesArr.forEach((gtfsShape) => {
                    const dbShape = dbShapesMap.get(gtfsShape.shapeId);
                    if (dbShape) {
                        gtfsShape.id = dbShape.id;
                        gtfsShape.syncOperationType = OperationType.Ignore;

                        if (
                            gtfsShape.generateHashShapePoint() !==
                            dbShape.generateHashShapePoint()
                        ) {
                            dbShape.shapePoints.forEach((point) => {
                                point.syncOperationType = OperationType.Delete;
                            });
                        } else {
                            gtfsShape.shapePoints.forEach((point) => {
                                point.syncOperationType = OperationType.Ignore;
                            });
                        }
                    } else {
                        writeToLogBuffer(
                            agencyName,
                            "Shape",
                            gtfsShape.shapeId,
                            "Add",
                            "",
                            null,
                            gtfsShape
                        );
                    }
                });

                dbShapesArr.forEach((dbShape) => {
                    if (!gtfsShapesMap.has(dbShape.shapeId)) {
                        dbShape.syncOperationType = OperationType.Delete;
                        writeToLogBuffer(
                            agencyName,
                            "Shape",
                            dbShape.shapeId,
                            "Delete",
                            "",
                            dbShape,
                            null
                        );
                        dbShape.shapePoints.forEach((point) => {
                            point.syncOperationType = OperationType.Delete;
                        });
                    }
                });

                //////////////////////////////////////////////////Calendar Service and Calendar Service Days//////////////////////////////////////////////////

                const dbCalendarServicesArr = agencyBundle.dbData!.calendarServices;
                const gtfsCalendarServicesArr = agencyBundle.gtfsData.calendarServices;

                const dbCalendarServicesMap = new Map<string, CalendarService>(
                    dbCalendarServicesArr.map((cs) => [cs.calendarServiceId, cs])
                );

                const gtfsCalendarServicesMap = new Map<string, CalendarService>(
                    gtfsCalendarServicesArr.map((cs) => [cs.calendarServiceId, cs])
                );

                gtfsCalendarServicesArr.forEach((gtfsCalendarService) => {
                    const dbCalendarService = dbCalendarServicesMap.get(
                        gtfsCalendarService.calendarServiceId
                    );

                    if (dbCalendarService) {
                        gtfsCalendarService.serviceId = dbCalendarService.serviceId;
                        if (
                            gtfsCalendarService.generateHash() !==
                            dbCalendarService.generateHash()
                        ) {
                            gtfsCalendarService.syncOperationType = OperationType.Update;
                            writeToLogBuffer(
                                agencyName,
                                "CalendarService",
                                gtfsCalendarService.calendarServiceId,
                                "Update",
                                "",
                                dbCalendarService,
                                gtfsCalendarService
                            );
                        } else {
                            gtfsCalendarService.syncOperationType = OperationType.Ignore;
                        }

                        const dbServiceDatesSet = new Set(
                            dbCalendarService.calendarServiceDates.map(
                                (dbDate) => dbDate.serviceDate
                            )
                        );
                        gtfsCalendarService.calendarServiceDates.forEach(
                            (gtfsDate: CalendarServiceDate) => {
                                if (dbServiceDatesSet.has(gtfsDate.serviceDate)) {
                                    gtfsDate.syncOperationType = OperationType.Ignore;
                                } else {
                                    writeToLogBuffer(
                                        agencyName,
                                        "CalendarServiceDate",
                                        gtfsDate.calendarServiceDateId,
                                        "Add",
                                        "",
                                        null,
                                        gtfsDate
                                    );
                                    // Optionally, if you need to mark as Add:
                                    // gtfsDate.syncOperationType = OperationType.Add;
                                }
                            }
                        );

                        const gtfsServiceDatesSet = new Set(
                            gtfsCalendarService.calendarServiceDates.map(
                                (gtfsDate) => gtfsDate.serviceDate
                            )
                        );
                        dbCalendarService.calendarServiceDates.forEach(
                            (dbDate: CalendarServiceDate) => {
                                if (!gtfsServiceDatesSet.has(dbDate.serviceDate)) {
                                    dbDate.syncOperationType = OperationType.Delete;
                                    writeToLogBuffer(
                                        agencyName,
                                        "CalendarServiceDate",
                                        dbDate.calendarServiceDateId,
                                        "Delete",
                                        "",
                                        dbDate,
                                        null
                                    );
                                }
                            }
                        );
                    } else {
                        writeToLogBuffer(
                            agencyName,
                            "CalendarService",
                            gtfsCalendarService.calendarServiceId,
                            "Add",
                            "",
                            null,
                            gtfsCalendarService
                        );
                    }
                });

                dbCalendarServicesArr.forEach((dbCalendarService) => {
                    if (
                        !gtfsCalendarServicesMap.has(dbCalendarService.calendarServiceId)
                    ) {
                        dbCalendarService.syncOperationType = OperationType.Delete;
                        writeToLogBuffer(
                            agencyName,
                            "CalendarService",
                            dbCalendarService.calendarServiceId,
                            "Delete",
                            "",
                            dbCalendarService,
                            null
                        );
                    }
                });

                //////////////////////////////////////////////////Routes//////////////////////////////////////////////////

                const dbRoutes = new Map<string, Route>(
                    agencyBundle.dbData!.routes.map((dbRoute) => [
                        dbRoute.routeId,
                        dbRoute,
                    ])
                );

                agencyBundle.gtfsData.routes.forEach((gtfsRoute) => {
                    const dbRoute = dbRoutes.get(gtfsRoute.routeId);
                    if (dbRoute) {
                        gtfsRoute.id = dbRoute.id ?? NaN;

                        if (gtfsRoute.generateHash() !== dbRoute.generateHash()) {
                            gtfsRoute.syncOperationType = OperationType.Update;
                            writeToLogBuffer(
                                agencyName,
                                "Route",
                                gtfsRoute.routeId,
                                "Update",
                                "",
                                dbRoute,
                                gtfsRoute
                            );
                        } else {
                            gtfsRoute.syncOperationType = OperationType.Ignore;
                        }

                        //////////////////////////////////////////////////Trips//////////////////////////////////////////////////

                        const dbTrips = new Map<string, Trip>(
                            dbRoute.trips.map((dbTrip) => [dbTrip.tripId, dbTrip])
                        );

                        gtfsRoute.trips.forEach((gtfsTrip) => {
                            const dbTrip = dbTrips.get(gtfsTrip.tripId);
                            if (dbTrip) {
                                gtfsTrip.id = dbTrip.id ?? NaN;

                                if (gtfsTrip.generateHash(true) !== dbTrip.generateHash()) {
                                    gtfsTrip.syncOperationType = OperationType.Update;
                                    writeToLogBuffer(
                                        agencyName,
                                        "Trip",
                                        gtfsTrip.tripId,
                                        "Update",
                                        "",
                                        dbTrip,
                                        gtfsTrip
                                    );
                                } else {
                                    gtfsTrip.syncOperationType = OperationType.Ignore;
                                }

                                //////////////////////////////////////////////////Trip Nodes//////////////////////////////////////////////////

                                const dbTripNodes = new Map<number, TripNode>(
                                    dbTrip.tripNodes.map((dbTripNode) => [
                                        dbTripNode.rank,
                                        dbTripNode,
                                    ])
                                );
                                const gtfsTripNodes = new Map<number, TripNode>(
                                    gtfsTrip.tripNodes.map((gtfsTripNode) => [
                                        gtfsTripNode.rank,
                                        gtfsTripNode,
                                    ])
                                );

                                gtfsTrip.tripNodes.forEach((gtfsTripNode) => {
                                    const tripNodeKey = gtfsTripNode.rank;
                                    const dbTripNode = dbTripNodes.get(tripNodeKey);
                                    if (dbTripNode) {
                                        gtfsTripNode.tripNodeId = dbTripNode.tripNodeId ?? NaN;
                                        if (
                                            gtfsTripNode.generateHash(true) !==
                                            dbTripNode.generateHash()
                                        ) {
                                            gtfsTripNode.syncOperationType = OperationType.Update;
                                            writeToLogBuffer(
                                                agencyName,
                                                "TripNode",
                                                gtfsTripNode.tripNodeId,
                                                "Update",
                                                "",
                                                dbTripNode,
                                                gtfsTripNode
                                            );
                                        } else {
                                            gtfsTripNode.syncOperationType = OperationType.Ignore;
                                        }
                                    } else {
                                        writeToLogBuffer(
                                            agencyName,
                                            "TripNode",
                                            gtfsTripNode.tripNodeId,
                                            "Add",
                                            "",
                                            null,
                                            gtfsTripNode
                                        );
                                    }
                                });

                                dbTrip.tripNodes.forEach((dbTripNode) => {
                                    const tripNodeKey = dbTripNode.rank;
                                    if (!gtfsTripNodes.has(tripNodeKey)) {
                                        dbTripNode.syncOperationType = OperationType.Delete;
                                        writeToLogBuffer(
                                            agencyName,
                                            "TripNode",
                                            dbTripNode.tripNodeId,
                                            "Delete",
                                            "",
                                            dbTripNode,
                                            null
                                        );
                                    }
                                });

                                //////////////////////////////////////////////////Trip Nodes End//////////////////////////////////////////////////
                            } else {
                                writeToLogBuffer(
                                    agencyName,
                                    "Trip",
                                    gtfsTrip.tripId,
                                    "Add",
                                    "",
                                    null,
                                    gtfsTrip
                                );
                            }
                        });

                        // Delete trips that exist in DB but not in GTFS
                        const gtfsTrips = new Map<string, Trip>(
                            gtfsRoute.trips.map((gtfsTrip) => [gtfsTrip.tripId, gtfsTrip])
                        );
                        dbRoute.trips.forEach((dbTrip) => {
                            if (!gtfsTrips.has(dbTrip.tripId)) {
                                dbTrip.syncOperationType = OperationType.Delete;
                                writeToLogBuffer(
                                    agencyName,
                                    "Trip",
                                    dbTrip.tripId,
                                    "Delete",
                                    "",
                                    dbTrip,
                                    null
                                );
                            }
                        });

                        //////////////////////////////////////////////////Trips End//////////////////////////////////////////////////
                    } else {
                        writeToLogBuffer(
                            agencyName,
                            "Route",
                            gtfsRoute.routeId,
                            "Add",
                            "",
                            null,
                            gtfsRoute
                        );
                    }
                });

                const gtfsRoutes = new Map<string, Route>(
                    agencyBundle.gtfsData.routes.map((gtfsRoute) => [
                        gtfsRoute.routeId,
                        gtfsRoute,
                    ])
                );
                agencyBundle.dbData!.routes.forEach((dbRoute) => {
                    if (!gtfsRoutes.has(dbRoute.routeId)) {
                        dbRoute.syncOperationType = OperationType.Delete;
                        writeToLogBuffer(
                            agencyName,
                            "Route",
                            dbRoute.routeId,
                            "Delete",
                            "",
                            dbRoute,
                            null
                        );
                    }
                });
                //////////////////////////////////////////////////Routes End//////////////////////////////////////////////////

                //////////////////////////////////////////////////Zones//////////////////////////////////////////////////

                const dbZones = new Map<string, Zone>(
                    agencyBundle.dbData!.zones.map((dbZone) => [dbZone.zoneId, dbZone])
                );

                agencyBundle.gtfsData.zones.forEach((gtfsZone) => {
                    const matchingDbZone = dbZones.get(gtfsZone.zoneId);
                    if (matchingDbZone) {
                        if (gtfsZone.generateHash() !== matchingDbZone.generateHash()) {
                            gtfsZone.syncOperationType = OperationType.Update;
                            writeToLogBuffer(
                                agencyName,
                                "Zone",
                                gtfsZone.zoneId,
                                "Update",
                                "",
                                matchingDbZone,
                                gtfsZone
                            );
                        } else {
                            gtfsZone.syncOperationType = OperationType.Ignore;
                        }
                    } else {
                        writeToLogBuffer(
                            agencyName,
                            "Zone",
                            gtfsZone.zoneId,
                            "Add",
                            "",
                            null,
                            gtfsZone
                        );
                    }
                });

                const gtfsZones = new Map<string, Zone>(
                    agencyBundle.gtfsData.zones.map((gtfsZone) => [
                        gtfsZone.zoneId,
                        gtfsZone,
                    ])
                );

                agencyBundle.dbData!.zones.forEach((dbZone) => {
                    if (!gtfsZones.has(dbZone.zoneId)) {
                        dbZone.syncOperationType = OperationType.Delete;
                        writeToLogBuffer(
                            agencyName,
                            "Zone",
                            dbZone.zoneId,
                            "Delete",
                            "",
                            dbZone,
                            null
                        );
                    }
                });

                //////////////////////////////////////////////Fare Attributes & Fare Rider Categories//////////////////////////////////////////////////

                const dbFareAttributes = new Map<string, FareAttribute>(
                    agencyBundle.dbData!.fareAttributes.map((dbFareAttribute) => [
                        dbFareAttribute.fareId,
                        dbFareAttribute,
                    ])
                );

                agencyBundle.gtfsData.fareAttributes.forEach((gtfsFareAttribute) => {
                    const dbFareAttribute = dbFareAttributes.get(
                        gtfsFareAttribute.fareId
                    );

                    if (dbFareAttribute) {
                        if (
                            gtfsFareAttribute.generateHash() !==
                            dbFareAttribute.generateHash()
                        ) {
                            gtfsFareAttribute.syncOperationType = OperationType.Update;
                            writeToLogBuffer(
                                agencyName,
                                "FareAttribute",
                                gtfsFareAttribute.fareId,
                                "Update",
                                "",
                                dbFareAttribute,
                                gtfsFareAttribute
                            );
                        } else {
                            gtfsFareAttribute.syncOperationType = OperationType.Ignore;
                        }

                        const dbRiderCategories = new Map<string, FareRiderCategory>(
                            dbFareAttribute.fareRiderCategories.map((dbFareRiderCategory) => [
                                dbFareRiderCategory.riderCategoryId,
                                dbFareRiderCategory,
                            ])
                        );

                        gtfsFareAttribute.fareRiderCategories.forEach(
                            (gtfsFareRiderCategory) => {
                                const dbRiderCategory = dbRiderCategories.get(
                                    gtfsFareRiderCategory.riderCategoryId
                                );

                                if (dbRiderCategory) {
                                    gtfsFareRiderCategory.fareCategoryId =
                                        dbRiderCategory.fareCategoryId;
                                    if (
                                        gtfsFareRiderCategory.generateHash() !==
                                        dbRiderCategory.generateHash()
                                    ) {
                                        gtfsFareRiderCategory.syncOperationType =
                                            OperationType.Update;
                                        writeToLogBuffer(
                                            agencyName,
                                            "FareRiderCategory",
                                            gtfsFareRiderCategory.riderCategoryId,
                                            "Update",
                                            "",
                                            dbRiderCategory,
                                            gtfsFareRiderCategory
                                        );
                                    } else {
                                        gtfsFareRiderCategory.syncOperationType =
                                            OperationType.Ignore;
                                    }
                                } else {
                                    writeToLogBuffer(
                                        agencyName,
                                        "FareRiderCategory",
                                        gtfsFareRiderCategory.riderCategoryId,
                                        "Add",
                                        "",
                                        null,
                                        gtfsFareRiderCategory
                                    );
                                }
                            }
                        );

                        const gtfsRiderCategories = new Map<string, FareRiderCategory>(
                            gtfsFareAttribute.fareRiderCategories.map(
                                (gtfsFareRiderCategory) => [
                                    gtfsFareRiderCategory.riderCategoryId,
                                    gtfsFareRiderCategory,
                                ]
                            )
                        );

                        dbFareAttribute.fareRiderCategories.forEach(
                            (dbFareRiderCategory) => {
                                if (
                                    !gtfsRiderCategories.has(dbFareRiderCategory.riderCategoryId)
                                ) {
                                    dbFareRiderCategory.syncOperationType = OperationType.Delete;
                                    writeToLogBuffer(
                                        agencyName,
                                        "FareRiderCategory",
                                        dbFareRiderCategory.riderCategoryId,
                                        "Delete",
                                        "",
                                        dbFareRiderCategory,
                                        null
                                    );
                                }
                            }
                        );
                    } else {
                        writeToLogBuffer(
                            agencyName,
                            "FareAttribute",
                            gtfsFareAttribute.fareId,
                            "Add",
                            "",
                            null,
                            gtfsFareAttribute
                        );
                    }
                });

                const gtfsFareAttributes = new Map<string, FareAttribute>(
                    agencyBundle.gtfsData.fareAttributes.map((gtfsFareAttribute) => [
                        gtfsFareAttribute.fareId,
                        gtfsFareAttribute,
                    ])
                );

                agencyBundle.dbData!.fareAttributes.forEach((dbFareAttribute) => {
                    if (!gtfsFareAttributes.has(dbFareAttribute.fareId)) {
                        dbFareAttribute.syncOperationType = OperationType.Delete;
                        writeToLogBuffer(
                            agencyName,
                            "FareAttribute",
                            dbFareAttribute.fareId,
                            "Delete",
                            "",
                            dbFareAttribute,
                            null
                        );
                    }
                });

                //////////////////////////////////////////////Fare Rules//////////////////////////////////////////////////

                const generateFareRuleKey = (fareRule: FareRule): string => {
                    return `${fareRule.fareId}_${fareRule.route?.routeId ?? ""}_${fareRule.originZoneId ?? ""
                    }_${fareRule.destinationZoneId ?? ""}_${fareRule.containsId ?? ""}`;
                };

                const dbFareRules = new Map<string, FareRule>(
                    agencyBundle.dbData!.fareRules.map((fareRule) => [
                        generateFareRuleKey(fareRule),
                        fareRule,
                    ])
                );

                const gtfsFareRules = new Map<string, FareRule>(
                    agencyBundle.gtfsData.fareRules.map((fareRule) => [
                        generateFareRuleKey(fareRule),
                        fareRule,
                    ])
                );

                agencyBundle.gtfsData.fareRules.forEach((gtfsFareRule) => {
                    if (dbFareRules.has(generateFareRuleKey(gtfsFareRule))) {
                        gtfsFareRule.route = gtfsFareRule.routeId
                            ? dbRoutes.get(gtfsFareRule.routeId as string) ?? null
                            : null;
                        gtfsFareRule.syncOperationType = OperationType.Ignore;
                    } else {
                        writeToLogBuffer(
                            agencyName,
                            "FareRule",
                            gtfsFareRule.fareRuleId,
                            "Add",
                            "",
                            null,
                            gtfsFareRule
                        );
                    }
                });

                agencyBundle.dbData.fareRules.forEach((dbFareRule) => {
                    if (!gtfsFareRules.has(generateFareRuleKey(dbFareRule))) {
                        dbFareRule.syncOperationType = OperationType.Delete;
                        writeToLogBuffer(
                            agencyName,
                            "FareRule",
                            dbFareRule.fareRuleId,
                            "Delete",
                            "",
                            dbFareRule,
                            null
                        );
                    }
                });
                ////////////////////////////////////////////////////////////////////////////////////////////////
            }
        }

        flushLogBuffer();

        for (const agencyBundle of Object.values(agencies)) {
            await batchUpsertData(agencyBundle.gtfsData, agencyBundle.dbData);
        }
        agenciesFileList = {};

        const [systemNodes, agencyNodes]: [SystemNode[], AgencyNode[]] =
            await fetchSystemAndAgencyNodesFromDB();
        if (
            agencyNodes.some((agencyNode) => agencyNode.systemParentNode === null)
        ) {
            await createSystemNodes(agencyNodes, systemNodes);
        }

        await addMissingTransitTimeForAgencyNode();

        // Clean up tempFiles directory after all sync operations
        await cleanupTempFiles();

        //console.log("✅DB Synced Finished")
    } catch (error: any) {
        process.send!(`status:Error-${error.message}`);
        console.log("catch 1", error);
        throw error;
    }
}

async function batchUpsertData(
    gtfsAgency: Agency,
    dbAgency: Agency | null
): Promise<void> {
    const agencyNodeRepository = new AgencyNodeRepository();
    const zoneRepository = new ZonesRepository();
    const calendarServiceRepository = new CalendarServiceRepository();
    const calendarServiceDateRepository = new CalendarServiceDateRepository();
    const routeRepository: RouteRepository = new RouteRepository();
    const tripRepository: TripRepository = new TripRepository();
    const tripNodeRepository: TripNodeRepository = new TripNodeRepository();
    const fareAttributeRepository: FareAttributesRepository =
        new FareAttributesRepository();
    const fareRiderCategoryRepository: FareRiderCategoryRepository =
        new FareRiderCategoryRepository();
    const fareRuleRepository: FareRulesRepository = new FareRulesRepository();
    const agencyAccountRepository: AgencyAccountRepository =
        new AgencyAccountRepository();
    const accountRepository: AccountRepository = new AccountRepository();
    const userRepository: UserRepository = new UserRepository();
    const shapeRepository: ShapeRepository = new ShapeRepository();
    const shapePointRepository: ShapePointRepository = new ShapePointRepository();

    const transaction = await sequelize.transaction();

    try {
        ///////////////////////////////////////////// Sync Account, AgencyAccount, User ///////////////////////////////////////////////

        if (
            gtfsAgency.syncOperationType === OperationType.Update ||
            gtfsAgency.syncOperationType === OperationType.Add
        ) {
            await agencyAccountRepository.upsertAgencyAccount(
                {
                    agencyAccountId: gtfsAgency.agencyId,
                    agencyName: gtfsAgency.agencyName,
                    // timeZone: gtfsAgency.timeZone,
                    phoneNumber: gtfsAgency.phoneNumber,
                    lastUpdatedDate: gtfsAgency.lastUpdatedDate,
                    isGtfs: gtfsAgency.isGTFS, // Manual uploads are non-GTFS, API calls are GTFS
                },
                transaction
            );

            const [account, isAccountCreated] = await accountRepository.findOrCreate(
                {agencyAccountId: gtfsAgency.agencyId}, // Ensure Account is linked to Agency
                {agencyAccountId: gtfsAgency.agencyId}, // Insert if not exists
                transaction
            );
            if (isAccountCreated) {
                await userRepository.upsertUser(
                    {
                        roleId: 3,
                        password: dbAgency?.password ?? gtfsAgency.password,
                        email: dbAgency?.emailAddress ?? gtfsAgency.emailAddress,
                        accountId: account.accountId,
                    },
                    {},
                    transaction
                );
                gtfsAgency.accountId = account.accountId;
            }
        }

        ///////////////////////////////////////////// Sync Zones ///////////////////////////////////////////////

        const zonesToUpsert: Record<string, any>[] = [];
        for (const zone of gtfsAgency.zones) {
            if (
                zone.syncOperationType === OperationType.Add ||
                zone.syncOperationType === OperationType.Update
            ) {
                zonesToUpsert.push({
                    zoneId: zone.zoneId,
                    zoneName: zone.zoneName,
                    accountId: gtfsAgency.accountId,
                });
            }
        }
        await zoneRepository.batchUpsertZones(
            zonesToUpsert,
            true,
            ["zoneId", "accountId"],
            ["zoneName"],
            [],
            transaction
        );

        ///////////////////////////////////////////// Sync Calendar Services & Service Dates ///////////////////////////////////////////////

        let calendarServicesToUpsert: CalendarService[] = [];
        let calendarServiceDatesToAdd: CalendarServiceDate[] = [];

        for (const calendarService of gtfsAgency.calendarServices) {
            if (
                calendarService.syncOperationType === OperationType.Add ||
                calendarService.syncOperationType === OperationType.Update
            ) {
                calendarServicesToUpsert.push(calendarService);
            }

            for (const calendarServiceDate of calendarService.calendarServiceDates) {
                if (calendarServiceDate.syncOperationType === OperationType.Add) {
                    calendarServiceDatesToAdd.push(calendarServiceDate);
                }
            }
        }

        let createdCalendarServices: Map<string, Record<string, any>> | null =
            await calendarServiceRepository.batchUpsertCalendarServices(
                calendarServicesToUpsert.map((calendarService: CalendarService) => ({
                    calendarServiceId: calendarService.calendarServiceId,
                    serviceDescription: calendarService.serviceDescription,
                    accountId: gtfsAgency.accountId,
                })),
                true,
                ["calendarServiceId", "accountId"],
                ["serviceDescription"],
                [],
                transaction
            );
        calendarServicesToUpsert.forEach((calendarService) => {
            calendarService.serviceId = createdCalendarServices.get(calendarService.calendarServiceId)?.id ?? NaN;
        });

        await calendarServiceDateRepository.batchImportCalendarServiceDates(
            calendarServiceDatesToAdd.map(
                (calendarServiceDate: CalendarServiceDate) => ({
                    serviceId:
                        calendarServiceDate?.calendarService?.serviceId ?? null,
                    serviceDate: calendarServiceDate.serviceDate,
                })
            ),
            transaction
        );

        /////////////////////////////////////////////// Sync Shapes & Shape Points ///////////////////////////////////////////////

        let shapesToAdd: Shape[] = [];
        let shapePointsToAdd: ShapePoint[] = [];

        for (const shape of gtfsAgency.shapes) {
            if (shape.syncOperationType === OperationType.Add) {
                shapesToAdd.push(shape);
            }
            for (const shapePoint of shape.shapePoints) {
                if (shapePoint.syncOperationType === OperationType.Add) {
                    shapePointsToAdd.push(shapePoint);
                }
            }
        }

        let createdShapes: Map<string, Record<string, any>> | null =
            await shapeRepository.batchImportShapes(
                shapesToAdd.map((shape: Shape) => ({
                    shapeId: shape.shapeId,
                    accountId: gtfsAgency.accountId,
                    // agencyAccountId: gtfsAgency.agencyId,
                })),
                transaction
            );
        shapesToAdd.forEach((shape) => {
            shape.id = createdShapes.get(shape.shapeId)?.id ?? NaN;
        });

        for (let batch = 0; batch < shapePointsToAdd.length; batch = batch + 5000) {
            await shapePointRepository.batchImportShapePoints(
                shapePointsToAdd
                    .slice(batch, batch + 5000)
                    .map((shapePoint: ShapePoint) => ({
                        shapeId: shapePoint.shape?.id ?? null,
                        latitude: shapePoint.latitude,
                        longitude: shapePoint.longitude,
                        sequence: shapePoint.sequence,
                        distanceTravelled: shapePoint.distanceTravelled,
                    })),
                transaction
            );
        }

        /////////////////////////// Sync Fare Attributes & Fare Rider Categories ///////////////////////////

        let fareAttributesToUpsert: FareAttribute[] = [];
        let fareRiderCategoriesToUpsert: FareRiderCategory[] = [];

        for (const fareAttribute of gtfsAgency.fareAttributes) {
            if (
                fareAttribute.syncOperationType === OperationType.Add ||
                fareAttribute.syncOperationType === OperationType.Update
            ) {
                fareAttributesToUpsert.push(fareAttribute);
            }

            for (const fareRiderCategory of fareAttribute.fareRiderCategories) {
                if (
                    fareRiderCategory.syncOperationType === OperationType.Add ||
                    fareRiderCategory.syncOperationType === OperationType.Update
                ) {
                    fareRiderCategoriesToUpsert.push(fareRiderCategory);
                }
            }
        }

        await fareAttributeRepository.batchUpsertFareAttributes(
            fareAttributesToUpsert.map((fareAttribute: FareAttribute) => ({
                fareId: fareAttribute.fareId,
                price: fareAttribute.price,
                currencyType: fareAttribute.currencyType,
                paymentMethod: fareAttribute.paymentMethod,
                transfersAllowed: fareAttribute.transfersAllowed,
                transferDuration: fareAttribute.transferDuration,
                agencyAccountId: gtfsAgency.agencyId,
            })),
            true,
            ["fareId", "agencyAccountId"],
            [
                "price",
                "currencyType",
                "paymentMethod",
                "transfersAllowed",
                "transferDuration",
            ],
            [],
            transaction
        );

        let createdFareRiderCategories: Map<
            string,
            Record<string, any>
        > = await fareRiderCategoryRepository.batchUpsertFareRiderCategories(
            fareRiderCategoriesToUpsert.map(
                (fareRiderCategory: FareRiderCategory) => ({
                    fareCategoryId: fareRiderCategory.fareCategoryId || null,
                    riderCategoryId: fareRiderCategory.riderCategoryId,
                    riderCategoryDescription: fareRiderCategory.riderCategoryDescription,
                    price: fareRiderCategory.price,
                    fareId: fareRiderCategory.fareId,
                })
            ),
            true,
            ["fareCategoryId"],
            ["riderCategoryDescription", "price"],
            [],
            transaction
        );

        fareRiderCategoriesToUpsert.forEach((fareRiderCategory) => {
            if (fareRiderCategory.syncOperationType === OperationType.Add) {
                let key = `${fareRiderCategory.riderCategoryId}_${fareRiderCategory.fareId}`;
                fareRiderCategory.fareCategoryId =
                    createdFareRiderCategories.get(key)?.fareCategoryId ?? NaN;
            }
        });

        /////////////////////////////////////////////Agency Stops///////////////////////////////////////////////

        let agencyNodesToUpsert: AgencyNode[] = [];
        for (const agencyNode of gtfsAgency.agencyNodes) {
            if (
                agencyNode.syncOperationType === OperationType.Add ||
                agencyNode.syncOperationType === OperationType.Update
            ) {
                agencyNodesToUpsert.push(agencyNode);
            }
        }

        let createdNodes: Map<
            string,
            Record<string, any>
        > = await agencyNodeRepository.batchUpsertAgencyNodes(
            agencyNodesToUpsert
                .map((agencyNode: AgencyNode) => {
                    if (agencyNode.agencyNodeType === "STATION") {
                        return {
                            id: agencyNode.id || null,
                            agencyAccountId: gtfsAgency.agencyId,
                            agencyParentNodeId: agencyNode.agencyParentNode?.id || null,
                            zoneId: agencyNode.zoneId,
                            agencyNodeId: agencyNode.agencyNodeId,
                            agencyNodeName: agencyNode.agencyNodeName,
                            description: agencyNode.description,
                            latitude: agencyNode.latitude,
                            longitude: agencyNode.longitude,
                            agencyNodeType: agencyNode.agencyNodeType,
                        };
                    }
                    return {};
                })
                .filter((nodeFilter) => Object.keys(nodeFilter).length > 0),
            true,
            ["agencyNodeId", "agencyAccountId"],
            [
                "agencyParentNodeId",
                "zoneId",
                "agencyNodeName",
                "description",
                "latitude",
                "longitude",
                "agencyNodeType",
            ],
            ["id", "agencyNodeId"],
            [],
            transaction
        );
        agencyNodesToUpsert.forEach((agencyNode) => {
            if (
                agencyNode.agencyNodeType === "STATION" &&
                agencyNode.syncOperationType === OperationType.Add
            ) {
                agencyNode.id = createdNodes.get(agencyNode.agencyNodeId)?.id ?? NaN;
            }
        });

        createdNodes = await agencyNodeRepository.batchUpsertAgencyNodes(
            agencyNodesToUpsert
                .map((agencyNode: AgencyNode) => {
                    if (agencyNode.agencyNodeType !== "STATION") {
                        return {
                            id: agencyNode.id || null,
                            agencyAccountId: gtfsAgency.agencyId,
                            agencyParentNodeId: agencyNode.agencyParentNode?.id || null,
                            zoneId: agencyNode.zoneId,
                            agencyNodeId: agencyNode.agencyNodeId,
                            agencyNodeName: agencyNode.agencyNodeName,
                            description: agencyNode.description,
                            latitude: agencyNode.latitude,
                            longitude: agencyNode.longitude,
                            agencyNodeType: agencyNode.agencyNodeType,
                        };
                    }
                    return {};
                })
                .filter((nodeFilter) => Object.keys(nodeFilter).length > 0),
            true,
            ["agencyNodeId", "agencyAccountId"],
            [
                "agencyParentNodeId",
                "zoneId",
                "agencyNodeName",
                "description",
                "latitude",
                "longitude",
                "agencyNodeType",
            ],
            ["id", "agencyNodeId"],
            [],
            transaction
        );
        agencyNodesToUpsert.forEach((agencyNode) => {
            if (
                agencyNode.agencyNodeType !== "STATION" &&
                agencyNode.syncOperationType === OperationType.Add
            ) {
                agencyNode.id = createdNodes.get(agencyNode.agencyNodeId)?.id ?? NaN;
            }
        });

        ///////////////////////////////////////////////Routes///////////////////////////////////////////////

        //Find routes that need to be added
        let routesToUpsert: Route[] = [];
        let tripsToUpsert: Trip[] = [];
        let tripNodesToAdd: TripNode[] = [];
        let tripNodesToUpdate: TripNode[] = [];

        for (const agencyRoute of gtfsAgency.routes) {
            if (
                agencyRoute.syncOperationType === OperationType.Add ||
                agencyRoute.syncOperationType === OperationType.Update
            ) {
                routesToUpsert.push(agencyRoute);
            }
            for (const trip of agencyRoute.trips) {
                if (
                    trip.syncOperationType === OperationType.Add ||
                    trip.syncOperationType === OperationType.Update
                ) {
                    tripsToUpsert.push(trip);
                }
                for (const tripNode of trip.tripNodes) {
                    if (tripNode.syncOperationType === OperationType.Add) {
                        tripNodesToAdd.push(tripNode);
                    } else if (tripNode.syncOperationType === OperationType.Update) {
                        tripNodesToUpdate.push(tripNode);
                    }
                }
            }
        }

        let createdRoutes: Map<
            string,
            Record<string, any>
        > = await routeRepository.batchUpsertRoutes(
            routesToUpsert.map((route: Route) => ({
                id: route.id || null,
                routeId: route.routeId,
                routeLongName: route.routeLongName,
                routeShortName: route.routeShortName,
                routeDescription: route.routeDescription,
                routeColor: route.routeColor,
                routeType: route.routeType,
                category: route.category,
                subCategory: route.subcategory,
                runningWay: route.runningWay,
                dbmTag: route.dbmTag,
                accountId: gtfsAgency.accountId,
            })),
            true,
            ["routeId", "accountId"],
            [
                "routeShortName",
                "routeLongName",
                "routeType",
                "routeColor",
                "routeDescription",
                "category",
                "subCategory",
                "runningWay",
                "dbmTag",
            ],
            [],
            transaction
        );
        routesToUpsert.forEach((route) => {
            if (route.syncOperationType === OperationType.Add) {
                route.id = createdRoutes.get(route.routeId)?.id ?? NaN;
            }
        });

        ///////////////////////////////////////////////Trips///////////////////////////////////////////////
        let createdTrips: Map<
            string,
            Record<string, any>
        > = await tripRepository.batchUpsertTrips(
            tripsToUpsert.map((trip: Trip) => ({
                id: trip.id || null,
                tripId: trip.tripId,
                tripName: trip.tripName,
                departureTime: trip.departureTime,
                capacity: trip.capacity,
                maxWait: trip.maxWait,
                status: trip.status,
                fixedTrip: trip.fixedTrip,
                departureFlexibility: trip.departureFlexibility,
                headSign: trip.headSign,
                direction: trip.direction,
                shapeId: trip.shape?.id ?? null,
                serviceId: trip.calendarService?.serviceId ?? null,
                routeId: trip.route?.id ?? null,
                // tripTemplateId: trip.tripTemplateId,
                originNodeId: trip.originNode?.id ?? null,
                destinationNodeId: trip.destinationNode?.id ?? null,
            })),
            true,
            ["tripId", "routeId"],
            [
                "tripName",
                "departureTime",
                "capacity",
                "maxWait",
                "status",
                "fixedTrip",
                "departureFlexibility",
                "headSign",
                "direction",
                "shapeId",
                "serviceId",
                "tripTemplateId",
                "originNodeId",
                "destinationNodeId",
            ],
            [],
            transaction
        );
        tripsToUpsert.forEach((trip) => {
            if (trip.syncOperationType === OperationType.Add) {
                trip.id = createdTrips.get(trip.tripId)?.id ?? NaN;
            }
        });

        ///////////////////////////////////////////////Trip Nodes///////////////////////////////////////////////
        for (
            let batch = 0;
            batch < tripNodesToUpdate.length;
            batch = batch + MAX_BATCH_SIZE
        ) {
            await processBatch(
                tripNodesToUpdate.slice(batch, batch + MAX_BATCH_SIZE),
                tripNodeRepository,
                transaction,
                false
            );
        }
        for (
            let batch = 0;
            batch < tripNodesToAdd.length;
            batch = batch + MAX_BATCH_SIZE
        ) {
            await processBatch(
                tripNodesToAdd.slice(batch, batch + MAX_BATCH_SIZE),
                tripNodeRepository,
                transaction
            );
        }

        /////////////////////////////////////////////// Sync Fare Rules (Add only) ///////////////////////////////////////////////
        let fareRulesToAdd: FareRule[] = [];
        for (const fareRule of gtfsAgency.fareRules) {
            if (fareRule.syncOperationType === OperationType.Add) {
                fareRulesToAdd.push(fareRule);
            }
        }
        let createdFareRulesArray = await fareRuleRepository.batchImportFareRules(
            fareRulesToAdd.map((fareRule: FareRule) => ({
                fareId: fareRule.fareId,
                routeId: fareRule?.route?.id,
                originZoneId: fareRule.originZoneId,
                containsId: fareRule.containsId,
                destinationZoneId: fareRule.destinationZoneId,
            })),
            transaction
        );
        let createdFareRules: Map<string, Record<string, any>> = new Map(
            createdFareRulesArray.map((fareRule) => [fareRule.fareId, fareRule])
        );
        fareRulesToAdd.forEach((fareRule) => {
            const createdFareRule = createdFareRules.get(fareRule.fareId);
            if (createdFareRule) {
                fareRule.fareRuleId = createdFareRule.fareRuleId ?? NaN;
            }
        });

        //////////////////////////////// Delete data which is in a database but not in GTFS ////////////////////////////////
        if (dbAgency) {
            const tripNodesToDelete = [];
            const tripsToDelete = [];
            const routesToDelete = [];
            for (const route of dbAgency!.routes) {
                if (route.syncOperationType === OperationType.Delete) {
                    routesToDelete.push(route.id);
                }
                for (const trip of route.trips) {
                    if (trip.syncOperationType === OperationType.Delete) {
                        tripsToDelete.push(trip.id);
                    }
                    for (const tripNode of trip.tripNodes) {
                        if (tripNode.syncOperationType === OperationType.Delete) {
                            tripNodesToDelete.push(tripNode.tripNodeId);
                        }
                    }
                }
            }

            const agencyNodesToDelete = [];
            for (const agencyNode of dbAgency!.agencyNodes) {
                if (agencyNode.syncOperationType === OperationType.Delete) {
                    agencyNodesToDelete.push(agencyNode.id);
                }
            }

            const calendarServicesToDelete = [];
            const calendarServiceDatesToDelete = [];
            for (const calendarService of dbAgency!.calendarServices) {
                if (calendarService.syncOperationType === OperationType.Delete) {
                    calendarServicesToDelete.push(calendarService.calendarServiceId);
                } else {
                    for (const calendarServiceDate of calendarService.calendarServiceDates) {
                        if (
                            calendarServiceDate.syncOperationType === OperationType.Delete
                        ) {
                            calendarServiceDatesToDelete.push(
                                calendarServiceDate.calendarServiceDateId
                            );
                        }
                    }
                }
            }

            const shapesToDelete = [];
            const shapePointsToDelete = [];
            for (const shape of dbAgency!.shapes) {
                if (shape.syncOperationType === OperationType.Delete) {
                    shapesToDelete.push(shape.id);
                } else {
                    for (const shapePoint of shape.shapePoints) {
                        if (shapePoint.syncOperationType === OperationType.Delete) {
                            shapePointsToDelete.push(shapePoint.shapePointId);
                        }
                    }
                }
            }

            const fareRulesToDelete = [];
            for (const fareRule of dbAgency!.fareRules) {
                if (fareRule.syncOperationType === OperationType.Delete) {
                    fareRulesToDelete.push(fareRule.fareRuleId);
                }
            }

            const fareAttributesToDelete = [];
            for (const fareAttribute of dbAgency!.fareAttributes) {
                if (fareAttribute.syncOperationType === OperationType.Delete) {
                    fareAttributesToDelete.push(fareAttribute.fareId);
                }
            }

            const zonesToDelete = [];
            for (const zone of dbAgency!.zones) {
                if (zone.syncOperationType === OperationType.Delete) {
                    zonesToDelete.push(zone.zoneId);
                }
            }

            if (fareRulesToDelete.length) {
                await fareRuleRepository.deleteFareRules({
                    where: {fareRuleId: fareRulesToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }

            if (fareAttributesToDelete.length) {
                await fareAttributeRepository.deleteFareAttributes({
                    where: {fareId: fareAttributesToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }

            if (routesToDelete.length) {
                await routeRepository.deleteRoute({
                    where: {id: routesToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }

            if (tripsToDelete.length) {
                await tripRepository.deleteTrip({
                    where: {id: tripsToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }

            const BATCH_SIZE = 5000;
            for (let i = 0; i < tripNodesToDelete.length; i += BATCH_SIZE) {
                const batch = tripNodesToDelete.slice(i, i + BATCH_SIZE); // Get batch of 5000
                await tripNodeRepository.deleteTripNode({
                    where: {tripNodeId: batch},
                    ...(transaction ? {transaction} : {}),
                });
            }

            if (calendarServiceDatesToDelete.length) {
                await calendarServiceDateRepository.deleteCalendarServiceDate({
                    where: {calendarServiceDateId: calendarServiceDatesToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }

            if (calendarServicesToDelete.length) {
                await calendarServiceRepository.deleteCalendarService({
                    where: {calendarServiceId: calendarServicesToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }

            if (shapePointsToDelete.length) {
                await shapePointRepository.deleteShapePoint({
                    where: {shapePointId: shapePointsToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }

            if (shapesToDelete.length) {
                await shapeRepository.deleteShape({
                    where: {id: shapesToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }

            if (agencyNodesToDelete.length) {
                await agencyNodeRepository.deleteAgencyNode(
                    {id: agencyNodesToDelete},
                    {
                        ...(transaction ? {transaction} : {}),
                    }
                );
            }

            if (zonesToDelete.length) {
                await zoneRepository.deleteZones({
                    where: {zoneId: zonesToDelete},
                    ...(transaction ? {transaction} : {}),
                });
            }
        }

        /////////////////////////////////////////////// Sync Agency time to latest and update isGtfs flag ///////////////////////////////////////////////
        await new AgencyAccountRepository().updateAgencyAccount(
            {
                lastUpdatedDate: gtfsAgency.lastUpdatedDate,
                // isGtfs: !gtfsAgency.isGTFS, // Update isGtfs flag: Manual uploads are non-GTFS, API calls are GTFS
            },
            {
                agencyAccountId: gtfsAgency.agencyId,
            },
            transaction
        );
        await transaction.commit();
    } catch (error: any) {
        console.log("catch 2", error);
        await transaction.rollback();
        process.send!(`status:Error-${error.message}`);
        // await new Promise((resolve) => setTimeout(resolve, 3000));
        throw error;
    }
}

async function processBatch(
    batchData: TripNode[],
    tripNodeRepository: TripNodeRepository,
    transaction: Transaction,
    insertOperation: boolean = true
): Promise<void> {
    let createdTripNodes: Array<Record<string, any>> =
        await tripNodeRepository.batchUpsertTripNodes(
            batchData.map((tripNode: TripNode) => ({
                tripNodeId: tripNode.tripNodeId || null,
                tripId: tripNode.trip!.id,
                agencyNodeId: tripNode.agencyNode?.id ?? null,
                arrivalTime: tripNode.arrivalTime ?? null,
                departureTime: tripNode.departureTime ?? null,
                rank: tripNode.rank,
                cumDistance: tripNode.cumDistance,
                cumTime: tripNode.cumTime,
                status: tripNode.status,
                arrivalDay: tripNode.arrivalDay,
                departureDay: tripNode.departureDay,
            })),
            insertOperation,
            !insertOperation ? ["tripId", "rank"] : [],
            !insertOperation
                ? [
                    "agencyNodeId",
                    "arrivalTime",
                    "departureTime",
                    "cumDistance",
                    "status",
                    "arrivalDay",
                    "departureDay",
                ]
                : [],
            [],
            transaction
        );
    batchData.forEach((tripNodeData) => {
        if (tripNodeData.syncOperationType === OperationType.Add) {
            let matchedTripNode = createdTripNodes.find(
                (node) =>
                    node.tripId === tripNodeData.tripId && node.rank === tripNodeData.rank
            );
            if (matchedTripNode) {
                tripNodeData.tripNodeId = matchedTripNode.tripNodeId;
            }
        }
    });
}

export async function addMissingTransitTimeForAgencyNode() {
    // const NODE_TYPES: Array<string> = ["STOP(AGENCY)", "PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC", "BOARDING_AREA"]

    // const agencyAccounts: Array<AgencyAccountDto> = await new AgencyAccountRepository().findAgencyAccounts({
    //     where: {
    //         agencyAccountId: {
    //             [Op.ne]: "AZ"
    //         }
    //     },
    //     attributes: ["agencyAccountId"]
    // });


    // await new NodeTemplateRepository().batchImportNodeTemplates(
    //     [
    //         ...(
    //             await Promise.all(
    //                 agencyAccounts.map(async (agencyAccount: AgencyAccountDto) => {
    //                     return Promise.all(
    //                         NODE_TYPES.map(async (nodeType: string) => {
    //                             return {
    //                                 agencyAccountId: agencyAccount.agencyAccountId,
    //                                 agencyNodeType: nodeType,
    //                                 riderTransitTime: 5,
    //                                 driverTransitTime: 5,
    //                                 priority: 1,
    //                                 description: null,
    //                             };
    //                         })
    //                     );
    //                 })
    //             )
    //         ).flat(),
    //         ...((await new AgencyAccountRepository().findAgencyAccountByPK("AZ")) ?
    //                 [{
    //                     agencyAccountId: "AZ",
    //                     agencyNodeType: "STOP(AZ3)",
    //                     riderTransitTime: 5,
    //                     driverTransitTime: 5,
    //                     priority: 1,
    //                     description: null,
    //                 }] : []
    //         )
    //     ],
    //     {
    //         ignoreDuplicates: true,
    //         conflictAttributes:
    //             ["agencyAccountId", "agencyNodeType"],
    //     }
    // )

    if (!(await new NodeTemplateRepository().findNodeTemplate({
        where: {
            nodeTemplateId: "0198e0c5-78d2-714d-90ec-c899a16365eb"
        }
    }))) {
        await new NodeTemplateRepository().createNodeTemplate({
            nodeTemplateId: "0198e0c5-78d2-714d-90ec-c899a16365eb",
            description: 'Default Node Template',
            riderTransitTime: 5,
            driverTransitTime: 5,
            priority: 1
        }, {});
    }

    // Now we will be updating the agency nodes which don't have the nodeTemplateId and assign them the default node
    // template id from node templates

    await new AgencyNodeRepository().updateAgencyNode(
        {
            nodeTemplateId: "0198e0c5-78d2-714d-90ec-c899a16365eb"
        },
        {
            nodeTemplateId: null
        }
    );

    // ✅ SYNC COMPLETED SUCCESSFULLY
    //console.log("\n✅ === GTFS TO DB SYNC COMPLETED SUCCESSFULLY ===");

    // Clean up tempFiles directory
    await cleanupTempFiles();

    // Set dBSync to true to prevent another sync today (unless manually triggered again)
    // Persist to file so other processes see the updated value
    await persistDBSyncFlag(true);
    //console.log("[gtfsToDbSync] ✅ dBSync set to true - sync completed for today");
}

/**
 * Clean up tempFiles directory after sync operations
 */
async function cleanupTempFiles(): Promise<void> {
    try {
        const tempDir = path.join(__dirname, '..', 'tempFiles', 'uploads');
        //console.log(`[cleanupTempFiles] Cleaning up tempFiles directory: ${tempDir}`);

        if (fsSync.existsSync(tempDir)) {
            const files = fsSync.readdirSync(tempDir);
            // console.log(`[cleanupTempFiles] Found ${files.length} files to clean up`);

            for (const file of files) {
                const filePath = path.join(tempDir, file);
                if (file.endsWith('.zip')) {
                    fsSync.unlinkSync(filePath);
                    //console.log(`[cleanupTempFiles] ✅ Deleted: ${file}`);
                }
            }

            // console.log(`[cleanupTempFiles] ✅ TempFiles directory cleaned up successfully`);
        } else {
            // console.log(`[cleanupTempFiles] TempFiles directory does not exist: ${tempDir}`);
        }
    } catch (error: any) {
        console.error(`[cleanupTempFiles] ❌ Error cleaning up tempFiles:`, error);
        // Don't throw error as this is cleanup - log and continue
    }
}


(async () => {
    try {
        await gtfsToDbSync();
        process.exit(0)

    } catch (error: any) {
        console.log("catch 3", error);
        process.send!(`status:Error-${error.message}`);
        process.exit(1)
    }
})();
