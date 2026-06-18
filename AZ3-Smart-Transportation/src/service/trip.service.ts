import dotenv from "dotenv";
import {
    CalculatedTrip,
    CalendarServiceDto,
    ClassifiedTrip,
    ClassifiedTripLeg,
    Coordinate,
    CustomError,
    FareRuleDto,
    FlexRouteRequestBody,
    MetricClassifiedTrip,
    OsrmCoordinates,
    PatronMappingAgencyRiderCategoryDto,
    SearchType,
    SessionDto,
    ShapeDto,
    TripDetail,
    TripDto,
    TripNodeAssociatedTripDto,
    TripNodeDto,
    TripOption,
} from "../util/interface.utility";

import {TripRepository} from "../database_configuration/repository/trip.repository";
import {SessionRepository} from "../database_configuration/repository/session.repository";
import {FareRulesRepository} from "../database_configuration/repository/fareRules.repository";
import {
    PatronMappingAgencyRiderCategoryRepository
} from "../database_configuration/repository/patronMappingAgencyRiderCategory.repository";
import path from "path";
import fsPromises from "fs/promises";
import {Op, Sequelize} from "sequelize";
// import util from "util";
import {RouteRepository} from "../database_configuration/repository/route.repository";
import KeyDB from "../database_configuration/redis.db";
import {
    cleanDuplicateCoordinates,
    findNearestNode,
    findNodesOfInterestInAreaWithinRange,
    generateRandomToken,
    getAgencyLogos,
    getAgencyMeta,
    getRouteLine,
    getTravelMetric,
    reverseGeocodeCoordinates,
} from "../util/helper.utility";
import {lineString, nearestPointOnLine, point} from "@turf/turf";
import {AgencyNodeRepository} from "../database_configuration/repository/agencyNode.repository";
import {SavedAddressRepository} from "../database_configuration/repository/savedAddress.repository";
import {ShapePointRepository} from "../database_configuration/repository/shapePoint.repository";
import {AccountRepository} from "../database_configuration/repository/account.repository";
import fs from "fs";
import {RiderDriverRouteMatchingStrategy} from "./driverRiderMatchingAlgorithm/riderDriverRouteMatchingStrategy.class";
import {v7} from "uuid";
import {DateTime} from "luxon";
import crypto from "crypto";
import {CalendarServiceRepository} from "../database_configuration/repository/calendarService.repository";
import {ShapeRepository} from "../database_configuration/repository/shape.repository";
import {encode} from "@googlemaps/polyline-codec";
import ProcessSocket from "../util/socketProcess.utility";

import {sequelize} from "../database_configuration/pg.db";
import {TripPassengerRepository} from "../database_configuration/repository/tripPassenger.repository";
import {RiderTripRepository} from "../database_configuration/repository/riderTrip.repository";
import {RideMetadataRepository} from "../database_configuration/repository/rideMetadata.repository";
import {TripNodeRepository} from "../database_configuration/repository/tripNode.repository";
import {neo4jDriver} from "../database_configuration/neo4j.db";
import neo4j from "neo4j-driver";
import {DBSummaryService} from "./dbsummary.service";
import {ACCESS_EGRESS_RIDE_ON_DEMAND_MILES, CROW_WALK_SPEED_MPS, MAX_INTER_TRANSFER_WALK_MINUTES} from "../util/shared/travel.constants";
import {getDistance} from "geolib";
import {RaptorClientService} from "./raptor/raptorClient.service";

dotenv.config({quiet: true});

export class TripService {
    private tripRepository: TripRepository;
    private sessionRepository: SessionRepository;
    private fareRuleRepository: FareRulesRepository;
    private patronFareMappingRepository: PatronMappingAgencyRiderCategoryRepository;
    private savedAddressRepository: SavedAddressRepository;

    private riderTripRepository: RiderTripRepository;
    private rideMetadataRepository: RideMetadataRepository;
    private tripPassengerRepository: TripPassengerRepository;
    private tripNodeRepository: TripNodeRepository;
    private readonly raptorClient = new RaptorClientService();

    constructor() {
        this.tripRepository = new TripRepository();
        this.sessionRepository = new SessionRepository();
        this.fareRuleRepository = new FareRulesRepository();
        this.patronFareMappingRepository = new PatronMappingAgencyRiderCategoryRepository();
        this.savedAddressRepository = new SavedAddressRepository();

        this.riderTripRepository = new RiderTripRepository();
        this.rideMetadataRepository = new RideMetadataRepository();
        this.tripRepository = new TripRepository();
        this.tripPassengerRepository = new TripPassengerRepository();
        this.tripNodeRepository = new TripNodeRepository();


    }

    private normalizeSearchBasis(value: SearchType | string | number | null | undefined): SearchType {
        const numericValue = Number(value);
        if (
            value === SearchType.AgencyNode ||
            value === "AgencyNode" ||
            (!Number.isNaN(numericValue) && numericValue === SearchType.AgencyNode)
        ) {
            return SearchType.AgencyNode;
        }
        return SearchType.Address;
    }

    /**
     * Normalize time string to HH:mm:ss format (no timezone, no date)
     * Handles ISO datetime strings like "2025-01-15T14:30:00Z" or simple times like "14:30:00"
     * Returns null if the input is null/undefined/empty
     */
    private normalizeTimeToHHMMSS(timeValue: string | null | undefined): string | null {
        if (!timeValue || typeof timeValue !== 'string') {
            return null;
        }

        let timeStr = timeValue.trim();
        if (!timeStr) {
            return null;
        }

        // Strip ISO date prefix (e.g., "2025-08-22T14:05:00Z" → "14:05:00")
        if (timeStr.includes('T')) {
            const parts = timeStr.split('T');
            timeStr = parts[1] || parts[0];
        }

        // Strip fractional seconds and trailing Z or timezone offset
        timeStr = timeStr.replace(/\.\d+/, ''); // Remove .123 fractional seconds
        timeStr = timeStr.replace(/Z$/, ''); // Remove trailing Z
        timeStr = timeStr.replace(/[+-]\d{2}:\d{2}$/, ''); // Remove +00:00 or -08:00

        // If already in HH:mm:ss format, validate and return
        const hhmmssPattern = /^\d{1,2}:\d{2}:\d{2}$/;
        if (hhmmssPattern.test(timeStr)) {
            const [hh, mm, ss] = timeStr.split(':');
            const hours = parseInt(hh, 10);
            const minutes = parseInt(mm, 10);
            const seconds = parseInt(ss, 10);

            if (hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60 && seconds >= 0 && seconds < 60) {
                return `${hh.padStart(2, '0')}:${mm}:${ss}`;
            }
        }

        // If in HH:mm format, append :00
        const hhmmPattern = /^\d{1,2}:\d{2}$/;
        if (hhmmPattern.test(timeStr)) {
            const [hh, mm] = timeStr.split(':');
            return `${hh.padStart(2, '0')}:${mm}:00`;
        }

        // If we get here, format is unrecognized - return null rather than bad data
        console.warn(`Unable to normalize time value to HH:mm:ss: "${timeValue}"`);
        return null;
    }


    async listLogFileNames(): Promise<Record<string, any>> {
        const logDirPath = path.join(
            __dirname,
            "..",
            "util",
            "logs",
            "tripSearchAlgorithmLogs"
        );
        const files = await fsPromises.readdir(logDirPath);

        const withMeta = await Promise.all(
            files.map(async (file) => {
                const stats = await fsPromises.stat(path.join(logDirPath, file));
                return {file, ctimeMs: stats.ctimeMs};
            })
        );

        withMeta.sort((a, b) => b.ctimeMs - a.ctimeMs);

        const logFiles = withMeta.map(x => x.file).filter((file) => file.endsWith(".log"));
        const csvFiles = withMeta.map(x => x.file).filter((file) => file.endsWith(".csv"));
        const filteringFiles = csvFiles.filter(file => file.startsWith("search_filtering_logs-"));

        return {status: 200, data: {logFiles, csvFiles, filteringFiles}};
    }

    async patronHasFlexTrips(sessionToken: string): Promise<Record<string, any>> {

        // const session = await this.sessionRepository.findSession({
        //     attributes: [],
        //     where: {
        //         sessionToken,
        //     },
        //     include: [
        //         {
        //             association: "user",
        //             required: true,
        //             attributes: [],
        //             include: [
        //                 {
        //                     association: "account",
        //                     required: true,
        //                     attributes: ["accountId"],
        //                     include: [
        //                         {
        //                             association: "patronAccount",
        //                             required: true,
        //                             attributes: ["patronAccountId"],
        //                             include: [
        //                                 {
        //                                     association: "riderTrips",
        //                                     required: true,
        //                                     attributes: ["riderTripId", "departureTime", "arrivalTime"],
        //                                     where: {
        //                                         [Op.or]: {
        //                                             departureTime: {
        //                                                 [Op.between]: [
        //                                                     Sequelize.literal(`(NOW() AT TIME ZONE 'America/Los_Angeles')`),
        //                                                     Sequelize.literal(
        //                                                         `(date_trunc('day', NOW() AT TIME ZONE 'America/Los_Angeles')
        //                                                 + INTERVAL '4 days' - INTERVAL '1 second')`
        //                                                     ),
        //                                                 ],
        //                                             },
        //                                             arrivalTime: {
        //                                                 [Op.between]: [
        //                                                     Sequelize.literal(`(NOW() AT TIME ZONE 'America/Los_Angeles')`),
        //                                                     Sequelize.literal(
        //                                                         `(date_trunc('day', NOW() AT TIME ZONE 'America/Los_Angeles')
        //                                                 + INTERVAL '4 days' - INTERVAL '1 second')`
        //                                                     ),
        //                                                 ],
        //                                             },
        //                                         }
        //                                     },
        //                                 },
        //                             ],
        //                         },
        //                     ],
        //                 },
        //             ],
        //         },
        //     ],
        // });

        const session = await this.sessionRepository.findSession({
            attributes: ["sessionId"],
            where: {
                sessionToken,
            },
            include: [
                {
                    association: "user",
                    required: true,
                    attributes: ["userId"],
                    include: [
                        {
                            association: "account",
                            required: true,
                            attributes: ["patronAccountId"],
                            include: [
                                {
                                    association: "accountRoutes",
                                    attributes: ["id"],
                                    required: true
                                },
                            ],
                        },
                    ],
                },
            ],
        });


        if (!session?.user?.account?.accountRoutes) {
            return {status: 200, data: {flexRoutesScheduled: false}};
        }

        const trips: Array<TripDto> = await this.tripRepository.findTrips({
            where: {
                routeId: session?.user?.account?.accountRoutes.map(r => r.id) ?? [],
            },
            include: [
                {
                    association: "calendarService",
                    attributes: ["serviceId"],
                    include: [
                        {
                            association: "calendarServiceDates",
                            attributes: ["serviceDate"],
                            where: {
                                serviceDate: {
                                    [Op.between]: [
                                        Sequelize.literal(`(NOW() AT TIME ZONE 'America/Los_Angeles')::date`),
                                        Sequelize.literal(`((NOW() AT TIME ZONE 'America/Los_Angeles')::date + INTERVAL '2 days')`)
                                    ]
                                }
                            }
                        }
                    ]
                }
            ]
        });
        return {status: 200, data: {flexRoutesScheduled: !!trips.length}};
    }

    async deleteLogByName(fileName: string): Promise<Record<string, any>> {
        const logDirPath = path.join(
            __dirname,
            "..",
            "util",
            "logs",
            "tripSearchAlgorithmLogs"
        );
        const filePath = path.join(logDirPath, fileName);

        // Also attempt to delete the paired file (.log <-> .csv)
        const baseName = fileName.replace(/\.(log|csv)$/, "");
        const pairedExt = fileName.endsWith(".log") ? ".csv" : ".log";
        const pairedFilePath = path.join(logDirPath, `${baseName}${pairedExt}`);

        return fsPromises
            .unlink(filePath)
            .then(async () => {
                // Try to delete the paired file silently
                try {
                    await fsPromises.unlink(pairedFilePath);
                } catch (_) { /* ignore if not found */
                }
                return {
                    status: 200,
                    data: {message: "Log deleted successfully"},
                };
            })
            .catch(() => {
                throw new CustomError("File not found", 404);
            });
    }

    async downloadLogFiles(fileName: string): Promise<any> {
        const logFilePath = path.join(
            __dirname,
            "..",
            "util",
            "logs",
            "tripSearchAlgorithmLogs",
            fileName
        );
        const fileContent = await fsPromises.readFile(logFilePath);
        const isCsv = fileName.endsWith(".csv");

        return {
            status: 200,
            data: {
                file: fileContent,
                headers: {
                    "Content-Type": isCsv ? "text/csv" : "text/plain",
                    "Content-Disposition": `attachment; filename="${fileName}"`,
                },
            },
        };
    }

    async getTripPageCount(
        routeId: number | undefined,
        getCurrentTrips: number,
        agencyTripId: string | undefined,
        agencyNodeId: number | undefined
    ): Promise<any> {
        let tripsPassingThroughNode: Array<number> | undefined;

        if (agencyNodeId) {
            tripsPassingThroughNode = await this.tripRepository
                .findTrips({
                    include: [
                        {
                            association: "tripNodes",
                            where: {agencyNodeId},
                            attributes: [],
                            required: true,
                        },
                    ],
                    attributes: ["id"],
                    group: ["Trip.id"],
                })
                .then((trips) => trips.map((trip) => trip.id));
        }

        const parsedAz3TripId = agencyTripId ? parseInt(agencyTripId, 10) : NaN;
        const parsedTripFilterMode = Number.isFinite(Number(getCurrentTrips))
            ? Number(getCurrentTrips)
            : 0;
        const whereCondition: Record<string, any> = {
            ...(routeId && {routeId}),
            ...(parsedTripFilterMode > 0 && {
                [Op.and]: [
                    Sequelize.literal(`
                        EXISTS (
                            SELECT 1
                            FROM calendar_services cs INNER JOIN calendar_service_dates csd ON cs.service_id = csd.service_id
                            WHERE cs.service_id = "Trip".service_id
                            AND csd.service_date::date = (NOW() AT TIME ZONE 'America/Los_Angeles')::date
                        )
                    `),
                    ...(parsedTripFilterMode === 1
                        ? [Sequelize.literal(`
                            "Trip".departure_time BETWEEN
                                (CURRENT_TIMESTAMP AT TIME ZONE 'America/Los_Angeles')::time
                                AND
                                (LEAST(
                                    (CURRENT_TIMESTAMP AT TIME ZONE 'America/Los_Angeles' + INTERVAL '6 hours'),
                                    ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Los_Angeles')::date + INTERVAL '23:59:59')
                                ))::time
                        `)]
                        : []),
                ],
            }),
            ...(agencyTripId && {
                [Op.or]: [
                    {tripId: {[Op.iLike]: `%${agencyTripId.trim()}%`}},
                    ...(Number.isNaN(parsedAz3TripId) ? [] : [{id: parsedAz3TripId}]),
                ],
            }),
            ...(tripsPassingThroughNode && {id: tripsPassingThroughNode}),
        };

        const tripsCount = await this.tripRepository.countTrips({
            where: whereCondition,
        });
        return {status: 200, data: {tripsCount}};
    }

    async listTrips(
        pageNumber: number,
        _sessionToken: string,
        routeId: number | undefined,
        getCurrentTrips: number,
        agencyTripId: string | undefined,
        agencyNodeId: number | undefined
    ): Promise<Record<string, any>> {
        let tripsPassingThroughNode: Array<number> | undefined;

        if (agencyNodeId) {
            tripsPassingThroughNode = await this.tripRepository
                .findTrips({
                    include: [
                        {
                            association: "tripNodes",
                            where: {agencyNodeId},
                            attributes: [],
                        },
                    ],
                    attributes: ["id"],
                    distinct: true,
                })
                .then((trips) => trips.map((trip) => trip.id));
        }

        let maxRetries = 15;
        if (
            (await KeyDB.keys("*:*:*")).length < 1 &&
            (await KeyDB.get("fetchRealTimes"))
        ) {
            do {
                await new Promise((resolve) => setTimeout(resolve, 1000));
                maxRetries--;
            } while (
                (await KeyDB.keys("*:*:*")).length < 1 &&
                (await KeyDB.get("fetchRealTimes")) &&
                maxRetries > 0
                );
        }

        const route = routeId
            ? await new RouteRepository().findRouteByPK(routeId, {
                include: [
                    {association: "routeAccount", attributes: ["agencyAccountId"]},
                ],
            })
            : null;

        const agencyAccountId = route?.routeAccount?.agencyAccountId ?? "*";
        const routeKey = route ? route.routeId : "*";
        const cacheKeyPattern = `${agencyAccountId}:${routeKey}:*`;
        const cacheKeys = await KeyDB.keys(cacheKeyPattern);

        const parsedAz3TripId = agencyTripId ? parseInt(agencyTripId, 10) : NaN;
        const parsedTripFilterMode = Number.isFinite(Number(getCurrentTrips))
            ? Number(getCurrentTrips)
            : 0;
        const tripList = await this.tripRepository.findTrips({
            attributes: {
                exclude: [
                    "capacity",
                    "maxWait",
                    "tripTemplateId",
                ],
            },
            where: {
                ...(parsedTripFilterMode > 0 && {
                    [Op.and]: [
                        Sequelize.literal(`
                            EXISTS (
                                SELECT 1
                                FROM calendar_services cs INNER JOIN calendar_service_dates csd ON cs.service_id = csd.service_id
                                WHERE cs.service_id = "Trip".service_id
                                AND csd.service_date::date = (NOW() AT TIME ZONE 'America/Los_Angeles')::date
                            )
                        `),
                        ...(parsedTripFilterMode === 1
                            ? [Sequelize.literal(`
                                "Trip".departure_time BETWEEN
                                    (CURRENT_TIMESTAMP AT TIME ZONE 'America/Los_Angeles')::time
                                    AND
                                    (LEAST(
                                        (CURRENT_TIMESTAMP AT TIME ZONE 'America/Los_Angeles' + INTERVAL '6 hours'),
                                        ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Los_Angeles')::date + INTERVAL '23:59:59')
                                    ))::time
                            `)]
                            : []),
                    ],
                }),
                ...(agencyTripId && {
                    [Op.or]: [
                        {tripId: {[Op.iLike]: `%${agencyTripId.trim()}%`}},
                        ...(Number.isNaN(parsedAz3TripId) ? [] : [{id: parsedAz3TripId}]),
                    ],
                }),
                ...(tripsPassingThroughNode && {id: tripsPassingThroughNode}),
            },
            order: [["departureTime", "ASC"]],
            limit: 10,
            offset: (pageNumber - 1) * 10,
            include: [
                {
                    association: "route",
                    required: true,
                    attributes: ["id", "routeId"],
                    ...(routeId && {where: {"id": routeId}}),
                    include: [{
                        association: "routeAccount",
                        required: true,
                        attributes: ["agencyAccountId", "timeZone", "patronAccountId"],
                        // include: [
                        //     {association: "agencyAccount", required: true, attributes: []}
                        // ]
                    }]

                },
                {
                    association: "originNode",
                    required: true,
                    attributes: ["agencyNodeId", "agencyNodeName"],
                },
                {
                    association: "destinationNode",
                    required: true,
                    attributes: ["agencyNodeId", "agencyNodeName"],
                },
            ],
        });

        if (tripList.length < 1) {
            throw new CustomError("No Trips Found", 404);
        }

        const liveKeys = new Set(cacheKeys);
        const processedTripList = tripList.map((trip) => {
            const tripKey = `${trip.route?.routeAccount?.agencyAccountId}:${trip.route?.routeId}:${trip.tripId}`;
            return {...trip, isLive: liveKeys.has(tripKey)};
        });

        return {status: 200, data: {trips: processedTripList}};
    }

    /** Resolve agency node to map [longitude, latitude]. */
    private async resolveNodeLngLat(
        agencyNodeRepo: AgencyNodeRepository,
        nodeId: number | undefined | null
    ): Promise<[number, number] | null> {
        const id = Number(nodeId);
        if (!Number.isFinite(id)) return null;
        const node = await agencyNodeRepo.findAgencyNodeByPK(id);
        const lng = Number(node?.longitude);
        const lat = Number(node?.latitude);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
        return [lng, lat];
    }

    private async resolveRaptorStopLngLat(stopId: string | undefined): Promise<[number, number] | null> {
        if (!stopId) return null;
        const stop = await this.raptorClient.getStop(stopId);
        if (!stop || !Number.isFinite(stop.lat) || !Number.isFinite(stop.lon)) return null;
        return [stop.lon, stop.lat];
    }

    /**
     * Transfer walk polyline for the map — always foot OSRM between leg boundary nodes.
     * Skips misleading long lines when endpoints are too far for the stated walk duration.
     */
    private async buildTransferWalkLine(
        agencyNodeRepo: AgencyNodeRepository,
        fromNodeId: number | undefined | null,
        toNodeId: number | undefined | null,
        expectedDurationMinutes?: number,
        endpointOverride?: {
            from?: [number, number] | null;
            to?: [number, number] | null;
        }
    ): Promise<Array<[number, number]>> {
        const from = endpointOverride?.from ?? await this.resolveNodeLngLat(agencyNodeRepo, fromNodeId);
        const to = endpointOverride?.to ?? await this.resolveNodeLngLat(agencyNodeRepo, toNodeId);
        if (!from || !to) return [];

        const fromCoord: Coordinate = {longitude: from[0], latitude: from[1]};
        const toCoord: Coordinate = {longitude: to[0], latitude: to[1]};
        const crowMeters = getDistance(
            {latitude: from[1], longitude: from[0]},
            {latitude: to[1], longitude: to[0]}
        );

        const durationMin = Number(expectedDurationMinutes);
        const plausibleMaxM = Math.max(
            (Number.isFinite(durationMin) && durationMin > 0 ? durationMin : MAX_INTER_TRANSFER_WALK_MINUTES) * 60 * CROW_WALK_SPEED_MPS,
            120
        );

        // Endpoints too far apart for the walk time we show — don't draw a misleading map line.
        if (crowMeters > plausibleMaxM * 1.5) {
            return [];
        }

        const metric = await getTravelMetric({
            origin: fromCoord,
            destination: toCoord,
            mode: "foot",
            provider: "osrm",
            snap: true,
            fallbackPolicy: "crow",
        });

        const osrmSec = Number(metric?.durationSeconds);
        const maxWalkSec = MAX_INTER_TRANSFER_WALK_MINUTES * 60;
        if (!Number.isFinite(osrmSec) || osrmSec > maxWalkSec) {
            return [from, to];
        }

        const line = await getRouteLine({
            origin: fromCoord,
            destination: toCoord,
            mode: "foot",
            provider: "osrm",
            snap: true,
        });

        if (!line.coordinates.length) {
            return [from, to];
        }

        return cleanDuplicateCoordinates([from, ...line.coordinates, to]);
    }

    /** Access/egress walk or ride line for map display. */
    private async buildAccessEgressLine(
        from: Coordinate,
        to: Coordinate,
        mode: "foot" | "car"
    ): Promise<Array<[number, number]>> {
        const fromPt: [number, number] = [from.longitude, from.latitude];
        const toPt: [number, number] = [to.longitude, to.latitude];
        const line = await getRouteLine({
            origin: from,
            destination: to,
            mode,
            provider: "osrm",
            snap: true,
        });
        if (!line.coordinates.length) {
            return [fromPt, toPt];
        }
        return cleanDuplicateCoordinates([fromPt, ...line.coordinates, toPt]);
    }

    private legSortIndex(legType: string): number {
        if (legType === "primary") return 0;
        if (legType === "secondary") return 1;
        if (legType === "tertiary") return 2;
        const match = /^leg(\d+)$/.exec(legType);
        if (match) return Number(match[1]);
        return 999;
    }

    private legKeyFromIndex(index: number): string {
        if (index === 0) return "primary";
        if (index === 1) return "secondary";
        if (index === 2) return "tertiary";
        return `leg${index}`;
    }

    private collectTripOptionLegs(tripOptions: TripOption): TripDetail[] {
        let legs: TripDetail[];
        if (Array.isArray(tripOptions.transitLegs) && tripOptions.transitLegs.length > 0) {
            legs = [...tripOptions.transitLegs];
        } else {
            legs = [];
            for (let i = 0; i < 32; i++) {
                const leg = (tripOptions as Record<string, TripDetail | undefined>)[this.legKeyFromIndex(i)];
                if (!leg) break;
                legs.push(leg);
            }
        }

        if (Array.isArray(tripOptions.raptorTransitLegs) && tripOptions.raptorTransitLegs.length > 0) {
            legs = legs.map((leg, index) => {
                const raptorLeg = tripOptions.raptorTransitLegs![index];
                if (!raptorLeg) return leg;
                return {
                    ...leg,
                    raptorFromStopId: leg.raptorFromStopId ?? raptorLeg.from_stop_id,
                    raptorToStopId: leg.raptorToStopId ?? raptorLeg.to_stop_id,
                    raptorShapeId: leg.raptorShapeId ?? raptorLeg.shape_id,
                };
            });
        }

        return legs;
    }

    private getTransferWalkMinutes(tripOptions: TripOption, transferIndex: number): number {
        if (Array.isArray(tripOptions.transferWalkDurations) && tripOptions.transferWalkDurations[transferIndex] != null) {
            return Number(tripOptions.transferWalkDurations[transferIndex]) || 0;
        }
        if (transferIndex === 0) return Number(tripOptions.firstTransferWalkDuration ?? 0) || 0;
        if (transferIndex === 1) return Number(tripOptions.secondTransferWalkDuration ?? 0) || 0;
        const legs = this.collectTripOptionLegs(tripOptions);
        return Number((legs[transferIndex] as TripDetail & {transferWalkDuration?: number})?.transferWalkDuration ?? 0) || 0;
    }

    async getOptionOsrmTrip(tripOptions: TripOption): Promise<any> {
        const osrmTrip: OsrmCoordinates = {
            primary: [],
            secondary: [],
            tertiary: [],
            transitLegs: [],
            transferWalks: [],
        };
        const shapePointRepo = new ShapePointRepository();
        const agencyNodeRepo = new AgencyNodeRepository();

        const processSegment = async (
            segment: TripDetail | undefined,
            _key: string
        ) => {
            if (!segment) return [];

            if (segment.raptorFromStopId && segment.raptorToStopId) {
                const raptorLine = await this.raptorClient.getLegGeometry(
                    segment.raptorFromStopId,
                    segment.raptorToStopId,
                    segment.raptorShapeId
                );
                if (raptorLine.length >= 2) {
                    return raptorLine;
                }
            }

            const originNodeId = Number((segment as any).originNode ?? (segment as any).originNodeId);
            const destinationNodeId = Number((segment as any).destinationNode ?? (segment as any).destinationNodeId);
            const hasOriginNodeId = Number.isFinite(originNodeId);
            const hasDestinationNodeId = Number.isFinite(destinationNodeId);
            const shapeId = Number(segment.shapeId);
            const hasShapeId = Number.isFinite(shapeId);

            // Check if the trip is flexible
            const trip = await this.tripRepository.findTrip({
                where: {id: segment.az3TripId},
                attributes: ['fixedTrip'],
                include: [
                    {
                        association: 'tripNodes',
                        include: [{association: 'agencyNode'}],
                        order: [['rank', 'ASC']],
                    }
                ]
            });

            const isFlexible = trip != null ? !trip.fixedTrip : segment.fixedTrip === false;

            // For flexible routes, use pickup and drop-off nodes from originRank and destinationRank
            if (isFlexible && segment.originRank !== undefined && segment.destinationRank !== undefined) {
                // Find pickup node (rider origin) and drop-off node (rider destination)
                const pickupNode = trip?.tripNodes?.find((n: TripNodeDto) => n.rank === segment.originRank);
                const dropOffNode = trip?.tripNodes?.find((n: TripNodeDto) => n.rank === segment.destinationRank);

                if (!pickupNode || !dropOffNode || !pickupNode.agencyNode || !dropOffNode.agencyNode) {
                    return [];
                }

                const pickupPoint: Coordinate = {
                    longitude: pickupNode.agencyNode.longitude!,
                    latitude: pickupNode.agencyNode.latitude!,
                };
                const dropOffPoint: Coordinate = {
                    longitude: dropOffNode.agencyNode.longitude!,
                    latitude: dropOffNode.agencyNode.latitude!,
                };

                // Use OSRM to get the line between pickup and drop-off
                const osrmLine = (await getRouteLine({
                    origin: pickupPoint,
                    destination: dropOffPoint,
                    mode: "car",
                    provider: "osrm",
                    snap: true,
                })).coordinates;

                // Return the OSRM line as coordinates (only pickup to drop-off)
                return [
                    [pickupPoint.longitude, pickupPoint.latitude] as [number, number],
                    ...osrmLine,
                    [dropOffPoint.longitude, dropOffPoint.latitude] as [number, number],
                ];
            }

            // For fixed routes, use shape points as before
            if (hasShapeId && hasOriginNodeId && hasDestinationNodeId) {
                const [originNode, destinationNode] = await Promise.all([
                    agencyNodeRepo.findAgencyNodeByPK(originNodeId),
                    agencyNodeRepo.findAgencyNodeByPK(destinationNodeId),
                ]);

                if (originNode && destinationNode) {
                    const shapePoints = await shapePointRepo.findShapePoints({
                        where: {shapeId},
                        order: [["sequence", "ASC"]],
                    });

                    const coordinates: Array<[number, number]> = cleanDuplicateCoordinates(
                        shapePoints.map((point) => [point.longitude, point.latitude])
                    );

                    if (coordinates.length > 1) {
                        const line = lineString(coordinates);
                        const originPoint = point([originNode.longitude!, originNode.latitude!]);
                        const destinationPoint = point([destinationNode.longitude!, destinationNode.latitude!]);

                        const startIndex = Number(nearestPointOnLine(line, originPoint).properties.index ?? 0);
                        const endIndex = Number(nearestPointOnLine(line, destinationPoint).properties.index ?? 0);

                        const shapeSlice = startIndex <= endIndex
                            ? coordinates.slice(startIndex, endIndex + 1)
                            : coordinates.slice(endIndex, startIndex + 1).reverse();

                        if (shapeSlice.length > 1) {
                            return shapeSlice;
                        }
                    }
                }
            }

            const segmentTripNodes = Array.isArray((segment as any).tripNodes)
                ? ((segment as any).tripNodes as any[])
                : [];

            const buildEndpointLine = async (): Promise<Array<[number, number]>> => {
                if (!hasOriginNodeId || !hasDestinationNodeId) return [];
                const [originNode, destinationNode] = await Promise.all([
                    agencyNodeRepo.findAgencyNodeByPK(originNodeId),
                    agencyNodeRepo.findAgencyNodeByPK(destinationNodeId),
                ]);
                const oLng = Number(originNode?.longitude);
                const oLat = Number(originNode?.latitude);
                const dLng = Number(destinationNode?.longitude);
                const dLat = Number(destinationNode?.latitude);
                if (![oLng, oLat, dLng, dLat].every(Number.isFinite) || (oLat === 0 && oLng === 0) || (dLat === 0 && dLng === 0)) {
                    return [];
                }
                const line = await getRouteLine({
                    origin: {longitude: oLng, latitude: oLat},
                    destination: {longitude: dLng, latitude: dLat},
                    mode: "car",
                    provider: "osrm",
                    snap: true,
                });
                if (!line.coordinates.length) {
                    return [[oLng, oLat], [dLng, dLat]];
                }
                return cleanDuplicateCoordinates([
                    [oLng, oLat] as [number, number],
                    ...line.coordinates,
                    [dLng, dLat] as [number, number],
                ]);
            };

            if (!segmentTripNodes.length) {
                return buildEndpointLine();
            }

            const rankToCoordinate = segmentTripNodes
                .map((node) => ({
                    rank: Number(node?.rank),
                    longitude: Number(node?.longitude ?? node?.agencyNode?.longitude),
                    latitude: Number(node?.latitude ?? node?.agencyNode?.latitude),
                }))
                .filter((node) => Number.isFinite(node.rank) && Number.isFinite(node.longitude) && Number.isFinite(node.latitude))
                .sort((a, b) => a.rank - b.rank);

            const originRank = Number((segment as any).originRank);
            const destinationRank = Number((segment as any).destinationRank);

            const rankWindow = rankToCoordinate.filter((node) => {
                if (!Number.isFinite(originRank) || !Number.isFinite(destinationRank)) {
                    return true;
                }
                const minRank = Math.min(originRank, destinationRank);
                const maxRank = Math.max(originRank, destinationRank);
                return node.rank >= minRank && node.rank <= maxRank;
            });

            const orderedCoordinates = (Number.isFinite(originRank) && Number.isFinite(destinationRank) && originRank > destinationRank)
                ? rankWindow.reverse()
                : rankWindow;

            const validCoords = orderedCoordinates.filter(
                (node) => !(node.latitude === 0 && node.longitude === 0)
            );

            if (!validCoords.length) {
                return buildEndpointLine();
            }

            return cleanDuplicateCoordinates(
                validCoords.map((node) => [node.longitude, node.latitude] as [number, number])
            );
        };

        const resolveTransferEndpoints = async (
            fromLeg: TripDetail,
            toLeg: TripDetail
        ): Promise<{from?: [number, number] | null; to?: [number, number] | null}> => {
            const [fromRaptor, toRaptor] = await Promise.all([
                this.resolveRaptorStopLngLat(fromLeg.raptorToStopId),
                this.resolveRaptorStopLngLat(toLeg.raptorFromStopId),
            ]);
            return {from: fromRaptor, to: toRaptor};
        };


        const legDetails = this.collectTripOptionLegs(tripOptions);
        const transitCoords = await Promise.all(
            legDetails.map((segment, index) => processSegment(segment, this.legKeyFromIndex(index)))
        );

        osrmTrip.transitLegs = transitCoords;
        for (let i = 0; i < transitCoords.length; i++) {
            const key = this.legKeyFromIndex(i);
            if (key === "primary") osrmTrip.primary = transitCoords[i];
            else if (key === "secondary") osrmTrip.secondary = transitCoords[i];
            else if (key === "tertiary") osrmTrip.tertiary = transitCoords[i];
            else (osrmTrip as unknown as Record<string, Array<[number, number]>>)[key] = transitCoords[i];
        }

        const transferWalkLines: Array<Array<[number, number]>> = [];
        for (let i = 0; i < legDetails.length - 1; i++) {
            const fromLeg = legDetails[i];
            const toLeg = legDetails[i + 1];
            if (!fromLeg || !toLeg) continue;
            const transferEndpoints = await resolveTransferEndpoints(fromLeg, toLeg);
            const walkLine = await this.buildTransferWalkLine(
                agencyNodeRepo,
                fromLeg.destinationNode,
                toLeg.originNode,
                this.getTransferWalkMinutes(tripOptions, i),
                transferEndpoints
            );
            transferWalkLines.push(walkLine);
            if (i === 0) osrmTrip.primaryToSecondaryWalk = walkLine;
            if (i === 1) osrmTrip.secondaryToTertiaryWalk = walkLine;
        }
        osrmTrip.transferWalks = transferWalkLines;

        const originSearchBasis = this.normalizeSearchBasis((tripOptions as any)?.originSearchBasis ?? (tripOptions as any)?.searchBasis ?? null);
        const destinationSearchBasis = this.normalizeSearchBasis((tripOptions as any)?.destinationSearchBasis ?? (tripOptions as any)?.searchBasis ?? null);
        const originIsAddressSearch = originSearchBasis === SearchType.Address;
        const destinationIsAddressSearch = destinationSearchBasis === SearchType.Address;
        const originAccessMode: "foot" | "car" = tripOptions.offerPreTransitRideOnDemand ? "car" : "foot";
        const destinationAccessMode: "foot" | "car" = tripOptions.offerPostTransitRideOnDemand ? "car" : "foot";

        const firstLeg = legDetails[0];
        const lastLeg = legDetails.length > 0 ? legDetails[legDetails.length - 1] : undefined;

        const primaryOriginLngLat = firstLeg
            ? await this.resolveNodeLngLat(agencyNodeRepo, firstLeg.originNode)
            : null;

        // --- Rider origin walk: address coordinates (preferred) OR riderOriginNode fallback ---
        if (primaryOriginLngLat) {
            let riderOriginCoord: Coordinate | null = null;

            if (originIsAddressSearch &&
                tripOptions.riderOriginCoordinates?.longitude != null &&
                tripOptions.riderOriginCoordinates?.latitude != null
            ) {
                riderOriginCoord = {
                    longitude: tripOptions.riderOriginCoordinates.longitude,
                    latitude: tripOptions.riderOriginCoordinates.latitude,
                };
            } else if (
                tripOptions.riderOriginNode &&
                firstLeg?.originNode &&
                tripOptions.riderOriginNode !== firstLeg.originNode
            ) {
                const riderOriginAgencyNode = await agencyNodeRepo.findAgencyNodeByPK(tripOptions.riderOriginNode);

                if (riderOriginAgencyNode?.longitude && riderOriginAgencyNode?.latitude) {
                    riderOriginCoord = {
                        longitude: riderOriginAgencyNode.longitude,
                        latitude: riderOriginAgencyNode.latitude,
                    };
                }
            } else if (
                tripOptions.riderOriginCoordinates?.longitude != null &&
                tripOptions.riderOriginCoordinates?.latitude != null
            ) {
                riderOriginCoord = {
                    longitude: tripOptions.riderOriginCoordinates.longitude,
                    latitude: tripOptions.riderOriginCoordinates.latitude,
                };
            }

            if (riderOriginCoord) {
                osrmTrip.riderOriginWalk = await this.buildAccessEgressLine(
                    riderOriginCoord,
                    {longitude: primaryOriginLngLat[0], latitude: primaryOriginLngLat[1]},
                    originAccessMode
                );
            }
        }

        // --- Rider destination walk ---
        const lastLegDestLngLat = lastLeg
            ? await this.resolveNodeLngLat(agencyNodeRepo, lastLeg.destinationNode)
            : null;

        if (lastLegDestLngLat) {
            let riderDestCoord: Coordinate | null = null;

            if (destinationIsAddressSearch &&
                tripOptions.riderDestinationCoordinates?.longitude != null &&
                tripOptions.riderDestinationCoordinates?.latitude != null
            ) {
                riderDestCoord = {
                    longitude: tripOptions.riderDestinationCoordinates.longitude,
                    latitude: tripOptions.riderDestinationCoordinates.latitude,
                };
            } else if (
                tripOptions.riderDestinationNode &&
                lastLeg?.destinationNode &&
                tripOptions.riderDestinationNode !== lastLeg.destinationNode
            ) {
                const riderDestAgencyNode = await agencyNodeRepo.findAgencyNodeByPK(tripOptions.riderDestinationNode);

                if (riderDestAgencyNode?.longitude && riderDestAgencyNode?.latitude) {
                    riderDestCoord = {
                        longitude: riderDestAgencyNode.longitude,
                        latitude: riderDestAgencyNode.latitude,
                    };
                }
            } else if (
                tripOptions.riderDestinationCoordinates?.longitude != null &&
                tripOptions.riderDestinationCoordinates?.latitude != null
            ) {
                riderDestCoord = {
                    longitude: tripOptions.riderDestinationCoordinates.longitude,
                    latitude: tripOptions.riderDestinationCoordinates.latitude,
                };
            }

            if (riderDestCoord) {
                osrmTrip.riderDestinationWalk = await this.buildAccessEgressLine(
                    {longitude: lastLegDestLngLat[0], latitude: lastLegDestLngLat[1]},
                    riderDestCoord,
                    destinationAccessMode
                );
            }
        }

        return {status: 200, data: {tripOptionOsrmDetails: osrmTrip}};
    }

    async findMatchingTrips(
        originCoordinates: Coordinate,
        _auxiliaryOriginCoordinates: Coordinate,
        destinationCoordinates: Coordinate,
        _auxiliaryDestinationCoordinates: Coordinate,
        riderOriginAddress: string,
        _auxiliaryRiderOriginAddress: string | null,
        riderDestinationAddress: string,
        _auxiliaryRiderDestinationAddress: string | null,
        originNodeId: number | null,
        _auxiliaryOriginNodeId: number | null,
        destinationNodeId: number | null,
        _auxiliaryDestinationNodeId: number | null,
        departureDateTime: string,
        departureFlexibility: number,
        sessionToken: string | undefined,
        requestType: string, searchDepth: string,
        originSearchBasis: SearchType | string | number | null,
        destinationSearchBasis: SearchType | string | number | null,
        originAgencyNodeId: string | null = null,
        destinationAgencyNodeId: string | null = null
    ): Promise<any> {
        if (!["ios", "web"].includes(requestType)) {
            throw new CustomError("Unknown request", 400);
        }

        // if (requestType === "ios") {
        //     const originalTime = departureDateTime;
        //     departureDateTime = "2026-06-11T17:00:00";
        //     console.log("[iOS Request Override] Original Time:", originalTime);
        //     console.log("[iOS Request Override] Modified Time:", departureDateTime);
        // }

        const parseNullableNodeId = (value: unknown): number | null => {
            if (value === null || value === undefined || value === "") {
                return null;
            }

            const numericValue = Number(value);
            if (!Number.isFinite(numericValue)) {
                return null;
            }

            return Math.trunc(numericValue);
        };

        let outputLog = "";
        const routeStrategy = new RiderDriverRouteMatchingStrategy();
        const session = await this.getSessionData(sessionToken);

        let metricClassifiedTrips: MetricClassifiedTrip;

        const originNodeIdFinal = parseNullableNodeId(originNodeId ?? originAgencyNodeId);
        const destinationNodeIdFinal = parseNullableNodeId(destinationNodeId ?? destinationAgencyNodeId);
        const resolvedOriginSearchBasis = this.normalizeSearchBasis(originSearchBasis);
        const resolvedDestinationSearchBasis = this.normalizeSearchBasis(destinationSearchBasis);

        const originUsesAgencyNode = resolvedOriginSearchBasis === SearchType.AgencyNode || originNodeIdFinal != null;
        const destinationUsesAgencyNode = resolvedDestinationSearchBasis === SearchType.AgencyNode || destinationNodeIdFinal != null;

        let originNode: any | null = null;
        let destinationNode: any | null = null;

        if (originUsesAgencyNode || destinationUsesAgencyNode) {
            const agencyNodeRepo = new AgencyNodeRepository();
            const [resolvedOriginNode, resolvedDestinationNode] = await Promise.all([
                originUsesAgencyNode
                    ? agencyNodeRepo.findAgencyNodeByPK(originNodeIdFinal as number)
                    : Promise.resolve(null),
                destinationUsesAgencyNode
                    ? agencyNodeRepo.findAgencyNodeByPK(destinationNodeIdFinal as number)
                    : Promise.resolve(null),
            ]);

            originNode = resolvedOriginNode;
            destinationNode = resolvedDestinationNode;

            if (originUsesAgencyNode && !originNode) {
                throw new CustomError(`Origin AZ3 Node ID ${originNodeIdFinal} not found`, 404);
            }

            if (destinationUsesAgencyNode && !destinationNode) {
                throw new CustomError(`Destination AZ3 Node ID ${destinationNodeIdFinal} not found`, 404);
            }
        }

        if (originUsesAgencyNode) {
            originCoordinates = {
                latitude: originNode.latitude,
                longitude: originNode.longitude,
            };

            riderOriginAddress = originNode.agencyNodeName
                ?? originNode.description
                ?? ((originNode.latitude != null && originNode.longitude != null)
                    ? `${originNode.latitude.toFixed(6)}, ${originNode.longitude.toFixed(6)}`
                    : `Node ${originNodeIdFinal}`);
        } else if (!Number.isFinite(originCoordinates?.latitude) || !Number.isFinite(originCoordinates?.longitude)) {
            throw new CustomError("Origin address coordinates are missing. Please select a valid origin from search results or map.", 422);
        }

        if (destinationUsesAgencyNode) {
            destinationCoordinates = {
                latitude: destinationNode.latitude,
                longitude: destinationNode.longitude,
            };

            riderDestinationAddress = destinationNode.agencyNodeName
                ?? destinationNode.description
                ?? ((destinationNode.latitude != null && destinationNode.longitude != null)
                    ? `${destinationNode.latitude.toFixed(6)}, ${destinationNode.longitude.toFixed(6)}`
                    : `Node ${destinationNodeIdFinal}`);
        } else if (!Number.isFinite(destinationCoordinates?.latitude) || !Number.isFinite(destinationCoordinates?.longitude)) {
            throw new CustomError("Destination address coordinates are missing. Please select a valid destination from search results or map.", 422);
        }

        const resolvedSearchBasis =
            originUsesAgencyNode && destinationUsesAgencyNode
                ? SearchType.AgencyNode
                : SearchType.Address;

        const useOriginAddressWalk = !originUsesAgencyNode;
        const useDestinationAddressWalk = !destinationUsesAgencyNode;

        console.log("[TripSearch][ResolvedSides]", {
            originMode: originUsesAgencyNode ? "AgencyNode" : "Address",
            destinationMode: destinationUsesAgencyNode ? "AgencyNode" : "Address",
            originSearchBasis: SearchType[resolvedOriginSearchBasis],
            destinationSearchBasis: SearchType[resolvedDestinationSearchBasis],
            originNodeIdFinal,
            destinationNodeIdFinal,
            resolvedSearchBasis: SearchType[resolvedSearchBasis],
            useOriginAddressWalk,
            useDestinationAddressWalk,
        });

        // Preview of values that will later be persisted into RiderTrip for this search result.
        console.log("[TripSearch][RiderTripStoragePreview]", {
            riderTripOriginAddressValue: riderOriginAddress,
            riderTripDestinationAddressValue: riderDestinationAddress,
            riderTripOriginSource: originUsesAgencyNode ? "agencyNodeNameOrDescription" : "address",
            riderTripDestinationSource: destinationUsesAgencyNode ? "agencyNodeNameOrDescription" : "address",
            riderOriginNode: originNodeIdFinal,
            riderDestinationNode: destinationNodeIdFinal,
        });

        // Use the requested departure time from the client for all request types.
        const effectiveDepartureDateTime: string | undefined = departureDateTime;

        metricClassifiedTrips = await routeStrategy.getRiderDriverTrips(
            originCoordinates,
            destinationCoordinates,
            riderOriginAddress,
            riderDestinationAddress,
            effectiveDepartureDateTime ?? departureDateTime,
            departureFlexibility,
            sessionToken,
            requestType,
            outputLog,
            searchDepth,
            resolvedOriginSearchBasis,
            resolvedDestinationSearchBasis,
            originNodeIdFinal,
            destinationNodeIdFinal
        );

        let processedData: UnifiedTrips = await this.processTripsToUnifiedFormat(
            metricClassifiedTrips.classifiedTrips,
            metricClassifiedTrips.riderTripDirectDistance,
            metricClassifiedTrips.riderTripDirectDuration,
            metricClassifiedTrips.outputLog,
            {originCoordinates, destinationCoordinates}
        );

        // Removed fare calculation from here - moved to after filtering in formatForWeb/formatForIOS

        return requestType === "ios"
            ? this.formatForIOS(processedData, session, riderOriginAddress, riderDestinationAddress, resolvedOriginSearchBasis, resolvedDestinationSearchBasis, originNodeIdFinal, destinationNodeIdFinal)
            : this.formatForWeb(processedData, session, metricClassifiedTrips, outputLog, riderOriginAddress, riderDestinationAddress, resolvedOriginSearchBasis, resolvedDestinationSearchBasis, originNodeIdFinal, destinationNodeIdFinal);
    }

    //Generate the potential nodes for the driver for using its own vehicle
    async generateDriverFlexRoute(dto: FlexRouteRequestBody): Promise<any> {
        if (
            (await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) ||
            (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")) ||
            (await ProcessSocket.getInstance().isProcessRunningForToken("nodeTemplateProcess"))
        ) {
            throw new CustomError("Another configuration process already running", 400);
        }
        // get time zone, userId and bio details
        const session = await this.sessionRepository.findSession({
            where: {sessionToken: dto.sessionToken},
            include: [
                {
                    association: "user",
                    required: true,
                    attributes: {
                        exclude: [
                            "isLockedBySystem",
                            "phoneNumberVerified",
                            "emailVerified",
                            "password",
                            "userId",
                        ],
                    },
                    include: [
                        {
                            association: "account",
                            required: true,
                            attributes: ["timeZone"],
                        },
                    ],
                },
            ],
        });

        // Early validation
        if (!session?.user?.accountId) {
            throw new CustomError("Invalid session or user", 401);
        }

        // get user time zone
        const timeZone = session.user.account?.timeZone ?? "America/Los_Angeles";

        const departureTimeStr = dto.startDepartureTime.length === 5
            ? `${dto.startDepartureTime}:00`
            : dto.startDepartureTime;
        const initialDepartureTime = DateTime.fromISO(`${dto.tripDate}T${departureTimeStr}`, {zone: timeZone});
        let latestTime: DateTime = initialDepartureTime;

        // Find nearest nodes
        const nodeTypes = ["STATION", "STOP(AGENCY)", "STOP(AZ3)"];
        const originNode = await findNearestNode(dto.origin, [], [], false, nodeTypes);

        if (!originNode.smallestDistanceNode) {
            throw new CustomError("No origin node found", 404);
        }

        const destinationNode = await findNearestNode(
            dto.destination,
            [originNode.smallestDistanceNode.id],
            [originNode.smallestDistanceNode.systemParentNodeId!],
            false,
            nodeTypes
        );

        if (!destinationNode.smallestDistanceNode) {
            throw new CustomError("No destination node found", 404);
        }

        // Calculate route distance and duration from origin node to destination node this will serve as reference
        // point for stop penalties.
        const calculatedDirectDistanceDuration = await getTravelMetric({
            origin: {
                longitude: originNode.smallestDistanceNode.longitude,
                latitude: originNode.smallestDistanceNode.latitude
            },
            destination: {
                longitude: destinationNode.smallestDistanceNode.longitude,
                latitude: destinationNode.smallestDistanceNode.latitude
            },
            mode: "car",
            provider: "osrm",
            snap: true,
            fallbackPolicy: "crow",
        });

        if (calculatedDirectDistanceDuration.distanceMeters == null || calculatedDirectDistanceDuration.durationSeconds == null) {
            throw new CustomError("Unable to calculate route distance/duration", 500);
        }

        //Create calendar service as per user-selected date range (startDate.endDate) and selected days
        //Using getActiveDateList with Monday index 0 and America/Los_Angeles zone
        const calendarServiceId = String(crypto.randomInt(10001, 19999));
        const calendarService: CalendarServiceDto = {
            serviceId: NaN,
            accountId: session.user.accountId,
            calendarServiceDates: [],
            calendarServiceId: calendarServiceId,
            serviceDescription: null
        };
        calendarService.calendarServiceDates.push({
            calendarServiceDateId: NaN,
            serviceDate: dto.tripDate,
            serviceId: NaN
        });

        // Initialize route with origin node
        let rank = 0;
        const tripNodes: any[] = [];

        // Add origin node
        tripNodes.push({
            tripNodeId: NaN,
            arrivalDay: 0,
            departureDay: 0,
            agencyNodeId: originNode.smallestDistanceNode.id,
            tripId: NaN,
            tripNodePassengers: [],
            status: "ORIGIN",
            cumTime: 0,
            timeToDestination: calculatedDirectDistanceDuration.durationSeconds, // TNO (N->destinationRank, 0->originRank)
            stopPenalty: 0,
            cumDistance: 0,
            rank: rank++,
            departureTime: initialDepartureTime.toFormat("HH:mm:ss"),
            arrivalTime: initialDepartureTime.toFormat("HH:mm:ss"),
            latitude: originNode.smallestDistanceNode.latitude,
            longitude: originNode.smallestDistanceNode.longitude,
        });

        const routeLineCoordinates: Array<{
            latitude: number,
            longitude: number
        }> = (await getRouteLine({
            origin: {
                longitude: originNode.smallestDistanceNode.longitude!,
                latitude: originNode.smallestDistanceNode.latitude!
            },
            destination: {
                longitude: destinationNode.smallestDistanceNode.longitude!,
                latitude: destinationNode.smallestDistanceNode.latitude!
            },
            mode: "car",
            provider: "osrm",
            snap: true,
            osrm: {steps: true, annotations: true},
        })).coordinates.map(([lng, lat]: [number, number]) => ({latitude: lat, longitude: lng}));

        // Find nodes along the route by making a convex hull along the route and then finding nodes in the area.
        // Final nodes are filtered out that should only be on the right side of route as in US it is left hand
        // driving. It takes origin node destination node and returns list of potential nodes.
        const intermediateNodes = await findNodesOfInterestInAreaWithinRange(
            originNode.smallestDistanceNode,
            destinationNode.smallestDistanceNode,
            nodeTypes, routeLineCoordinates
        );

        let lastNodeDepartureTime = initialDepartureTime;

        for (const interNode of intermediateNodes) {
            if (!interNode || interNode.duration >= calculatedDirectDistanceDuration.durationSeconds) continue;

            const arrivalTime = initialDepartureTime.plus({
                seconds: interNode.duration,
            });
            const departureTime = arrivalTime.plus({
                minutes: interNode.nodeTemplate.driverTransitTime,
            });
            latestTime = DateTime.max(latestTime, arrivalTime, departureTime);

            // Calculate route distance and duration
            const calculatedDistanceDurationNodeToDestination =
                await getTravelMetric({
                    origin: {
                        longitude: interNode.longitude,
                        latitude: interNode.latitude,
                    },
                    destination: {
                        longitude: destinationNode.smallestDistanceNode.longitude,
                        latitude: destinationNode.smallestDistanceNode.latitude,
                    },
                    mode: "car",
                    provider: "osrm",
                    snap: true,
                    fallbackPolicy: "crow",
                });

            tripNodes.push({
                tripNodeId: NaN,
                arrivalDay: 0,
                departureDay: 0,
                agencyNodeId: interNode.id,
                tripId: NaN,
                tripNodePassengers: [],
                status: "POTENTIAL",
                cumTime: departureTime.diff(lastNodeDepartureTime, "seconds").seconds, // TR0(R->(NRank<nodeRank>0),
                // 0->OriginRank),
                stopPenalty:
                    interNode.duration +
                    (calculatedDistanceDurationNodeToDestination.durationSeconds ?? 0) -
                    calculatedDirectDistanceDuration.durationSeconds,
                cumDistance: interNode.distance,
                timeToDestination: calculatedDistanceDurationNodeToDestination.durationSeconds ?? 0, // TNR(R->(NRank<nodeRank>0),
                // N->destinationRank)
                rank: rank++,
                departureTime: departureTime.toFormat("HH:mm:ss"),
                arrivalTime: arrivalTime.toFormat("HH:mm:ss"),
                latitude: interNode.latitude,
                longitude: interNode.longitude,
            });
        }

        // Add destination node
        const finalArrivalTime = lastNodeDepartureTime.plus({
            seconds: calculatedDirectDistanceDuration.durationSeconds,
        });
        const finalDepartureTime = finalArrivalTime.plus({
            seconds:
                destinationNode.smallestDistanceNode.nodeTemplate?.driverTransitTime ||
                0,
        });

        latestTime = DateTime.max(finalArrivalTime, latestTime);

        const timeDiff: number = latestTime.diff(finalArrivalTime).as("seconds") > 0 ? latestTime.diff(finalArrivalTime).as("seconds") + 60 : 60;

        tripNodes.push({
            tripNodeId: NaN,
            arrivalDay: 0,
            departureDay: 0,
            agencyNodeId: destinationNode.smallestDistanceNode.id,
            tripId: NaN,
            tripNodePassengers: [],
            status: "DESTINATION",
            cumTime: finalDepartureTime.diff(lastNodeDepartureTime, "seconds")
                .seconds,
            timeToDestination: 0,
            stopPenalty: 0,
            cumDistance: calculatedDirectDistanceDuration.distanceMeters,
            rank: rank++,
            departureTime: finalArrivalTime.plus({seconds: timeDiff}).toFormat("HH:mm:ss"),
            // finalDepartureTime.toFormat("HH:mm:ss"),
            arrivalTime: finalArrivalTime.plus({seconds: timeDiff}).toFormat("HH:mm:ss"),
            latitude: destinationNode.smallestDistanceNode.latitude,
            longitude: destinationNode.smallestDistanceNode.longitude,
        });


        if (!(initialDepartureTime.hasSame(latestTime, "day"))) {
            throw new CustomError("Flex route can't edn in next day.", 422)
        }


        // Generate IDs for database insertion
        const routeId = generateRandomToken(5);
        const tripId = generateRandomToken(5);
        // const tripNodeIds = tripNodes.map(() => generateRandomToken(5));

        // Update tripNodes with generated IDs
        tripNodes.forEach((node) => {
            // node.tripNodeId = tripNodeIds[index];
            node.tripId = tripId;
        });


        const shape: ShapeDto | null = await new ShapeRepository().createShape({
            accountId: session.user.accountId,
            shapeId: generateRandomToken(5),
            shapePoints: routeLineCoordinates.map((shape, idx) => ({
                sequence: idx,
                longitude: shape.longitude,
                latitude: shape.latitude
            }))
        }, {
            include: [
                {
                    association: "shapePoints",
                    fields: ["longitude", "latitude", "sequence", "shapeId"]
                }
            ],
            fields: ["accountId", "shapeId"]
        });


        const createdCalendarService: CalendarServiceDto = await new CalendarServiceRepository().createCalendarService(calendarService, {
            include: [
                {
                    association: "calendarServiceDates",
                    fields: ["serviceDate", "serviceId"]
                }
            ],
            fields: ["calendarServiceId", "accountId"]
        })

        const serviceId: number = createdCalendarService.serviceId;
        // Create and insert route with all required IDs
        const createdRoute = await new RouteRepository().createRoute({
            routeId,
            routeType: "FLEXIBLE_CAR_ROUTE",
            accountId: session.user.accountId,
            trips: [
                {
                    tripId,
                    departureTime: initialDepartureTime.set({second: 0, millisecond: 0}).toFormat("HH:mm"),
                    status: "NEW",
                    fixedTrip: false,
                    departureFlexibility: dto.flexibility,
                    serviceId,
                    originNodeId: originNode.smallestDistanceNode.id,
                    destinationNodeId: destinationNode.smallestDistanceNode.id,
                    tripNodes: tripNodes,
                    shapeId: shape?.id ?? null
                }
            ]
        }, {
            include: [
                {
                    association: "trips",
                    include: [
                        {
                            association: "tripNodes",
                            fields: ["arrivalDay", "departureDay", "agencyNodeId", "tripId", "tripNodePassengers", "status", "cumTime", "timeToDestination", "stopPenalty", "cumDistance", "rank", "departureTime", "arrivalTime", "latitude", "longitude"],
                        }
                    ],
                    fields: ["tripId", "departureTime", "status", "fixedTrip", "departureFlexibility", "serviceId", "originNodeId", "destinationNodeId", "routeId", "shapeId"]
                }
            ],
            fields: ["routeId", "routeType", "accountId"]
        });


        // Build response in the requested format
        const responseRoute = {
            id: createdRoute.id,
            trip: {
                // tripId: createdRoute.trips?.[0]?.tripId,
                id: createdRoute.trips?.at(0)?.id,
                tripNodes: tripNodes.map(node => ({
                    rank: node.rank,
                    status: node.status,
                    cumTime: ((node.cumTime ?? 0) / 60).toFixed(2),
                    timeToDestination: ((node.timeToDestination ?? 0) / 60).toFixed(2),
                    stopPenalty: ((node.stopPenalty ?? 0) / 60).toFixed(2),
                    cumDistance: ((node.cumDistance ?? 0) / 1609.34).toFixed(2),
                    departureTime: node.departureTime,
                    arrivalTime: node.arrivalTime,
                    latitude: node.latitude,
                    longitude: node.longitude,
                    agencyNodeId: node.agencyNodeId
                })) || []
            }
        };

        const responseShape = routeLineCoordinates.map(coordinate => (
            [coordinate.latitude, coordinate.longitude]
        ));

        const utilProcessFile = process.env.IS_PROD === 'true' ? "graphSync.process.js" : "graphSync.process.ts";
        ProcessSocket.getInstance().forkProcess(4,
            path.join(__dirname, "..", "util", "process", utilProcessFile),
            "graphSyncProcess", "", `{"tripId": ${createdRoute.trips?.at(0)?.id ?? null}}`
        );

        return {
            status: 200,
            data: {
                route: responseRoute,
                routeLine: encode(responseShape, 5)
            }
        };
    }

    async scheduleSelectedTrip(
        tripOption: TripOption,
        riderOriginAddress: string,
        riderDestinationAddress: string,
        patronId: number,
        sessionToken: string,
        riderOriginNode: number | null = null,
        riderDestinationNode: number | null = null,
        originSearchBasis: SearchType | string | number | null = null,
        destinationSearchBasis: SearchType | string | number | null = null
    ): Promise<any> {
        const transaction = await sequelize.transaction();
        const tripRepo = new TripRepository();

        try {
            // Resolve patronId from session if needed
            if (!patronId || isNaN(patronId)) {
                const session = await this.sessionRepository.findSession({
                    where: {sessionToken},
                    include: [{
                        association: "user",
                        attributes: ["accountId"],
                        required: true,
                        include: [{
                            association: "account",
                            attributes: ["patronAccountId"],
                            required: true
                        }]
                    }]
                });
                if (session && session.user?.account?.patronAccountId) {
                    patronId = session?.user?.account?.patronAccountId;
                }

                if (!patronId || isNaN(patronId)) throw new Error("Invalid patron id");
            }

            // Validate trip option
            if (!tripOption?.primary) throw new Error("No trip option provided");

            const parseNullableNodeId = (value: unknown): number | null => {
                if (value === null || value === undefined || value === "") {
                    return null;
                }
                const numericValue = Number(value);
                if (!Number.isFinite(numericValue)) {
                    return null;
                }
                return Math.trunc(numericValue);
            };

            const resolvedRiderOriginNode = parseNullableNodeId(riderOriginNode ?? tripOption.riderOriginNode ?? null);
            const resolvedRiderDestinationNode = parseNullableNodeId(riderDestinationNode ?? tripOption.riderDestinationNode ?? null);
            const originBasis = this.normalizeSearchBasis(originSearchBasis ?? tripOption.originSearchBasis ?? null);
            const destinationBasis = this.normalizeSearchBasis(destinationSearchBasis ?? tripOption.destinationSearchBasis ?? null);
            const originUsesAgencyNode = originBasis === SearchType.AgencyNode || (originBasis == null && resolvedRiderOriginNode != null);
            const destinationUsesAgencyNode = destinationBasis === SearchType.AgencyNode || (destinationBasis == null && resolvedRiderDestinationNode != null);

            const agencyNodeRepo = new AgencyNodeRepository();
            const [originAgencyNode, destinationAgencyNode] = await Promise.all([
                originUsesAgencyNode && resolvedRiderOriginNode != null
                    ? agencyNodeRepo.findAgencyNodeByPK(resolvedRiderOriginNode, ["agencyNodeName", "description", "latitude", "longitude"])
                    : Promise.resolve(null),
                destinationUsesAgencyNode && resolvedRiderDestinationNode != null
                    ? agencyNodeRepo.findAgencyNodeByPK(resolvedRiderDestinationNode, ["agencyNodeName", "description", "latitude", "longitude"])
                    : Promise.resolve(null)
            ]);

            if (originUsesAgencyNode && !originAgencyNode) {
                throw new Error("Origin AZ3 node not found");
            }

            if (destinationUsesAgencyNode && !destinationAgencyNode) {
                throw new Error("Destination AZ3 node not found");
            }

            const resolvedOriginAddress = originUsesAgencyNode
                ? (originAgencyNode?.agencyNodeName ?? originAgencyNode?.description ?? riderOriginAddress)
                : riderOriginAddress;

            const resolvedDestinationAddress = destinationUsesAgencyNode
                ? (destinationAgencyNode?.agencyNodeName ?? destinationAgencyNode?.description ?? riderDestinationAddress)
                : riderDestinationAddress;

            const resolvedSavedOriginAddress = originUsesAgencyNode
                ? (originAgencyNode?.latitude != null && originAgencyNode?.longitude != null
                    ? await reverseGeocodeCoordinates(originAgencyNode.latitude, originAgencyNode.longitude)
                    : resolvedOriginAddress)
                : (riderOriginAddress?.trim() ? riderOriginAddress : resolvedOriginAddress);

            const resolvedSavedDestinationAddress = destinationUsesAgencyNode
                ? (destinationAgencyNode?.latitude != null && destinationAgencyNode?.longitude != null
                    ? await reverseGeocodeCoordinates(destinationAgencyNode.latitude, destinationAgencyNode.longitude)
                    : resolvedDestinationAddress)
                : (riderDestinationAddress?.trim() ? riderDestinationAddress : resolvedDestinationAddress);
            const safeSavedOriginAddress = resolvedSavedOriginAddress ?? resolvedOriginAddress ?? "";
            const safeSavedDestinationAddress = resolvedSavedDestinationAddress ?? resolvedDestinationAddress ?? "";

            console.log("[TripSchedule][ResolvedSides]", {
                originMode: originUsesAgencyNode ? "AgencyNode" : "Address",
                destinationMode: destinationUsesAgencyNode ? "AgencyNode" : "Address",
                originSearchBasis: SearchType[originBasis],
                destinationSearchBasis: SearchType[destinationBasis],
                useOriginAddressWalk: !originUsesAgencyNode,
                useDestinationAddressWalk: !destinationUsesAgencyNode,
            });

            console.log("[TripSchedule][RiderTripPayload]", {
                patronId,
                originAddress: resolvedOriginAddress,
                destinationAddress: resolvedDestinationAddress,
                riderOriginNode: resolvedRiderOriginNode,
                riderDestinationNode: resolvedRiderDestinationNode,
                originSearchBasis: SearchType[originBasis],
                destinationSearchBasis: SearchType[destinationBasis],
                originValueSource: originUsesAgencyNode ? "agencyNodeNameOrDescription" : "address",
                destinationValueSource: destinationUsesAgencyNode ? "agencyNodeNameOrDescription" : "address",
            });

            console.log("[TripSchedule][SavedAddressPayload]", {
                patronId,
                originAddressToSave: resolvedSavedOriginAddress,
                destinationAddressToSave: resolvedSavedDestinationAddress,
                originSavedSource: originUsesAgencyNode ? "reverseGeocodeFromAgencyNode" : "providedAddress",
                destinationSavedSource: destinationUsesAgencyNode ? "reverseGeocodeFromAgencyNode" : "providedAddress",
            });

            const {primary, secondary, tertiary} = tripOption;
            const destinationNodeId = tertiary?.destinationNode ?? secondary?.destinationNode ?? primary.destinationNode;

            if (!destinationNodeId) throw new Error("Destination Node ID is missing!");

            // Extract fares from tripOption (frontend sends per-leg fares as `calculatedFare` or `fare`)
            const pFare = Number(primary?.calculatedFare ?? primary?.fare ?? 0) || 0;
            const sFare = Number(secondary?.calculatedFare ?? secondary?.fare ?? 0) || 0;
            const tFare = Number(tertiary?.calculatedFare ?? tertiary?.fare ?? 0) || 0;

            const normalizeAccessMode = (value: unknown): "drive" | "walk" | null => {
                if (typeof value !== "string") return null;
                const mode = value.trim().toLowerCase();
                if (mode === "drive" || mode === "car") return "drive";
                if (mode === "walk" || mode === "foot") return "walk";
                return null;
            };

            // Extract access data from payload (prefer nested data, then fallback to flat legacy fields)
            const durationData = {
                preTransit: Number(tripOption.durationData?.preTransit ?? tripOption.riderToTripOriginDuration ?? 0) || 0,
                transfer1: Number(tripOption.durationData?.transfer1 ?? tripOption.firstTransferWalkDuration ?? 0) || 0,
                transfer2: Number(tripOption.durationData?.transfer2 ?? tripOption.secondTransferWalkDuration ?? 0) || 0,
                postTransit: Number(tripOption.durationData?.postTransit ?? tripOption.riderToTripDestinationDuration ?? 0) || 0,
            };

            const distanceData = {
                preTransit: Number(tripOption.distanceData?.preTransit ?? tripOption.riderToTripOriginDistance ?? 0) || 0,
                transfer1: Number(tripOption.distanceData?.transfer1 ?? tripOption.firstTransferWalkDistance ?? 0) || 0,
                transfer2: Number(tripOption.distanceData?.transfer2 ?? tripOption.secondTransferWalkDistance ?? 0) || 0,
                postTransit: Number(tripOption.distanceData?.postTransit ?? tripOption.riderToTripDestinationDistance ?? 0) || 0,
            };

            const originMode = normalizeAccessMode(tripOption.originMode)
                ?? (durationData.preTransit > 0 || distanceData.preTransit > 0
                    ? (tripOption.offerPreTransitRideOnDemand ? "drive" : "walk")
                    : null);

            const destinationMode = normalizeAccessMode(tripOption.destinationMode)
                ?? (durationData.postTransit > 0 || distanceData.postTransit > 0
                    ? (tripOption.offerPostTransitRideOnDemand ? "drive" : "walk")
                    : null);

            const fareData = {
                primary: pFare,
                secondary: sFare,
                tertiary: tFare,
            };

            // Create rider trip (without fare columns - will be stored in ride_metadata)
            const createdRiderTrip = await this.riderTripRepository.createRiderTrip({
                patronId,
                originAddress: resolvedOriginAddress,
                destinationAddress: resolvedDestinationAddress,
                riderOriginNode: resolvedRiderOriginNode,
                riderDestinationNode: resolvedRiderDestinationNode,
                originSearchBasis: SearchType[originBasis],
                destinationSearchBasis: SearchType[destinationBasis],
                departureTime: DateTime.fromFormat(
                    tripOption.tripStartNodeConfirmedDepartureDateTime ?? "",
                    "yyyy-MM-dd HH:mm:ss",
                    {zone: "UTC"}
                ).toJSDate().toISOString(),
                arrivalTime: DateTime.fromISO(
                    tripOption.tripEndNodeConfirmedDateTime ?? ""
                ).toJSDate().toISOString(),
                // Store original departure and arrival times from search results (normalize to HH:mm:ss format)
                originalDepartureTime: this.normalizeTimeToHHMMSS(tripOption.originalDepartureTime),
                originalArrivalTime: this.normalizeTimeToHHMMSS(tripOption.originalArrivalTime),
                status: "SCHEDULED",
                dbmTag: null,
                timeFlexibility: null,
            }, {}, transaction);

            const riderTripId = createdRiderTrip?.riderTripId;
            if (!riderTripId) throw new Error("Failed to create RiderTrip");

            // Persist the origin/destination used for this scheduled trip into SavedAddress
            try {
                await this.savedAddressRepository.addSavedAddress(patronId, safeSavedOriginAddress, safeSavedDestinationAddress);
            } catch (err) {
                // Do not fail the scheduling flow if saving the address fails; log and continue
                console.error("Failed to save address for patron", patronId, err);
            }

            // Create RideMetadata record with fare and walk data
            // Choose ride-on-demand providers if not provided by client
            const providers = ["uber", "lyft", "waymo"];
            const startRideName = typeof (tripOption as any).startRideName === "string"
                ? (tripOption as any).startRideName
                : ((tripOption as any).offerPreTransitRideOnDemand ? providers[Math.floor(Math.random() * providers.length)] : null);
            const endRideName = typeof (tripOption as any).endRideName === "string"
                ? (tripOption as any).endRideName
                : ((tripOption as any).offerPostTransitRideOnDemand ? providers[Math.floor(Math.random() * providers.length)] : null);

            await this.rideMetadataRepository.createRideMetadata({
                riderTripId,
                fareData,
                durationData,
                distanceData,
                originMode,
                destinationMode,
                startRideName,
                endRideName,
            }, {}, transaction);

            // Process trip legs
            const tripLegs: TripDetail[] = [primary, secondary, tertiary].filter(Boolean) as TripDetail[];
            const tripPassengersData: Array<{ riderTripId: number; tripNodeId: number; tripRank: number }> = [];
            let globalRank = 0;

            for (const leg of tripLegs) {
                const tripInfo = await tripRepo.findTripByPK(leg.az3TripId, ["fixedTrip"]);
                const isFlexible = tripInfo?.fixedTrip === false;

                if (isFlexible) {
                    // Find pickup and drop-off nodes
                    const [pickupNode, dropOffNode] = await Promise.all([
                        this.tripNodeRepository.findTripNode({
                            where: {tripId: leg.az3TripId, agencyNodeId: leg.originNode},
                            attributes: ["tripNodeId", "status", "rank"]
                        }),
                        this.tripNodeRepository.findTripNode({
                            where: {tripId: leg.az3TripId, agencyNodeId: leg.destinationNode},
                            attributes: ["tripNodeId", "status", "rank"]
                        })
                    ]);

                    // Add pickup node
                    if (pickupNode) {
                        tripPassengersData.push({
                            riderTripId,
                            tripNodeId: pickupNode.tripNodeId,
                            tripRank: globalRank++
                        });
                    }

                    // Add drop-off node (avoid duplicate)
                    if (dropOffNode && (!pickupNode || dropOffNode.tripNodeId !== pickupNode.tripNodeId)) {
                        tripPassengersData.push({
                            riderTripId,
                            tripNodeId: dropOffNode.tripNodeId,
                            tripRank: globalRank++
                        });
                    }

                    // Update trip to fixed
                    await this.tripRepository.updateTrip(
                        {departureFlexibility: 0, fixedTrip: true},
                        {id: leg.az3TripId},
                        transaction
                    );

                    // Get driver origin and destination ranks
                    const [driverOrigin, driverDestination] = await Promise.all([
                        this.tripNodeRepository.findTripNode({
                            where: {tripId: leg.az3TripId, status: "ORIGIN"},
                            attributes: ["rank"]
                        }),
                        this.tripNodeRepository.findTripNode({
                            where: {tripId: leg.az3TripId, status: "DESTINATION"},
                            attributes: ["rank"]
                        })
                    ]);

                    // Delete intermediate trip nodes
                    await this.tripNodeRepository.deleteTripNode({
                        where: {
                            tripId: leg.az3TripId,
                            [Op.not]: {
                                [Op.or]: [
                                    {rank: pickupNode?.rank},
                                    {rank: dropOffNode?.rank},
                                    {status: "ORIGIN"},
                                    {status: "DESTINATION"}
                                ]
                            }
                        },
                        transaction
                    });

                    // Update node statuses to SCHEDULED (if not ORIGIN/DESTINATION)
                    const nodesToUpdate = [
                        pickupNode?.status !== "ORIGIN" && pickupNode?.tripNodeId,
                        dropOffNode?.status !== "DESTINATION" && dropOffNode?.tripNodeId
                    ].filter(Boolean);

                    if (nodesToUpdate.length > 0) {
                        await this.tripNodeRepository.updateTripNode(
                            {status: "SCHEDULED"},
                            {tripNodeId: {[Op.in]: nodesToUpdate}},
                            transaction
                        );
                    }

                    // Update Neo4j graph database (new schema: DRIVE relationships on agency_nodes)
                    const neo4jSession = neo4jDriver.session({database: 'neo4j'});
                    const ranksToKeep: Array<number> = Array.from(new Set([
                        leg.originRank,
                        leg.destinationRank,
                        driverOrigin?.rank,
                        driverDestination?.rank
                    ])).filter((v): v is number => v !== undefined).sort();

                    if (ranksToKeep.length) {
                        for (let rank of ranksToKeep) {
                            await this.tripNodeRepository.updateTripNode(
                                {
                                    ...(rank >= leg.originRank! && {departureTime: sequelize.literal(`departure_time + INTERVAL '${leg.addedDelay} seconds'`)}),
                                    ...(rank > leg.originRank! && {arrivalTime: sequelize.literal(`arrival_time + INTERVAL '${leg.addedDelay} seconds'`)})
                                },
                                {tripId: leg.az3TripId, rank: rank},
                                transaction
                            );
                        }
                        let reRanker: number = 0;
                        for (let rank of ranksToKeep) {
                            await this.tripNodeRepository.updateTripNode(
                                {rank: reRanker},
                                {tripId: leg.az3TripId, rank: rank},
                                transaction
                            );
                            ++reRanker;
                        }
                    }

                    try {
                        await neo4jSession.executeWrite(async (tx) => {
                            // Delete DRIVE relationships not in ranksToKeep for this trip
                            await tx.run(
                                `MATCH ()-[r:DRIVE {trip_id: toInteger($tripId)}]->()
                                 WHERE NOT r.rank IN $ranksToKeep
                                 DELETE r`,
                                {tripId: neo4j.int(leg.az3TripId), ranksToKeep}
                            );

                            // Update times on kept DRIVE relationships
                            if (ranksToKeep.length) {
                                await tx.run(
                                    `MATCH ()-[r:DRIVE {trip_id: toInteger($tripId)}]->()
                                     WHERE r.rank IN $ranksToKeep
                                     SET r.departure_time = CASE
                                             WHEN r.rank >= $originRank
                                             THEN r.departure_time + duration({seconds: $addedDelay})
                                             ELSE r.departure_time
                                         END,
                                         r.arrival_time = CASE
                                             WHEN r.rank > $originRank
                                             THEN r.arrival_time + duration({seconds: $addedDelay})
                                             ELSE r.arrival_time
                                         END`,
                                    {
                                        tripId: neo4j.int(leg.az3TripId),
                                        ranksToKeep,
                                        originRank: neo4j.int(leg.originRank ?? 0),
                                        addedDelay: neo4j.int(leg.addedDelay ?? 0)
                                    }
                                );

                                // Re-rank DRIVE relationships
                                let reRanker = 0;
                                for (let rank of ranksToKeep) {
                                    await tx.run(
                                        `MATCH ()-[r:DRIVE {trip_id: toInteger($tripId)}]->()
                                         WHERE r.rank = $rank
                                         SET r.rank = $reRank`,
                                        {
                                            tripId: neo4j.int(leg.az3TripId),
                                            rank: neo4j.int(rank),
                                            reRank: neo4j.int(reRanker)
                                        }
                                    );
                                    ++reRanker;
                                }
                            }

                            // Mark confirmed stops on DRIVE relationships
                            await tx.run(
                                `MATCH ()-[r:DRIVE {trip_id: toInteger($tripId)}]->()
                                 WHERE r.rank IN $ranksToUpdate
                                 SET r.confirmed_stop = true, r.stop_penalty = 0`,
                                {
                                    tripId: neo4j.int(leg.az3TripId),
                                    ranksToUpdate: ranksToKeep
                                }
                            );
                        });
                    } finally {
                        await neo4jSession.close();
                    }
                } else {
                    // FIXED trip - get all nodes between origin and destination ranks
                    const nodes = await this.tripNodeRepository.findTripNodes({
                        where: {
                            tripId: leg.az3TripId,
                            rank: {
                                [Op.gte]: leg.originRank ?? 0,
                                [Op.lte]: leg.destinationRank ?? Infinity
                            }
                        },
                        attributes: ["tripNodeId"],
                        order: [["rank", "ASC"]]
                    });

                    nodes.forEach(node => {
                        tripPassengersData.push({
                            riderTripId,
                            tripNodeId: node.tripNodeId,
                            tripRank: globalRank++
                        });
                    });
                }
            }

            // Batch insert passenger routes
            if (tripPassengersData.length > 0) {
                await this.tripPassengerRepository.batchImportPassengerRoutes(tripPassengersData, transaction);

                // Persist selected rider scope nodes (Primary/Hub/Station per search depth).
                // Only fall back to scheduled path endpoints when selected values are missing.
                const firstTripNodeId = tripPassengersData[0]?.tripNodeId ?? null;
                const lastTripNodeId = tripPassengersData[tripPassengersData.length - 1]?.tripNodeId ?? null;

                if (firstTripNodeId || lastTripNodeId) {
                    const endpointTripNodes = await this.tripNodeRepository.findTripNodes({
                        where: {
                            tripNodeId: {
                                [Op.in]: [firstTripNodeId, lastTripNodeId].filter(Boolean)
                            }
                        },
                        attributes: ["tripNodeId", "agencyNodeId"]
                    });

                    const endpointNodeByTripNodeId = new Map(
                        endpointTripNodes.map((node) => [node.tripNodeId, node.agencyNodeId ?? null])
                    );

                    const persistedOriginNode = resolvedRiderOriginNode ?? endpointNodeByTripNodeId.get(firstTripNodeId) ?? null;
                    const persistedDestinationNode = resolvedRiderDestinationNode ?? endpointNodeByTripNodeId.get(lastTripNodeId) ?? null;

                    await this.riderTripRepository.updateRiderTrip(
                        {
                            riderOriginNode: persistedOriginNode,
                            riderDestinationNode: persistedDestinationNode,
                        },
                        {riderTripId},
                        transaction
                    );

                }
            }

            await transaction.commit();

            return {
                status: 200,
                data: {
                    message: "Trip scheduled successfully",
                    riderTripId,
                    departureTime: DateTime.fromFormat(
                        tripOption.tripStartNodeConfirmedDepartureDateTime ?? "",
                        "yyyy-MM-dd HH:mm:ss",
                        {zone: "UTC"}
                    ).toJSDate().toISOString(),
                    patronId,
                    passengerNodesInserted: tripPassengersData.length
                }
            };

        } catch (error: any) {
            await transaction.rollback();
            return {status: 500, data: {message: error.message || "Failed to schedule trip"}};
        }
    }

    private async processTripsToUnifiedFormat(
        classifiedTrips: Array<ClassifiedTrip>,
        riderTripDirectDistance: number,
        riderTripDirectDuration: number,
        outputLog: string, primaryCoordinate: {
            originCoordinates: Coordinate, destinationCoordinates: Coordinate
        }
    ): Promise<UnifiedTrips> {
        outputLog = outputLog.concat(`\n\nTotal Identified trips ${classifiedTrips.length}`);

        outputLog = outputLog.concat(`\n\nHow to read trips:
┌────────────────────────────────── EXAMPLE ───────────────────────────────────┐
│ (Departure Time) ● Start Agency Node ID [Agency Node Location]               │
│                  │                                                           │
│                  │ AZ3 Trip ID [Agency Trip ID]                              │
│                  │                                                           │
│ (Arrival Time)   ● Stop Agency Node ID [Agency Node Location]                │
│                                                                              │
│                  ⇓                                                           │
│                                                                              │
│ (Departure Time) ● Start Agency Node ID [Agency Node Location]               │
│                  │                                                           │
│                  │ AZ3 Trip ID [Agency Trip ID]                              │
│                  │                                                           │
│ (Arrival Time)   ● Stop Agency Node ID [Agency Node Location]                │
│                                                                              │
│                  ⇓                                                           │
│                                                                              │
│ (Departure Time) ● Start Agency Node ID [Agency Node Location]               │
│                  │                                                           │
│                  │ AZ3 Trip ID [Agency Trip ID]                              │
│                  │                                                           │
│ (Arrival Time)   ● Stop Agency Node ID [Agency Node Location]                │
└──────────────────────────────────────────────────────────────────────────────┘
\n✔ Means Trip Accepted
\n❌ Means Trip Rejected`);

        // CSV header: columns for up to 3 legs
        let outputCsv = "FromNodeDescription_Leg1,FromTime_Leg1,RouteDescription_Leg1,ToNodeDescription_Leg1,ToTime_Leg1," +
            "FromNodeDescription_Leg2,FromTime_Leg2,RouteDescription_Leg2,ToNodeDescription_Leg2,ToTime_Leg2," +
            "FromNodeDescription_Leg3,FromTime_Leg3,RouteDescription_Leg3,ToNodeDescription_Leg3,ToTime_Leg3," +
            "CumDuration,QualityFactor,Status\n";

        let shortestDuration = Number.POSITIVE_INFINITY;
        let longestDuration = Number.NEGATIVE_INFINITY;
        const unifiedTrips: UnifiedTripData[] = [];
        let walkDistanceSet: Record<string, number> = {};
        const accessEgressRideOnDemandMiles = ACCESS_EGRESS_RIDE_ON_DEMAND_MILES;
        const timeQualityThreshold: number = (await new DBSummaryService().getTimeQualityThreshold()).data.timeQualityThreshold;

        for (let i = 0; i < Math.ceil(classifiedTrips.length / 50); ++i) {

            await Promise.all(
                classifiedTrips.slice(i * 50, ((i + 1) * 50)).map(async (primaryClassifiedTrip: ClassifiedTrip) => {
                    let tripCumulativeDistance = 0;
                    const legs: UnifiedTripLeg[] = [];
                    let finalNodeArrivalDateTime = "";

                    let userOriginToSelectedOriginDistance = -1 * Infinity;
                    let userDestinationToSelectedDestinationDistance = -1 * Infinity;


                    const processLeg = async (
                        trip: ClassifiedTripLeg | undefined,
                        legType: string,
                        isLastLeg: boolean,
                        raptorLeg?: {from_stop_id?: string; to_stop_id?: string; shape_id?: string}
                    ) => {
                        if (!trip || !trip.driverTrip) return;

                        const adjustedTimesFromArray: string[] = Array.isArray(trip.adjustedDepartureArrivalDateTimes)
                            ? trip.adjustedDepartureArrivalDateTimes
                            : [];

                        if (adjustedTimesFromArray[1]) {
                            finalNodeArrivalDateTime = adjustedTimesFromArray[1];
                        }

                        const initialRank = trip.driverTrip.tripNodes?.at(0)?.rank ?? 0;

                        // Find actual pickup and drop-off nodes
                        const pickupNode = trip.driverTrip.tripNodes?.find(n => n.rank === trip.riderOriginRank);
                        const dropOffNode = trip.driverTrip.tripNodes?.find(n => n.rank === trip.riderDestinationRank);

                        const hydrateAgencyNodeCoords = async (
                            node: TripNodeAssociatedTripDto | undefined,
                            stopId?: string
                        ) => {
                            if (!node?.agencyNode || !stopId) return;
                            const lat = Number(node.agencyNode.latitude);
                            const lon = Number(node.agencyNode.longitude);
                            if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) return;
                            const stop = await this.raptorClient.getStop(stopId);
                            if (!stop) return;
                            node.agencyNode.latitude = stop.lat;
                            node.agencyNode.longitude = stop.lon;
                        };

                        await hydrateAgencyNodeCoords(pickupNode, raptorLeg?.from_stop_id);
                        await hydrateAgencyNodeCoords(dropOffNode, raptorLeg?.to_stop_id);

                        if (!pickupNode || !dropOffNode || !pickupNode.agencyNode || !dropOffNode.agencyNode) {
                            return;
                        }

                        // Cache walk distance per coordinate pair to avoid duplicate OSRM calls.
                        const getOrCalculateWalkDistance = async (
                            coordinateA: Coordinate,
                            coordinateB: Coordinate
                        ): Promise<number> => {
                            const key = `${coordinateA.latitude},${coordinateA.longitude}-${coordinateB.latitude},${coordinateB.longitude}`;
                            if (walkDistanceSet[key] !== undefined) {
                                return walkDistanceSet[key];
                            }
                            // distanceSet[key] = distance;
                            return ((await getTravelMetric({
                                origin: coordinateA,
                                destination: coordinateB,
                                mode: "foot",
                                provider: "osrm",
                                snap: true,
                                fallbackPolicy: "crow",
                            })).distanceMeters ?? 0) / 1609.34;
                        };

                        if (legType === "primary") {
                            userOriginToSelectedOriginDistance = await getOrCalculateWalkDistance(
                                primaryCoordinate.originCoordinates, {
                                    latitude: pickupNode.agencyNode.latitude, longitude: pickupNode.agencyNode.longitude
                                } as Coordinate
                            );
                        }
                        userDestinationToSelectedDestinationDistance = await getOrCalculateWalkDistance(
                            {
                                latitude: dropOffNode.agencyNode.latitude, longitude: dropOffNode.agencyNode.longitude
                            } as Coordinate,
                            primaryCoordinate.destinationCoordinates
                        );

                        const addedDelay = trip.addedDelay ?? 0;

                        // Build tripNodes: only pickup & drop-off for flexible
                        const tripNodes = trip.driverTrip.fixedTrip
                            ? trip.driverTrip.tripNodes?.slice(
                            trip.riderOriginRank - initialRank,
                            trip.riderDestinationRank - initialRank + 1
                        ) ?? []
                            : (() => {
                                const nodes: TripNodeAssociatedTripDto[] = [];
                                if (pickupNode) nodes.push(pickupNode);

                                if (dropOffNode && dropOffNode !== pickupNode) nodes.push(dropOffNode);

                                return nodes;
                            })();

                        // Recalculate cumulative distance/time for rider's segment only
                        const filteredNodes = tripNodes.filter(Boolean);
                        const originalCumDistances = filteredNodes.map(n => n.cumDistance || 0);
                        const originalCumTimes = filteredNodes.map(n => n.cumTime || 0);

                        let previousCumDistance = 0;
                        let previousCumTime = 0;

                        filteredNodes.forEach((node: TripNodeAssociatedTripDto, index: number) => {
                            if (index === 0) {
                                node.cumDistance = 0;
                                node.cumTime = 0;
                            } else {
                                const currentFromOrigin = originalCumDistances[index];
                                const previousFromOrigin = originalCumDistances[index - 1];
                                node.cumDistance = (currentFromOrigin - previousFromOrigin) + previousCumDistance;

                                const currentTimeFromOrigin = originalCumTimes[index];
                                const previousTimeFromOrigin = originalCumTimes[index - 1];
                                node.cumTime = (currentTimeFromOrigin - previousTimeFromOrigin) + previousCumTime;
                            }

                            previousCumDistance = node.cumDistance;
                            previousCumTime = node.cumTime;

                            // Apply delay to nodes after pickup
                            if (node.rank >= trip.riderOriginRank) {
                                const delay = {seconds: addedDelay};
                                const fmt = (t: string) => DateTime.fromFormat(t, 'HH:mm:ss');
                                const destinationTime = node.arrivalTime ?? node.departureTime;
                                if (destinationTime && node.rank > trip.riderOriginRank) {
                                    node.delayedDestinationArrivalTime = fmt(destinationTime).plus(delay).toFormat('HH:mm:ss');
                                }
                                if (node.departureTime) {
                                    node.delayedOriginDepartureTime = fmt(node.departureTime).plus(delay).toFormat('HH:mm:ss');
                                }
                            }
                        });

                        const leg: UnifiedTripLeg = {
                            legType: this.legKeyFromIndex(legs.length),
                            az3TripId: trip.driverTrip.id,
                            tripId: trip.driverTrip.tripId,
                            tripName: trip.driverTrip.tripName!,
                            accountId: trip.driverTrip.route?.routeAccount?.accountId ?? NaN,
                            agencyAccountId: trip.driverTrip.route?.routeAccount?.agencyAccountId,
                            patronAccountId: trip.driverTrip.route?.routeAccount?.patronAccountId,
                            routeId: trip.driverTrip.route?.routeId!,
                            tripDirection: trip.driverTrip.direction ?? "",
                            originNode: 0,
                            originNodeDescription: "",
                            destinationNode: 0,
                            destinationNodeDescription: "",
                            originDepartureTime: pickupNode?.departureTime ?? pickupNode?.arrivalTime ?? null,
                            destinationArrivalTime: dropOffNode?.arrivalTime ?? dropOffNode?.departureTime ?? null,
                            adjustedDepartureArrivalDateTimes: adjustedTimesFromArray,
                            tripDuration: trip.riderCumulativeDuration ?? NaN,
                            tripNodes,
                            transferWaitTime: isLastLeg ? 0 : trip.transferWaitTime,
                            transferWalkDuration: trip.transferWalkDuration ?? 0,
                            transferWalkDistance: trip.transferWalkDistance ?? 0,
                            shapeId: trip.driverTrip.shapeId ?? NaN,
                            routeLongName: trip.driverTrip.route?.routeLongName ?? "",
                            routeShortName: trip.driverTrip.route?.routeShortName ?? "",
                            fixedTrip: trip.driverTrip.fixedTrip,
                            originRank: pickupNode?.rank,
                            destinationRank: dropOffNode?.rank ?? NaN,
                            az3RouteId: trip.driverTrip.routeId ?? NaN,
                            originZone: pickupNode?.agencyNode?.zoneId ?? null,
                            destinationZone: dropOffNode?.agencyNode?.zoneId ?? null,
                            addedDelay,
                            confirmedDepartureDate: trip.confirmedDepartureDate,
                            originalDate: trip.tripOriginalDate,
                            raptorFromStopId: raptorLeg?.from_stop_id,
                            raptorToStopId: raptorLeg?.to_stop_id,
                            raptorShapeId: raptorLeg?.shape_id,
                        };


                        if (!trip.driverTrip.fixedTrip) {
                            leg.tripDuration = Number(trip.riderCumulativeDuration);
                        }


                        // Set origin/destination nodes
                        if (trip.driverTrip.fixedTrip) {
                            const firstNode = trip.driverTrip.tripNodes?.at(trip.riderOriginRank - initialRank);
                            const lastNode = trip.driverTrip.tripNodes?.at(trip.riderDestinationRank - initialRank);
                            leg.originNode = firstNode?.agencyNodeId ?? NaN;
                            leg.destinationNode = lastNode?.agencyNodeId ?? NaN;
                            leg.originNodeDescription = firstNode?.agencyNode?.agencyNodeName ?? firstNode?.agencyNode?.agencyNodeId ?? "";
                            leg.destinationNodeDescription = lastNode?.agencyNode?.agencyNodeName ?? lastNode?.agencyNode?.agencyNodeId ?? "";
                        } else {
                            // FLEXIBLE: ONLY pickup & drop-off
                            leg.originNode = pickupNode?.agencyNodeId ?? NaN;
                            leg.destinationNode = dropOffNode?.agencyNodeId ?? NaN;
                            leg.originNodeDescription = pickupNode?.agencyNode?.agencyNodeName ?? pickupNode?.agencyNode?.agencyNodeId ?? "Pickup";
                            leg.destinationNodeDescription = dropOffNode?.agencyNode?.agencyNodeName ?? dropOffNode?.agencyNode?.agencyNodeId ?? "Drop-off";
                        }

                        legs.push(leg);
                    };

                    const flattenClassifiedLegs = (root: ClassifiedTripLeg | undefined): ClassifiedTripLeg[] => {
                        const chain: ClassifiedTripLeg[] = [];
                        let current = root;
                        while (current) {
                            chain.push(current);
                            current = current.intersectingTrip;
                        }
                        return chain;
                    };

                    const classifiedChain = flattenClassifiedLegs(primaryClassifiedTrip.classifiedTripLeg);
                    for (let legIdx = 0; legIdx < classifiedChain.length; legIdx++) {
                        await processLeg(
                            classifiedChain[legIdx],
                            this.legKeyFromIndex(legIdx),
                            legIdx === classifiedChain.length - 1,
                            primaryClassifiedTrip.raptorTransitLegs?.[legIdx]
                        );
                    }

                    // Calculate total trip duration by summing all leg times, transfer times, and walk times
                    // Note: transferWaitTime already includes the walk time between transfers, so we don't double-count
                    const recalculatedTripCumulativeDuration = parseFloat(
                        (
                            legs.reduce((sum, leg) => sum + (leg.tripDuration ?? 0), 0) +
                            legs.reduce((sum, leg) => sum + (leg.transferWaitTime ?? 0), 0) +
                            (primaryClassifiedTrip.originNodeWalkDuration ?? 0) +
                            (primaryClassifiedTrip.destinationNodeWalkDuration ?? 0)
                        ).toFixed(2)
                    );

                    const preTransitRideOnDemand =
                        typeof primaryClassifiedTrip.offerPreTransitRideOnDemand === "boolean"
                            ? primaryClassifiedTrip.offerPreTransitRideOnDemand
                            : userOriginToSelectedOriginDistance >= accessEgressRideOnDemandMiles;
                    const postTransitRideOnDemand =
                        typeof primaryClassifiedTrip.offerPostTransitRideOnDemand === "boolean"
                            ? primaryClassifiedTrip.offerPostTransitRideOnDemand
                            : userDestinationToSelectedDestinationDistance >= accessEgressRideOnDemandMiles;

                    const unifiedTrip: UnifiedTripData = {
                        tripStartNodeConfirmedDate: legs.at(0)?.confirmedDepartureDate!,
                        timeQuality: parseFloat((recalculatedTripCumulativeDuration / riderTripDirectDuration).toFixed(2)),
                        tripCumulativeDuration: recalculatedTripCumulativeDuration,
                        tripCumulativeDistance: parseFloat(tripCumulativeDistance.toFixed(1)),
                        riderTripDirectDistance,
                        riderTripDirectDuration,
                        combination: primaryClassifiedTrip.classifiedTripLeg.combination!,
                        legs,
                        optionType: legs.length > 2 ? 2 : legs.length > 1 ? 1 : 0,
                        tripEndNodeConfirmedDate: finalNodeArrivalDateTime,
                        userOriginToSelectedOriginDistance: userOriginToSelectedOriginDistance,
                        userDestinationToSelectedDestinationDistance: userDestinationToSelectedDestinationDistance,
                        offerPreTransitRideOnDemand: preTransitRideOnDemand,
                        offerPostTransitRideOnDemand: postTransitRideOnDemand,
                        riderToTripOriginDuration: primaryClassifiedTrip.originNodeWalkDuration ?? 0,
                        riderToTripDestinationDuration: primaryClassifiedTrip.destinationNodeWalkDuration ?? 0,
                        riderToTripOriginDistance: primaryClassifiedTrip.originNodeWalkDistance ?? 0,
                        riderToTripDestinationDistance: primaryClassifiedTrip.destinationNodeWalkDistance ?? 0,
                        riderOriginAgencyNode: primaryClassifiedTrip.riderOriginAgencyNode,
                        riderDestinationAgencyNode: primaryClassifiedTrip.riderDestinationAgencyNode,
                        originDestinationPairSelected: primaryClassifiedTrip.originDestinationPairSelected,
                        searchDepthCode: (primaryClassifiedTrip as any).searchDepthCode,
                        tripKey: primaryClassifiedTrip.tripKey,
                        originalDepartureTime: primaryClassifiedTrip.originalDepartureTime,
                        originalArrivalTime: primaryClassifiedTrip.originalArrivalTime,
                        raptorTransitLegs: primaryClassifiedTrip.raptorTransitLegs,
                    };

                    unifiedTrips.push(unifiedTrip);
                    longestDuration = Math.max(longestDuration, recalculatedTripCumulativeDuration);
                    shortestDuration = Math.min(shortestDuration, recalculatedTripCumulativeDuration);

                    outputLog = outputLog.concat(`\n${unifiedTrip.timeQuality <= timeQualityThreshold ? "✔" : "❌"}`);
                    outputLog = outputLog.concat(`\nTrip cumulative duration: ${unifiedTrip.tripCumulativeDuration} minute(s)`);
                    outputLog = outputLog.concat(`\nTrip time quality ratio: ${unifiedTrip.timeQuality}\n\n`);
                    legs.forEach((leg, legIdx) => {
                        if (legIdx > 0) {
                            outputLog = outputLog.concat("\n\n" + " ".repeat(17) + "⇓\n\n");
                        }

                        const depStr = `(${leg.tripNodes.at(0)?.departureTime ?? 'N/A'})`.padEnd(16, ' ');
                        const arrStr = `(${leg.tripNodes.at(-1)?.arrivalTime ?? 'N/A'})`.padEnd(16, ' ');

                        outputLog = outputLog.concat(
                            `${depStr} ● ${leg.originNode} [${leg.originNodeDescription}]\n` +
                            " ".repeat(17) + `│\n` +
                            " ".repeat(17) + `│ ${leg.az3TripId} [${leg.tripId}]\n` +
                            " ".repeat(17) + `│\n` +
                            `${arrStr} ● ${leg.destinationNode} [${leg.destinationNodeDescription}]`
                        );
                    });
                    outputLog = outputLog.concat("\n****************************************************************************************************");

                    // Build CSV row for this trip
                    const csvEscape = (val: string | number | null | undefined) => {
                        const s = String(val ?? "");
                        // Wrap in quotes if contains comma, quote, or newline
                        if (s.includes(",") || s.includes('"') || s.includes("\n")) {
                            return `"${s.replace(/"/g, '""')}"`;
                        }
                        return s;
                    };
                    const csvLegFields: string[] = [];
                    for (let legIdx = 0; legIdx < 3; legIdx++) {
                        const leg = legs[legIdx];
                        if (leg) {
                            csvLegFields.push(
                                csvEscape(leg.originNodeDescription),
                                csvEscape(leg.originDepartureTime),
                                csvEscape(leg.routeShortName || leg.routeLongName),
                                csvEscape(leg.destinationNodeDescription),
                                csvEscape(leg.destinationArrivalTime)
                            );
                        } else {
                            csvLegFields.push("", "", "", "", "");
                        }
                    }
                    csvLegFields.push(
                        csvEscape(unifiedTrip.tripCumulativeDuration),
                        csvEscape(unifiedTrip.timeQuality),
                        unifiedTrip.timeQuality <= timeQualityThreshold ? "Accepted" : "Rejected"
                    );
                    outputCsv += csvLegFields.join(",") + "\n";
                })
            );
        }

        return {
            unifiedTrips,
            totalTripsIdentified: classifiedTrips.length,
            shortestDuration,
            longestDuration,
            outputLog,
            outputCsv,
        };
    }

    private async formatForWeb(
        processedData: {
            unifiedTrips: UnifiedTripData[];
            totalTripsIdentified: number;
            shortestDuration: number;
            longestDuration: number;
            outputLog: string;
            outputCsv: string;
        },
        _session: SessionDto | null,
        metricClassifiedTrips: any,
        outputLog: string,
        riderOriginAddress: string,
        riderDestinationAddress: string,
        originSearchBasis: SearchType,
        destinationSearchBasis: SearchType,
        _originNodeIdFinal: number | null,
        _destinationNodeIdFinal: number | null
    ): Promise<any> {
        let {unifiedTrips} = processedData;
        outputLog = processedData.outputLog;

        outputLog = outputLog.concat(
            `\n\nSort the trips based on cumulative trip duration`
        );

        // unifiedTrips.sort((a, b) =>
        //     a.optionType !== b.optionType
        //         ? a.optionType - b.optionType
        //         : a.tripCumulativeDuration - b.tripCumulativeDuration
        // );
        outputLog = outputLog.concat(
            `\n\nFilter the trips based on the time quality calculated from total cumulative and rider direct expected time and then take 5 trips of each combination`
        );

        // Calculate fares only for the filtered trips
        unifiedTrips = await this.processFareOnUnifiedTrips(
            unifiedTrips,
            _session?.user?.account?.patronAccount?.fareCategory ?? null
        );

        const webTrips: Array<CalculatedTrip> = unifiedTrips.map((trip) => this.mapToWebTrip(trip, riderOriginAddress, riderDestinationAddress, originSearchBasis, destinationSearchBasis));

        const LOG_DIR = path.join(
            __dirname,
            "..",
            "util",
            "logs",
            "tripSearchAlgorithmLogs"
        );
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        const logFileName = path.join(LOG_DIR, `${timestamp}.log`);
        fs.writeFile(logFileName, outputLog, {flag: "a"}, () => {
        });

        const responseData = {
            nodeSearchTime: metricClassifiedTrips.nodeSearchTime,
            graphSearchTime: metricClassifiedTrips.graphSearchTime,
            dbTime: metricClassifiedTrips.dbTime,
            riderTripDirectDistance:
            processedData.unifiedTrips[0]?.riderTripDirectDistance,
            riderTripDirectDuration:
            processedData.unifiedTrips[0]?.riderTripDirectDuration,
            totalTripsIdentified: processedData.totalTripsIdentified,
            earliestDepartureTime: "",
            latestDepartureTime: "",
            earliestArrivalTime: "",
            latestArrivalTime: "",
            longestDuration: processedData.longestDuration,
            shortestDuration: processedData.shortestDuration,
            matchingTrips: webTrips,
            originNode: metricClassifiedTrips.originNode?.systemParentNodeId ?? "",
            originNodeAddress: `${metricClassifiedTrips.originNode?.description ?? ""}`,
            destinationNode:
                metricClassifiedTrips.destinationNode?.systemParentNodeId ?? "",
            destinationNodeAddress: `${metricClassifiedTrips.destinationNode?.description ?? ""}`,
            originNearestStation: metricClassifiedTrips.originNode ?? null,
            destinationNearestStation: metricClassifiedTrips.destinationNode ?? null,
            originPrimaryNode: metricClassifiedTrips.originNode ?? null,
            destinationPrimaryNode: metricClassifiedTrips.destinationNode ?? null,
            originHubNode: null,
            destinationHubNode: null,
            originStationNode: null,
            destinationStationNode: null,
            riderOriginNode: metricClassifiedTrips.originNode?.id ?? null,
            riderDestinationNode: metricClassifiedTrips.destinationNode?.id ?? null,
            originSearchBasis: SearchType[originSearchBasis],
            destinationSearchBasis: SearchType[destinationSearchBasis],
            osrmTripsList: [],
            agencyLogo: await getAgencyLogos(),
            fileName: timestamp,
            csvFileName: metricClassifiedTrips.filteringCsvFileName ?? null,
            filterStageSummary: metricClassifiedTrips.filterStageSummary ?? null,
            searchDepthExecutionSummary:
                metricClassifiedTrips.searchDepthExecutionSummary ?? null,
        };

        // console.log(
        //     "[TripSearch][Web/Admin] Response payload to frontend:\n" +
        //     util.inspect(responseData, {
        //         depth: null,
        //         maxArrayLength: null,
        //         maxStringLength: null,
        //         compact: false,
        //     })
        // );

        return {
            status: 200,
            data: responseData,
        };
    }

    private mapToWebTrip(unifiedTrip: UnifiedTripData, riderOriginAddress: string, riderDestinationAddress: string, originSearchBasis: SearchType, destinationSearchBasis: SearchType): CalculatedTrip {
        const webTrip: CalculatedTrip = {
            tripStartNodeConfirmedDate: unifiedTrip.tripStartNodeConfirmedDate,
            timeQuality: unifiedTrip.timeQuality,
            tripCumulativeDuration: unifiedTrip.tripCumulativeDuration,
            tripCumulativeDistance: unifiedTrip.tripCumulativeDistance,
            riderTripDirectDistance: unifiedTrip.riderTripDirectDistance,
            riderTripDirectDuration: unifiedTrip.riderTripDirectDuration,
            combination: unifiedTrip.combination,
            offerPostTransitRideOnDemand: unifiedTrip.offerPostTransitRideOnDemand,
            offerPreTransitRideOnDemand: unifiedTrip.offerPreTransitRideOnDemand,
            riderToTripOriginDistance: unifiedTrip.riderToTripOriginDistance,
            riderToTripDestinationDistance: unifiedTrip.riderToTripDestinationDistance,
            riderToTripOriginDuration: unifiedTrip.riderToTripOriginDuration,
            riderToTripDestinationDuration: unifiedTrip.riderToTripDestinationDuration,
            riderOriginAgencyNode: unifiedTrip.riderOriginAgencyNode,
            riderDestinationAgencyNode: unifiedTrip.riderDestinationAgencyNode,
            originDestinationPairSelected: 0,
            originSearchBasis: SearchType[originSearchBasis],
            destinationSearchBasis: SearchType[destinationSearchBasis],
            tripKey: unifiedTrip.tripKey,
            searchDepthCode: "RAPTOR",
            originalDepartureTime: unifiedTrip.originalDepartureTime,
            originalArrivalTime: unifiedTrip.originalArrivalTime,
        };
        const displayOriginWalkDuration = unifiedTrip.riderToTripOriginDuration ?? 0;
        const displayOriginWalkDistance = unifiedTrip.riderToTripOriginDistance ?? 0;
        const displayDestinationWalkDuration = unifiedTrip.riderToTripDestinationDuration ?? 0;
        const displayDestinationWalkDistance = unifiedTrip.riderToTripDestinationDistance ?? 0;

        unifiedTrip.legs.forEach((leg, legIdx) => {
            const legKey = this.legKeyFromIndex(legIdx);
            (webTrip as unknown as Record<string, unknown>)[legKey] = {
                az3TripId: leg.az3TripId,
                tripId: leg.tripId,
                tripName: leg.tripName,
                accountId: leg.accountId,
                agencyAccountId: leg.agencyAccountId ?? "",
                patronAgencyAccountId: leg.patronAccountId ?? NaN,
                routeId: leg.routeId,
                routeLongName: leg.routeLongName,
                routeShortName: leg.routeShortName,
                tripDirection: leg.tripDirection,
                originNodeId: leg.originNode,
                originNodeDescription: leg.originNodeDescription,
                originRank: leg.originRank,
                destinationNodeId: leg.destinationNode,
                destinationNodeDescription: leg.destinationNodeDescription,
                destinationRank: leg.destinationRank,
                originDepartureTime: leg.originDepartureTime,
                destinationArrivalTime: leg.destinationArrivalTime,
                adjustedDepartureArrivalDateTimes: leg.adjustedDepartureArrivalDateTimes,
                tripDuration: leg.tripDuration,
                tripNodes: leg.tripNodes,
                transferWaitTime: leg.transferWaitTime,
                transferWalkDuration: leg.transferWalkDuration,
                transferWalkDistance: leg.transferWalkDistance,
                shapeId: leg.shapeId,
                calculatedFare: leg.calculatedFare,
                addedDelay: leg.addedDelay,
                fixedTrip: leg.fixedTrip,
                confirmedDepartureDate: leg.confirmedDepartureDate,
                originalDate: leg.originalDate,
            };
        });

        const transitLegsForOption: TripDetail[] = unifiedTrip.legs.map((leg) => ({
            az3TripId: leg.az3TripId,
            originNode: leg.originNode,
            destinationNode: leg.destinationNode,
            shapeId: leg.shapeId,
            originRank: leg.originRank,
            destinationRank: leg.destinationRank,
            fixedTrip: leg.fixedTrip,
            ...(!leg.fixedTrip && leg.addedDelay != null ? {addedDelay: leg.addedDelay} : {}),
            confirmedDepartureDate: leg.confirmedDepartureDate,
            originalDate: leg.originalDate,
            tripNodes: leg.tripNodes,
            transferWalkDuration: leg.transferWalkDuration,
            raptorFromStopId: leg.raptorFromStopId,
            raptorToStopId: leg.raptorToStopId,
            raptorShapeId: leg.raptorShapeId,
        }));

        webTrip.tripOption = {
            transitLegs: transitLegsForOption,
            transferWalkDurations: unifiedTrip.legs
                .slice(0, -1)
                .map((leg) => leg.transferWalkDuration ?? 0),
            raptorTransitLegs: unifiedTrip.raptorTransitLegs,
            primary: transitLegsForOption[0],
            secondary: transitLegsForOption[1],
            tertiary: transitLegsForOption[2],
            tripStartNodeConfirmedDate: webTrip.primary?.confirmedDepartureDate ?? "",
            tripStartNodeConfirmedDepartureDateTime: `${(webTrip.primary?.confirmedDepartureDate ?? "").trim()} ${(webTrip.primary?.originDepartureTime ?? "").trim()}`,
            tripEndNodeConfirmedDateTime: unifiedTrip.tripEndNodeConfirmedDate,
            offerPreTransitRideOnDemand: unifiedTrip.offerPreTransitRideOnDemand,
            offerPostTransitRideOnDemand: unifiedTrip.offerPostTransitRideOnDemand,
            // Randomize provider names based on ride-on-demand flags for search response
            startRideServiceName: unifiedTrip.offerPreTransitRideOnDemand ? ["uber", "lyft", "waymo"][Math.floor(Math.random() * 3)] : null,
            endRideServiceName: unifiedTrip.offerPostTransitRideOnDemand ? ["uber", "lyft", "waymo"][Math.floor(Math.random() * 3)] : null,
            // Walk information
            riderToTripOriginDuration: displayOriginWalkDuration,
            riderToTripOriginDistance: displayOriginWalkDistance,
            riderToTripDestinationDuration: displayDestinationWalkDuration,
            riderToTripDestinationDistance: displayDestinationWalkDistance,
            firstTransferWalkDuration: webTrip.primary?.transferWalkDuration ?? 0,
            firstTransferWalkDistance: webTrip.primary?.transferWalkDistance ?? 0,
            secondTransferWalkDuration: webTrip.secondary?.transferWalkDuration ?? 0,
            secondTransferWalkDistance: webTrip.secondary?.transferWalkDistance ?? 0,
            // Rider addresses and search basis
            riderOriginAddress: riderOriginAddress,
            riderDestinationAddress: riderDestinationAddress,
            originalDepartureTime: unifiedTrip.originalDepartureTime,
            originalArrivalTime: unifiedTrip.originalArrivalTime,
        };

        for (let i = 3; i < transitLegsForOption.length; i++) {
            (webTrip.tripOption as Record<string, TripDetail>)[this.legKeyFromIndex(i)] = transitLegsForOption[i];
        }

        (webTrip.tripOption as any).searchDepthCode = webTrip.searchDepthCode;

        return webTrip;
    }

    private async formatForIOS(
        processedData: {
            unifiedTrips: UnifiedTripData[];
            totalTripsIdentified: number;
            shortestDuration: number;
            longestDuration: number;
            outputLog: string;
        },
        _session: SessionDto | null,
        riderOriginAddress: string,
        riderDestinationAddress: string,
        originSearchBasis: SearchType,
        destinationSearchBasis: SearchType,
        originNodeIdFinal: number | null,
        destinationNodeIdFinal: number | null
    ): Promise<any> {
        const {unifiedTrips} = processedData;

        // Sort by primary-leg departure time (default display order)
        unifiedTrips.sort((a, b) => {
            const aTime = a.legs.find(l => l.legType === "primary")?.originDepartureTime ?? "";
            const bTime = b.legs.find(l => l.legType === "primary")?.originDepartureTime ?? "";
            return aTime.localeCompare(bTime);
        });

        let filteredUnifiedTrips = unifiedTrips;

        // Calculate fares
        filteredUnifiedTrips = await this.processFareOnUnifiedTrips(
            filteredUnifiedTrips,
            _session?.user?.account?.patronAccount?.fareCategory ?? null
        );

        // Apply iOS-specific walk display logic while preserving mode flags from matching.
        filteredUnifiedTrips = this.applyiOSWalkLogic(filteredUnifiedTrips, ACCESS_EGRESS_RIDE_ON_DEMAND_MILES);

        // Now create iosTrips from filteredUnifiedTrips with fares
        const filteredTrips: Array<IOSTripOption> = await Promise.all(
            filteredUnifiedTrips.map(async (unifiedTrip) => {
                const iosTrip: IOSTripOption = await this.mapToPartialIOSTrip(unifiedTrip, riderOriginAddress, riderDestinationAddress, originSearchBasis, destinationSearchBasis, originNodeIdFinal, destinationNodeIdFinal); // Now has calculatedFare
                await this.addTransfersToIOSTrip(iosTrip, unifiedTrip);
                iosTrip.price = unifiedTrip.legs.reduce((total: number, leg: UnifiedTripLeg) => {
                    return total + (leg.calculatedFare ?? 0);
                }, 0);
                return iosTrip;
            })
        );

        // Log ride-on-demand search results from iOS with Ride ID and Service Provider
        console.log("========== iOS SEARCH RESULTS ==========");
        filteredTrips.forEach((trip, index) => {
            const rideId = (trip as any).uniqueId || `Trip-${index}`;
            const startProvider = (trip as any).startRideServiceName || (trip as any).startRideName || "N/A";
            const endProvider = (trip as any).endRideServiceName || (trip as any).endRideName || "N/A";
            const originalDepTime = trip.originalDepartureTime ?? "N/A";
            console.log(`Ride [${rideId}] | Start: ${startProvider} | End: ${endProvider} | Original Departure: ${originalDepTime}`);
        });
        console.log("========================================");

        // Assign sort ranks for each criterion (0 = best).
        // departureTimeRank: current order (array is already sorted by departure time).
        filteredTrips.forEach((t, i) => {
            t.departureTimeRank = i;
        });

        // arrivalTimeRank: rank by finalArrivalTime ascending.
        [...filteredTrips]
            .map((t, i) => ({i, val: t.finalArrivalTime ?? ""}))
            .sort((a, b) => a.val.localeCompare(b.val))
            .forEach((entry, rank) => {
                filteredTrips[entry.i].arrivalTimeRank = rank;
            });

        // travelTimeRank: rank by total cumulative trip duration ascending.
        [...filteredTrips]
            .map((t, i) => ({
                i,
                val: Object.values(t.trip)
                    .filter((leg): leg is Record<string, any> => typeof leg === "object" && leg !== null && "tripDuration" in leg)
                    .reduce((sum, leg) => sum + (Number(leg.tripDuration) || 0), 0)
            }))
            .sort((a, b) => a.val - b.val)
            .forEach((entry, rank) => {
                filteredTrips[entry.i].travelTimeRank = rank;
            });

        return {
            status: 200,
            data: {
                tripOptions: filteredTrips,
                agencyLogo: await getAgencyLogos(),
                agencyColor: await this.getAgencyColors(),
            },
        };
    }

    /**
     * Apply iOS walk display logic without overriding pre/post transit mode flags.
     * If a side is already marked as ride-on-demand, keep it as-is.
     * For walk mode only, hide very short walks (<= 3 minutes).
     */
    private applyiOSWalkLogic(
        unifiedTrips: UnifiedTripData[],
        _rideOnDemandThreshold: number
    ): UnifiedTripData[] {
        return unifiedTrips.map((trip) => {
            // Keep drive/walk mode decisions and access metrics from matching strategy.
            const startWalkDuration = trip.riderToTripOriginDuration ?? 0;
            if (!trip.offerPreTransitRideOnDemand && startWalkDuration <= 3) {
                trip.riderToTripOriginDuration = 0;
            }

            const endWalkDuration = trip.riderToTripDestinationDuration ?? 0;
            if (!trip.offerPostTransitRideOnDemand && endWalkDuration <= 3) {
                trip.riderToTripDestinationDuration = 0;
            }

            return trip;
        });
    }

    private async mapToPartialIOSTrip(
        unifiedTrip: UnifiedTripData,
        riderOriginAddress: string,
        riderDestinationAddress: string,
        originSearchBasis: SearchType,
        destinationSearchBasis: SearchType,
        _originNodeIdFinal: number | null,
        _destinationNodeIdFinal: number | null
    ): Promise<IOSTripOption> {
        const displayOriginWalkDuration = unifiedTrip.riderToTripOriginDuration;
        const displayOriginWalkDistance = unifiedTrip.riderToTripOriginDistance;
        const displayDestinationWalkDuration = unifiedTrip.riderToTripDestinationDuration;
        const displayDestinationWalkDistance = unifiedTrip.riderToTripDestinationDistance;

        // Determine display addresses based on search basis and node usage
        const displayOriginAddress = riderOriginAddress;
        const displayDestinationAddress = riderDestinationAddress;

        const iosTrip: IOSTripOption = {
            optionType: unifiedTrip.optionType,
            totalTripDurationRatio: unifiedTrip.timeQuality,
            trip: {},
            uniqueId: v7(),
            tripStartNodeConfirmedDate: unifiedTrip.tripStartNodeConfirmedDate,
            tripEndNodeConfirmedDateTime: unifiedTrip.tripEndNodeConfirmedDate,
            searchDepthCode: "RAPTOR",
            originDestinationPairSelected: 0,
            offerPreTransitRideOnDemand: unifiedTrip.offerPreTransitRideOnDemand,
            offerPostTransitRideOnDemand: unifiedTrip.offerPostTransitRideOnDemand,
            riderOriginAgencyNode: unifiedTrip.riderOriginAgencyNode,
            riderDestinationAgencyNode: unifiedTrip.riderDestinationAgencyNode,
            riderToTripOriginDistance: displayOriginWalkDistance,
            riderToTripDestinationDistance: displayDestinationWalkDistance,
            riderToTripOriginDuration: displayOriginWalkDuration,
            riderToTripDestinationDuration: displayDestinationWalkDuration,
            riderOriginAddress: displayOriginAddress,
            riderDestinationAddress: displayDestinationAddress,
            originSearchBasis: SearchType[originSearchBasis],
            destinationSearchBasis: SearchType[destinationSearchBasis],
            originalDepartureTime: unifiedTrip.originalDepartureTime,
            originalArrivalTime: unifiedTrip.originalArrivalTime,
        };

        iosTrip.trip.firstMileWalk = {
            transferType: CommuteType.Walk,
            walkDuration: displayOriginWalkDuration,
            walkDistance: displayOriginWalkDistance,
            walkDurationRatio: parseFloat(
                ((displayOriginWalkDuration ?? 0) / unifiedTrip.tripCumulativeDuration).toFixed(2)
            ),
            offerRideOnDemand: unifiedTrip.offerPreTransitRideOnDemand,
        };

        iosTrip.trip.lastMileWalk = {
            transferType: CommuteType.Walk,
            walkDuration: displayDestinationWalkDuration,
            walkDistance: displayDestinationWalkDistance,
            walkDurationRatio: parseFloat(
                ((displayDestinationWalkDuration ?? 0) / unifiedTrip.tripCumulativeDuration).toFixed(2)
            ),
            offerRideOnDemand: unifiedTrip.offerPostTransitRideOnDemand,
        };

        const primaryLeg: UnifiedTripLeg | undefined = unifiedTrip.legs.find(
            (leg) => leg.legType === "primary"
        );
        const secondaryLeg: UnifiedTripLeg | undefined = unifiedTrip.legs.find(
            (leg) => leg.legType === "secondary"
        );
        const tertiaryLeg: UnifiedTripLeg | undefined = unifiedTrip.legs.find(
            (leg) => leg.legType === "tertiary"
        );

        if (primaryLeg)
            iosTrip.initialDepartureTime = primaryLeg.originDepartureTime;
        iosTrip.finalArrivalTime = tertiaryLeg
            ? tertiaryLeg.destinationArrivalTime
            : secondaryLeg
                ? secondaryLeg.destinationArrivalTime
                : primaryLeg?.destinationArrivalTime;

        for (const leg of unifiedTrip.legs) {
            (iosTrip.trip as unknown as Record<string, unknown>)[leg.legType] = {
                az3TripId: leg.az3TripId,
                originNodeId: leg.originNode,
                destinationNodeId: leg.destinationNode,
                originRank: leg.originRank!,
                destinationRank: leg.destinationRank!,
                originDepartureTime: leg.originDepartureTime,
                destinationArrivalTime: leg.destinationArrivalTime,
                tripDuration: leg.tripDuration,
                durationRatio: parseFloat(
                    (leg.tripDuration / unifiedTrip.tripCumulativeDuration).toFixed(2)
                ),
                originDescription: leg.originNodeDescription,
                destinationDescription: leg.destinationNodeDescription,
                accountId: leg.accountId,
                agencyAccountId: leg.agencyAccountId,
                patronAccountId: leg.patronAccountId,
                fixedTrip: leg.fixedTrip,
                shapeId: leg.shapeId,
                routeLongName: leg.routeLongName,
                routeShortName: leg.routeShortName,
                direction: leg.tripDirection ?? "",
                calculatedFare: leg.calculatedFare,
                addedDelay: leg.addedDelay ?? 0,
                originalDate: leg.originalDate,
                confirmedDepartureDate: leg.confirmedDepartureDate,
            };
        }

        // Add ride-on-demand service provider names
        const providers = ["uber", "lyft", "waymo"];
        iosTrip.startRideServiceName = unifiedTrip.offerPreTransitRideOnDemand
            ? providers[Math.floor(Math.random() * providers.length)]
            : null;
        iosTrip.endRideServiceName = unifiedTrip.offerPostTransitRideOnDemand
            ? providers[Math.floor(Math.random() * providers.length)]
            : null;

        return iosTrip;
    }

    private async addTransfersToIOSTrip(
        iosTrip: IOSTripOption,
        unifiedTrip: UnifiedTripData
    ): Promise<void> {
        const primaryLeg: UnifiedTripLeg | undefined = unifiedTrip.legs.find(
            (leg) => leg.legType === "primary"
        );
        const secondaryLeg: UnifiedTripLeg | undefined = unifiedTrip.legs.find(
            (leg) => leg.legType === "secondary"
        );
        const tertiaryLeg: UnifiedTripLeg | undefined = unifiedTrip.legs.find(
            (leg) => leg.legType === "tertiary"
        );

        const firstTransferWaitTime: number = primaryLeg?.transferWaitTime ?? 0;
        const secondTransferWaitTime: number = secondaryLeg?.transferWaitTime ?? 0;

        if (secondaryLeg && primaryLeg) {
            let walkDuration: number = parseFloat((primaryLeg.transferWalkDuration ?? 0).toFixed(2));
            const walkDistance: number = parseFloat((primaryLeg.transferWalkDistance ?? 0).toFixed(2));

            // Apply iOS rule: If walk ≤ 3 minutes (between legs), hide it
            if (walkDuration <= 3) {
                walkDuration = 0;
            }

            iosTrip.trip.firstTransfer = {
                transferDuration:
                    firstTransferWaitTime -
                    (walkDuration <= firstTransferWaitTime ? walkDuration : 0),
                transferDurationRatio: parseFloat(
                    (
                        (firstTransferWaitTime -
                            (walkDuration <= firstTransferWaitTime ? walkDuration : 0)) /
                        unifiedTrip.tripCumulativeDuration
                    ).toFixed(2)
                ),
                transferType: CommuteType.SecondLegTransfer,
                walkDuration: walkDuration <= firstTransferWaitTime ? walkDuration : 0,
                walkDistance,
                walkDurationRatio: parseFloat(
                    (
                        (walkDuration <= firstTransferWaitTime ? walkDuration : 0) /
                        unifiedTrip.tripCumulativeDuration
                    ).toFixed(2)
                ),
            };
        }

        if (tertiaryLeg && secondaryLeg) {
            let walkDuration: number = parseFloat((secondaryLeg.transferWalkDuration ?? 0).toFixed(2));
            const walkDistance: number = parseFloat((secondaryLeg.transferWalkDistance ?? 0).toFixed(2));

            // Apply iOS rule: If walk ≤ 3 minutes (between legs), hide it
            if (walkDuration <= 3) {
                walkDuration = 0;
            }

            iosTrip.trip.secondTransfer = {
                transferDuration:
                    secondTransferWaitTime -
                    (walkDuration <= secondTransferWaitTime ? walkDuration : 0),
                transferDurationRatio: parseFloat(
                    (
                        (secondTransferWaitTime -
                            (walkDuration <= secondTransferWaitTime ? walkDuration : 0)) /
                        unifiedTrip.tripCumulativeDuration
                    ).toFixed(2)
                ),
                transferType: CommuteType.ThirdLegTransfer,
                walkDuration: walkDuration <= secondTransferWaitTime ? walkDuration : 0,
                walkDistance,
                walkDurationRatio: parseFloat(
                    (
                        (walkDuration <= secondTransferWaitTime ? walkDuration : 0) /
                        unifiedTrip.tripCumulativeDuration
                    ).toFixed(2)
                ),
            };
        }
    }

    private async processFareOnUnifiedTrips(
        unifiedTrips: Array<UnifiedTripData>,
        riderFareCategory: string | null
    ): Promise<Array<UnifiedTripData>> {
        // Patron mapping (agency + patronFareCategory → riderCategoryId)
        const patronFareCategoryMapping = (
            await this.patronFareMappingRepository.findPatronMappings({})
        ).reduce(
            (
                acc: Record<string, string>,
                {
                    agencyAccountId,
                    riderCategoryId,
                    patronFareCategory,
                }: PatronMappingAgencyRiderCategoryDto
            ) => {
                acc[`${agencyAccountId}-${patronFareCategory}`] = riderCategoryId;
                return acc;
            },
            {}
        );
        await Promise.all(
            unifiedTrips.map(async (unifiedTrip: UnifiedTripData) => {
                // Sort legs by type
                unifiedTrip.legs = unifiedTrip.legs.sort(
                    (a, b) => this.legSortIndex(a.legType) - this.legSortIndex(b.legType)
                );

                for (let i = 0; i < unifiedTrip.legs.length; ++i) {
                    const leg = unifiedTrip.legs[i];

                    // ✅ Special handling: same agency as previous leg
                    if (
                        i > 0 &&
                        leg.agencyAccountId ===
                        unifiedTrip.legs[i - 1].agencyAccountId
                    ) {
                        const prevLeg = unifiedTrip.legs[i - 1];
                        const originZone = prevLeg.originZone;
                        const destinationZone = leg.destinationZone;

                        // STEP 1: Try zone-to-zone
                        if (originZone && destinationZone) {
                            if (originZone !== destinationZone) {
                                const zoneFareRules =
                                    await this.fareRuleRepository.findAllFareRules({
                                        where: {
                                            "$fareAttribute.agency_account_id$": leg.agencyAccountId,
                                            originZoneId: originZone,
                                            destinationZoneId: destinationZone,
                                        },
                                        include: [
                                            {
                                                association: "fareAttribute",
                                                include: ["fareCategories"],
                                            },
                                        ],
                                    });

                                unifiedTrip.legs[i].calculatedFare = 0;
                                if (zoneFareRules.length > 0) {
                                    unifiedTrip.legs[i - 1].calculatedFare = this.pickFare(
                                        zoneFareRules,
                                        riderFareCategory,
                                        patronFareCategoryMapping,
                                        {
                                            routeId: leg.az3RouteId,
                                            originZoneId: originZone,
                                            destinationZoneId: destinationZone,
                                        }
                                    );
                                    // return;
                                }
                            }
                            // Step 2: Try same zone (contains)
                            else {
                                const containsFareRules =
                                    await this.fareRuleRepository.findAllFareRules({
                                        where: {
                                            "$fareAttribute.agency_account_id$": leg.agencyAccountId,
                                            containsId: destinationZone,
                                        },
                                        include: [
                                            {
                                                association: "fareAttribute",
                                                include: ["fareCategories"],
                                            },
                                        ],
                                    });

                                unifiedTrip.legs[i].calculatedFare = 0;
                                if (containsFareRules.length > 0) {
                                    unifiedTrip.legs[i - 1].calculatedFare = this.pickFare(
                                        containsFareRules,
                                        riderFareCategory,
                                        patronFareCategoryMapping,
                                        {
                                            routeId: leg.az3RouteId,
                                            containsId: destinationZone,
                                        }
                                    );
                                    // return;
                                }
                            }
                        }
                        // STEP 3: Try same route
                        else if (prevLeg.az3RouteId === leg.az3RouteId) {
                            const routeFareRules =
                                await this.fareRuleRepository.findAllFareRules({
                                    where: {
                                        "$fareAttribute.agency_account_id$": leg.agencyAccountId,
                                        routeId: leg.az3RouteId,
                                    },
                                    include: [
                                        {
                                            association: "fareAttribute",
                                            include: ["fareCategories"],
                                        },
                                    ],
                                });

                            unifiedTrip.legs[i].calculatedFare = 0;

                            if (routeFareRules.length > 0) {
                                unifiedTrip.legs[i - 1].calculatedFare = this.pickFare(
                                    routeFareRules,
                                    riderFareCategory,
                                    patronFareCategoryMapping,
                                    {
                                        routeId: leg.az3RouteId,
                                    }
                                );
                            }
                        } else {
                            // If same agency but different route, set fare to 0 for current leg
                            leg.calculatedFare = 0;
                        }

                    } else {
                        // STEP 4: Fallback → calculate separately (drop to normal logic below)
                        // 🔹 Normal per-leg calculation
                        const originZone = leg.originZone;
                        const destinationZone = leg.destinationZone;
                        const isSameZone =
                            originZone != null &&
                            destinationZone != null &&
                            originZone === destinationZone;
                        const areZonesDefined = originZone != null && destinationZone != null;

                        const fareRules: Array<FareRuleDto> =
                            await this.fareRuleRepository.findAllFareRules({
                                where: {
                                    "$fareAttribute.agency_account_id$": leg.agencyAccountId,
                                    [Op.or]: [
                                        {
                                            [Op.and]: {
                                                ...(areZonesDefined && {
                                                    originZoneId: originZone,
                                                    destinationZoneId: destinationZone,
                                                }),
                                            },
                                        },
                                        {routeId: leg.az3RouteId},
                                        {
                                            ...(isSameZone && {
                                                containsId: destinationZone,
                                            }),
                                        },
                                    ],
                                },
                                include: [
                                    {
                                        association: "fareAttribute",
                                        include: [{association: "fareCategories"}],
                                    },
                                ],
                            });

                        leg.calculatedFare = 0;
                        if (fareRules.length > 0) {
                            leg.calculatedFare = this.pickFare(
                                fareRules,
                                riderFareCategory,
                                patronFareCategoryMapping,
                                {
                                    routeId: leg.az3RouteId,
                                    originZoneId: originZone,
                                    destinationZoneId: destinationZone,
                                    containsId: isSameZone ? destinationZone : null,
                                }
                            );
                        }
                    }
                }
            })
        );

        return unifiedTrips;
    }

    // 🔹 Helper function for fare picking
    private pickFare(
        fareRules: Array<FareRuleDto>,
        riderFareCategory: string | null,
        patronFareCategoryMapping: Record<string, string>,
        context: {
            routeId?: string | number | null;
            originZoneId?: string | null;
            destinationZoneId?: string | null;
            containsId?: string | null;
        }
    ): number {
        const matchesContext = (rule: FareRuleDto): boolean => {
            if (
                rule.routeId != null &&
                (context.routeId == null || rule.routeId !== context.routeId)
            ) {
                return false;
            }

            if (
                rule.originZoneId != null &&
                (context.originZoneId == null ||
                    rule.originZoneId !== context.originZoneId)
            ) {
                return false;
            }

            if (
                rule.destinationZoneId != null &&
                (context.destinationZoneId == null ||
                    rule.destinationZoneId !== context.destinationZoneId)
            ) {
                return false;
            }

            if (
                rule.containsId != null &&
                (context.containsId == null || rule.containsId !== context.containsId)
            ) {
                return false;
            }

            return true;
        };

        const scoring = (rule: FareRuleDto): number => {
            const hasOrigin = rule.originZoneId != null;
            const hasDestination = rule.destinationZoneId != null;
            const hasRoute = rule.routeId != null;
            const hasContains = rule.containsId != null;

            // Priority (highest first):
            // - Different-zone: route+OD > route-only > OD-only > default
            // - Same-zone: route+contains > route-only > default
            // (OD-only and contains-only rules still participate when present, but remain below route-based rules.)
            if (hasRoute && hasOrigin && hasDestination) return 5;
            if (hasRoute && hasContains) return 4;
            if (hasRoute) return 3;
            if (hasOrigin && hasDestination) return 2;
            if (hasContains) return 1;
            return 0;
        };

        const candidateRules = fareRules
            .filter(matchesContext)
            .sort((a, b) => scoring(b) - scoring(a));

        if (candidateRules.length === 0) {
            return 0;
        }

        const fareAttribute = candidateRules[0].fareAttribute;

        if (riderFareCategory) {
            const translated =
                patronFareCategoryMapping[
                    `${fareAttribute?.agencyAccountId}-${riderFareCategory}`
                    ];
            const matched = fareAttribute?.fareCategories?.find(
                (item) => item.riderCategoryId === translated
            );
            return matched ? matched.price ?? 0 : fareAttribute?.price ?? 0;
        }

        return fareAttribute?.price ?? 0;
    }

    private async getAgencyColors(): Promise<Record<string, string | null>> {
        const accounts = await new AccountRepository().findAccounts({
            attributes: ["accountId", "agencyAccountId"],
            where: {
                agencyAccountId: {[Op.not]: null}
            }
        });

        // Fetching Agency Colors
        const agencyColors = (await getAgencyMeta(false, true, true, false, false)) as Record<
            string,
            any
        >;

        return accounts.reduce((acc, account) => {
            const agencyId = account.agencyAccountId;
            acc[account.accountId] =
                agencyId && agencyColors[agencyId] && agencyColors[agencyId]["color"] ? agencyColors[agencyId]["color"] : null;
            return acc;
        }, {} as Record<string, string | null>);
    }

    private async getSessionData(
        sessionToken: string | undefined
    ): Promise<SessionDto | null> {
        if (!sessionToken) return null;
        return this.sessionRepository.findSession({
            where: {sessionToken},
            include: [
                {
                    association: "user",
                    required: true,
                    attributes: [],
                    include: [
                        {
                            association: "account",
                            attributes: ["accountId", "patronAccountId", "timeZone"],
                            include: [
                                {
                                    association: "patronAccount",
                                    attributes: ["fareCategory"],
                                },
                            ],
                        },
                    ],
                },
            ],
        });
    }
}

enum OptionType {
    "Direct/Carpool",
    "1-Stop/Transit",
    "2-Stop/Transit",
}

enum CommuteType {
    "SecondLegTransfer",
    "ThirdLegTransfer",
    "Walk",
}

interface IOSTripTransferDetail {
    transferType: CommuteType;
    transferDuration?: number;
    transferDurationRatio?: number;
    walkDuration?: number;
    walkDistance?: number;
    walkDurationRatio?: number;
    offerRideOnDemand?: boolean;
}

interface IOSTripLegDetail {
    az3TripId: number;
    originNodeId: number;
    destinationNodeId: number;
    originRank: number;
    destinationRank: number;
    tripDuration: number;
    durationRatio: number;
    originDepartureTime: string | null;
    destinationArrivalTime: string | null;
    originDescription?: string;
    destinationDescription?: string;
    accountId: number;
    agencyAccountId?: string | null;
    patronAccountId?: number | null;
    fixedTrip: boolean;
    shapeId?: number;
    routeLongName: string;
    routeShortName: string;
    direction: string;
    calculatedFare: number | null | undefined;
    addedDelay: number;
    confirmedDepartureDate: string;
    originalDate: string;
}

interface IOSTrip {
    primary?: IOSTripLegDetail;
    secondary?: IOSTripLegDetail;
    tertiary?: IOSTripLegDetail;
    firstTransfer?: IOSTripTransferDetail;
    secondTransfer?: IOSTripTransferDetail;
    firstMileWalk?: IOSTripTransferDetail;
    lastMileWalk?: IOSTripTransferDetail;
}

interface IOSTripOption {
    optionType: OptionType;
    initialDepartureTime?: string | null;
    finalArrivalTime?: string | null;
    price?: number;
    totalTripDurationRatio: number;
    uniqueId: string;
    trip: IOSTrip;
    tripStartNodeConfirmedDate: String;
    tripEndNodeConfirmedDateTime: String;
    searchDepthCode?: string;
    originDestinationPairSelected: number;

    offerPostTransitRideOnDemand: boolean;
    offerPreTransitRideOnDemand: boolean;

    // Ride-on-demand provider names (from search formatting)
    startRideServiceName?: string | null;
    endRideServiceName?: string | null;
    // Legacy persisted names
    startRideName?: string | null;
    endRideName?: string | null;
    originalDepartureTime?: string;
    originalArrivalTime?: string;

    riderOriginAgencyNode: number;
    riderDestinationAgencyNode: number;

    riderToTripOriginDistance: number;
    riderToTripDestinationDistance: number;
    riderToTripOriginDuration: number;
    riderToTripDestinationDuration: number;

    // Rider addresses and search basis
    riderOriginAddress?: string | null;
    riderDestinationAddress?: string | null;
    originSearchBasis?: string;
    destinationSearchBasis?: string;
    // Rank of this option when all options are sorted by each criterion (0 = best).
    // The array is delivered sorted by departureTimeRank by default.
    departureTimeRank?: number;
    arrivalTimeRank?: number;
    travelTimeRank?: number;
}

interface UnifiedTripData {
    timeQuality: number;
    tripCumulativeDuration: number;
    tripCumulativeDistance: number;
    riderTripDirectDistance: number;
    riderTripDirectDuration: number;
    combination: number;
    legs: UnifiedTripLeg[];
    optionType: OptionType;
    tripStartNodeConfirmedDate: string;
    tripEndNodeConfirmedDate: string;
    userOriginToSelectedOriginDistance: number;
    userDestinationToSelectedDestinationDistance: number;
    offerPreTransitRideOnDemand: boolean;
    offerPostTransitRideOnDemand: boolean;

    riderToTripOriginDuration: number;
    riderToTripDestinationDuration: number;
    riderToTripOriginDistance: number;
    riderToTripDestinationDistance: number;

    riderOriginAgencyNode: number;
    riderDestinationAgencyNode: number;
    originDestinationPairSelected: number;
    searchDepthCode?: string;

    // Generated during advanced filtering (matches the CSV column "TripKey")
    tripKey?: string;
    originalDepartureTime?: string;
    originalArrivalTime?: string;
    raptorTransitLegs?: Array<{
        from_stop_id: string;
        to_stop_id: string;
        shape_id?: string;
        type?: string;
    }>;
}

interface UnifiedTripLeg {
    legType: string;
    tripId: string;
    az3TripId: number;
    routeId: string;
    az3RouteId: number;
    tripName: string;
    accountId: number;
    agencyAccountId?: string | null;
    patronAccountId?: number | null;
    routeLongName: string;
    routeShortName: string;
    tripDirection: string;
    originNode: number;
    originNodeDescription: string;
    destinationNode: number;
    destinationNodeDescription: string;
    originDepartureTime: string | null;
    destinationArrivalTime: string | null;
    adjustedDepartureArrivalDateTimes?: string[];
    tripDuration: number;
    // tripDistance: number;
    // driverTripDirectDistance?: number;
    // driverTripDirectDuration?: number;
    // driverTripDistance?: number;
    // driverTripDuration?: number;
    tripNodes: Array<TripNodeAssociatedTripDto>;
    transferWaitTime: number;
    transferWalkDuration?: number;
    transferWalkDistance?: number;
    shapeId?: number;
    fixedTrip: boolean;
    originRank?: number;
    destinationRank?: number;
    originZone: string | null;
    destinationZone: string | null;
    calculatedFare?: number | null;
    addedDelay?: number; // Delay in seconds for flexible routes
    confirmedDepartureDate: string;
    originalDate: string;
    raptorFromStopId?: string;
    raptorToStopId?: string;
    raptorShapeId?: string;
}

interface UnifiedTrips {
    unifiedTrips: UnifiedTripData[];
    totalTripsIdentified: number;
    shortestDuration: number;
    longestDuration: number;
    outputLog: string;
    outputCsv: string;
}