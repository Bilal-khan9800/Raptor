import dotenv from "dotenv";
import {AgencyAccountRepository} from "../../database_configuration/repository/agencyAccount.repository";
import {ShapeRepository} from "../../database_configuration/repository/shape.repository";
import {CalendarServiceRepository} from "../../database_configuration/repository/calendarService.repository";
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
    Trip,
    TripNode,
    Zone
} from "./class.utility";
import {Op} from 'sequelize';
import {TripNodeRepository} from "../../database_configuration/repository/tripNode.repository";
import {
    AgencyAccountDto,
    AgencyNodeDto,
    CalendarServiceDto,
    FareAttributeDto,
    FareRiderCategoryDto,
    OperationType,
    RouteDto,
    TripDto,
    TripNodeDto,
    ZoneDto
} from "../interface.utility";
import {ZonesRepository} from "../../database_configuration/repository/zones.repository";

dotenv.config({quiet: true});

// Initialize the batches
const CONFIG = {
    BATCH_SIZE: 3,
    SHAPE_BATCH_SIZE: 100,
    CALENDAR_BATCH_SIZE: 50,
    TRIPS_BATCH_SIZE: 1000,
    BATCH_DELAY_MS: 1000
};

// Interface for Repositories
interface Repositories {
    agencyRepo: AgencyAccountRepository;
    shapeRepo: ShapeRepository;
    calendarServiceRepo: CalendarServiceRepository;
    tripNodeRepo: TripNodeRepository;
    zoneRepo: ZonesRepository;
}

// Initialize the repositories
function initializeRepositories() {
    return {
        agencyRepo: new AgencyAccountRepository(),
        shapeRepo: new ShapeRepository(),
        calendarServiceRepo: new CalendarServiceRepository(),
        tripNodeRepo: new TripNodeRepository(),
        zoneRepo: new ZonesRepository()
    };
}

export async function read511DataFromDB(agencyName: string): Promise<Agency | null> {
    try {
        const repositories = initializeRepositories();
        const agencyAccountIds = await repositories.agencyRepo.findAgencyAccounts({
            where: {
                agencyAccountId: agencyName
            },
            include: [
                {
                    association: "account"
                }
            ]
        });

        let processedAgency: Agency | null = null;

        // Process agencies in batches
        for (let i = 0; i < agencyAccountIds.length; i += CONFIG.BATCH_SIZE) {
            processedAgency = await processBatchOfAgencies(
                agencyAccountIds.slice(i, i + CONFIG.BATCH_SIZE),
                repositories,
            );
            await delay(CONFIG.BATCH_DELAY_MS);
            global.gc?.();
        }
        return processedAgency;
    } catch (error) {
        throw error;
    }
}

async function processBatchOfAgencies(
    batchAgencies: AgencyAccountDto[],
    repositories: Repositories,
): Promise<Agency | null> {
    let lastProcessedAgency: Agency | null = null;

    for (const agencyAccount of batchAgencies) {
        try {
            lastProcessedAgency = await processAgency(agencyAccount.agencyAccountId, repositories, agencyAccount.account!.accountId);
            // await saveAgencyToFile(lastProcessedAgency);

        } catch (error) {
        }
    }
    return lastProcessedAgency
}


// process each agency
async function processAgency(agencyAccountId: string, repositories: Repositories, accountId: number
): Promise<Agency> {
    const baseAgencyData = await fetchBaseAgencyData(agencyAccountId, repositories.agencyRepo);
    if (!baseAgencyData) {
        throw new Error(`No data found for agency ID: ${agencyAccountId}`);
    }

    const agency = createBaseAgency(baseAgencyData);
    const agencyNodeMap = new Map<number, AgencyNode>();

    await processZones(agency, accountId, repositories.zoneRepo
    );
    // Process different aspects of the agency
    await processAgencyNodes(agency, agencyAccountId, repositories.agencyRepo, agencyNodeMap
    );
    await processShapes(agency, agencyAccountId, repositories.shapeRepo
    );
    await processCalendarServices(agency,
        repositories
    );
    await processRoutesAndTrips(agency, agencyAccountId, repositories, agencyNodeMap);
    await processFareAttributes(agency, agencyAccountId, repositories.agencyRepo);

    return agency;
}

// retrieve base agency data (association)
async function fetchBaseAgencyData(agencyAccountId: string, agencyRepo: AgencyAccountRepository) {
    return await agencyRepo.findAgencyAccount({
        where: {agencyAccountId},
        include: [
            {
                association: "account",
                include: [
                    {
                        association: "users",
                        attributes: {exclude: ["password"]}
                    }
                ]
            }
        ],
    });
}

// create base agency data
function createBaseAgency(baseAgencyData: AgencyAccountDto): Agency {

    const agency = new Agency(
        baseAgencyData.agencyAccountId,
        baseAgencyData.agencyName ?? '',
        baseAgencyData.account?.timeZone || "",
        baseAgencyData.phoneNumber || "",
        baseAgencyData.account?.users?.[0]?.email || "",
        baseAgencyData.account?.users?.[0]?.roleId || 0,
        "",
        baseAgencyData.lastUpdatedDate
    );

    agency.accountId = baseAgencyData.account?.accountId || NaN;
    // agency.profilePicture = baseAgencyData.account?.users?.[0]?.profilePicture || null;
    agency.agencyLogo = baseAgencyData.agencyLogo || null;

    return agency;
}


// retrieve agency nodes data (association)
async function fetchAgencyNodesData(agencyAccountId: string, agencyRepo: AgencyAccountRepository) {
    return await agencyRepo.findAgencyAccount({
        where: {agencyAccountId},
        include: [
            {
                association: "agencyNodes",
                include: [
                    {
                        association: "parentSystemNode"
                    }
                ]
            }
        ]
    });
}

// retrieve agency nodes data (association)
async function fetchAgencyZonesData(accountId: number, zoneRepo: ZonesRepository) {
    return await zoneRepo.findAllZones({
        where: {accountId},
    });
}

// processes agency nodes
async function processAgencyNodes(
    agency: Agency,
    agencyAccountId: string,
    agencyRepo: AgencyAccountRepository,
    agencyNodeMap: Map<number, AgencyNode>,
): Promise<void> {
    const agencyNodes: AgencyAccountDto | null = await fetchAgencyNodesData(agencyAccountId, agencyRepo);
    if (!agencyNodes?.agencyNodes) return;

    agencyNodes.agencyNodes.forEach((node: AgencyNodeDto) => {
        const agencyNode = createAgencyNode(node,
            // agencyNodes.gtfsFileLastUpdates!,
            agencyNodeMap);

        // Add agency node to the agency
        agency.addAgencyNode(agencyNode);
    });

    await Promise.all(agency.agencyNodes.map(async (agencyNode: AgencyNode) => {
        if (agencyNode.agencyParentNodeId) {
            agencyNode.agencyParentNode = agencyNodeMap.get(agencyNode.agencyParentNodeId as number) ?? null;
        }
    }));

}

// processes agency nodes
async function processZones(
    agency: Agency,
    agencyAccountId: number,
    zoneRepo: ZonesRepository,
): Promise<void> {
    const agencyZones: ZoneDto[] = await fetchAgencyZonesData(agencyAccountId, zoneRepo);

    agencyZones.forEach((zone: ZoneDto) => {

        agency.addZone(new Zone(zone.zoneId, zone.zoneName ?? null, OperationType.Ignore));
    });
}

// Create agency node
function createAgencyNode(node: AgencyNodeDto,
                          agencyNodeMap: Map<number, AgencyNode>): AgencyNode {

    const agencyNode = new AgencyNode(
        node.agencyNodeId,
        node.agencyNodeName ?? "",
        node.description as string ?? null,
        node.latitude ?? NaN,
        node.longitude ?? NaN,
        node.agencyNodeType ?? "",
        node.agencyParentNodeId ?? null,
        node.systemParentNodeId ?? null,
        node.zoneId ?? null,
        node.id
    );

    agencyNodeMap.set(node.id, agencyNode);

    return agencyNode
}

// process shapes
async function processShapes(
    agency: Agency,
    _agencyAccountId: string,
    shapeRepo: ShapeRepository
): Promise<void> {
    let shapeOffset = 0;

    while (true) {
        const shapes = await fetchShapeBatch(
            // agencyAccountId,
            agency.accountId,
            shapeOffset, shapeRepo);
        if (!shapes.length) break;

        processShapeBatch(agency, shapes
        );
        shapeOffset += CONFIG.SHAPE_BATCH_SIZE;
        shapes.length = 0;
    }
}

// retrieve shapes data (association)
async function fetchShapeBatch(
    // agencyAccountId: string,
    accountId: number,
    offset: number,
    shapeRepo: ShapeRepository
) {
    return await shapeRepo.findShapes({
        where: {accountId},
        include: [{association: "shapePoints"}],
        limit: CONFIG.SHAPE_BATCH_SIZE,
        offset
    });
}

// create shape and shape point
function processShapeBatch(agency: Agency, shapes: any[]) {
    shapes.forEach(shapeData => {

        const shape = new Shape(shapeData.shapeId,
            shapeData.id);

        if (shapeData.shapePoints?.length) {
            shapeData.shapePoints.forEach((point: ShapePoint) => {
                shape.addShapePoint(new ShapePoint(
                    point.latitude,
                    point.longitude,
                    point.sequence,
                    point.distanceTravelled ?? null,
                    point.shapePointId,
                    OperationType.Ignore,
                    shapeData.shapeId,
                    shape
                ));
            });
        }
        agency.addShapes(shape);
    });
}

// process calendar service
async function processCalendarServices(
    agency: Agency,
    repositories: Repositories
): Promise<void> {
    await processCalendarServiceBatch(
        agency,
        repositories.calendarServiceRepo
    );
}

// process calendar service batch 
async function processCalendarServiceBatch(
    agency: Agency,
    calendarServiceRepo: CalendarServiceRepository
) {
    const calendarServices = await calendarServiceRepo.findAllCalendarServices({
        where: {
            accountId: agency.accountId
        },
    });

    for (const cs of calendarServices) {
        const calendarService = createCalendarService(cs);
        await processCalendarDates(calendarService);
        agency.addCalendarService(calendarService);
    }

    calendarServices.length = 0;
}

// create calendar service
function createCalendarService(cs: CalendarServiceDto): CalendarService {
    return new CalendarService(
        cs.calendarServiceId,
        cs.serviceDescription || null,
        OperationType.Ignore,
        cs.serviceId
    );
}

// process and create calendar dates
async function processCalendarDates(calendarService: CalendarService) {
    const dates = await new CalendarServiceRepository().findAllCalendarServices({
        where: {serviceId: calendarService.serviceId},
        include: [{
            association: "calendarServiceDates"
        }]
    });

    dates.forEach(calendarServiceData => {
        calendarServiceData.calendarServiceDates?.forEach(date => {
            calendarService.addCalendarServiceDate(
                new CalendarServiceDate(
                    date.serviceDate, date.calendarServiceDateId,
                    calendarServiceData.calendarServiceId,
                    calendarService
                )
            );
        });
    });

    dates.length = 0;
}


// process fare attributes
async function processFareAttributes(
    agency: Agency,
    agencyAccountId: string,
    agencyRepo: AgencyAccountRepository,
): Promise<void> {
    const fareAttributes: AgencyAccountDto | null = await fetchFareAttributesData(agencyAccountId, agencyRepo);
    if (!fareAttributes?.fareAttributes) return;

    processFareAttributeData(agency, fareAttributes);
}

// retrieve fare attributes data (association)
async function fetchFareAttributesData(agencyAccountId: string, agencyRepo: AgencyAccountRepository): Promise<AgencyAccountDto | null> {
    return await agencyRepo.findAgencyAccount({
        where: {agencyAccountId},
        include: [{
            association: "fareAttributes",
            include: [
                {association: "fareCategories"},
                {association: "fareRules"}
            ]
        }]
    });
}

// process fare attributes data
function processFareAttributeData(agency: Agency, fareAttributes: AgencyAccountDto
                                  // , baseAgencyData: AgencyAccountDto
) {

    fareAttributes?.fareAttributes?.forEach((fareAttribute: FareAttributeDto) => {
        const fare = createFareAttribute(fareAttribute);
        processFareRules(fareAttribute, agency);
        processFareCategories(fareAttribute, fare);
        agency.addFareAttribute(fare);
    });
}


// process and create fare rules
function processFareRules(fareAttribute: FareAttributeDto, agency: Agency) {
    fareAttribute.fareRules?.forEach((rule: any) => {
        const fareRule = new FareRule(
            rule.fareId,
            rule.routeId || null,
            rule.originZoneId || null,
            rule.destinationZoneId || null,
            rule.containsId || null,
            rule.fareRuleId
        );

        // If routeId exists, find the corresponding route from agency
        if (fareRule.routeId) {

            const matchingRoute = agency.routes.find(route => {
                return route.id === fareRule.routeId;
            });

            if (matchingRoute) {
                fareRule.addRoute(matchingRoute);
            }
        }

        agency.addFareRule(fareRule);


    });
}

// process and create fare categories
function processFareCategories(
    fareAttribute: FareAttributeDto,
    fare: FareAttribute) {
    fareAttribute.fareCategories?.forEach((category: FareRiderCategoryDto) => {
        fare.addFareRiderCategory(new FareRiderCategory(
            category.riderCategoryId!,
            category.riderCategoryDescription ?? "",
            category.price ?? NaN,
            fareAttribute.fareId,
            category.fareCategoryId
        ));

    });
}

// create fare attribute data
function createFareAttribute(fareAttribute: FareAttributeDto): FareAttribute {
    return new FareAttribute(
        fareAttribute.fareId,
        fareAttribute.price,
        fareAttribute.currencyType,
        fareAttribute.paymentMethod,
        fareAttribute.transfersAllowed,
        fareAttribute.transferDuration ?? null
    );
}

// retrieve routes data (association)
async function fetchRoutesData(agencyAccountId: string, agencyRepo: AgencyAccountRepository): Promise<AgencyAccountDto | null> {
    return await agencyRepo.findAgencyAccount({
        where: {agencyAccountId},
        include: [
            {
                association: "account",
                include: [{
                    association: "accountRoutes",
                    include: [
                        {
                            association: "trips",
                            include: [
                                {association: "calendarService"}
                            ]
                        }
                    ]
                }]
            }
        ]
    });
}


// process routes and trips
async function processRoutesAndTrips(
    agency: Agency,
    agencyAccountId: string,
    repositories: Repositories,
    agencyNodeMap: Map<number, AgencyNode>  // Add agencyNodeMap parameter
): Promise<void> {
    const accountRoutes: AgencyAccountDto | null = await fetchRoutesData(agencyAccountId, repositories.agencyRepo);
    if (!accountRoutes?.account?.accountRoutes) return;

    for (const accountRoute of accountRoutes.account.accountRoutes) {
        const route = createRoute(accountRoute);
        await processRouteTrips(route, accountRoute, repositories,
            agencyNodeMap, agency);
        agency.addRoute(route);
    }

    // Clean up
    if (accountRoutes?.account?.accountRoutes) {
        accountRoutes.account.accountRoutes = [];
    }
}

// create route
function createRoute(accountRoute: RouteDto): Route {
    return new Route(
        accountRoute.routeId?.toString() || "",
        accountRoute.routeShortName ?? "",
        accountRoute.routeLongName ?? "",
        accountRoute.routeType || "",
        accountRoute.routeColor || "",
        accountRoute.routeDescription || "",
        accountRoute.category || null,
        accountRoute.subCategory || null,
        accountRoute.runningWay || null,
        accountRoute.dbmTag || "",
        accountRoute.id
    );
}

// process all trips against a single route 
async function processRouteTrips(
    route: Route,
    accountRoute: RouteDto,
    repositories: Repositories,
    agencyNodeMap: Map<number, AgencyNode>,  // Add agencyNodeMap parameter
    agency: Agency) {
    const tripIds = (accountRoute.trips || []).map((trip: any) => trip.id).filter(Boolean);

    for (let i = 0; i < tripIds.length; i += CONFIG.TRIPS_BATCH_SIZE) {
        const batchTripIds = tripIds.slice(i, i + CONFIG.TRIPS_BATCH_SIZE);
        await processTripBatch(
            route,
            batchTripIds,
            accountRoute,
            repositories,
            agencyNodeMap,
            agency
        );
    }
}


// process those trips and retrieve trip nodes
async function processTripBatch(
    route: Route,
    batchTripIds: number[],
    accountRoute: RouteDto,
    repositories: Repositories,
    agencyNodeMap: Map<number, AgencyNode>,
    agency: Agency
) {
    const tripNodes = await repositories.tripNodeRepo.findTripNodes({
        where: {
            tripId: {[Op.in]: batchTripIds}
        }
    });

    const tripNodesMap = createTripNodesMap(tripNodes);
    const batchTrips = accountRoute?.trips?.filter((t: any) => batchTripIds.includes(t.id));

    if (batchTrips) {
        for (const tripData of batchTrips) {
            const trip = createTrip(tripData,
                agency);
            processTripNodes(trip, tripData.id, tripNodesMap,
                agencyNodeMap);
            route.addTrip(trip);
        }
    }
}

// create trip nodes map
function createTripNodesMap(tripNodes: any[]): { [key: number]: any[] } {
    return tripNodes.reduce((acc: { [key: number]: any[] }, node: any) => {
        if (!acc[node.tripId]) {
            acc[node.tripId] = [];
        }
        acc[node.tripId].push(node);
        return acc;
    }, {});
}


// create a trip
function createTrip(tripData: TripDto,
                    agency: Agency): Trip {
    const trip = new Trip(
        tripData.tripId?.toString() || "",
        tripData.tripName || null,
        tripData.departureTime ?? null,
        tripData.capacity ?? null,
        tripData.maxWait ?? null,
        tripData.status || "",
        tripData.fixedTrip || false,
        tripData.departureFlexibility || null,
        tripData.headSign || null,
        tripData.direction || "",
        tripData.shapeId || null,
        tripData.calendarService?.calendarServiceId ?? null,
        tripData.routeId || null,
        // tripData.tripTemplateId || null,
        tripData.originNodeId || null,
        tripData.destinationNodeId || null,
        tripData.id
    );


    if (trip.shapeId) {
        const matchingShape = agency.shapes.find(shape =>
            shape.id === trip.shapeId
        );

        if (matchingShape) {
            trip.addShape(matchingShape);
        }
    }

    if (trip.calendarServiceId) {
        const matchingCalendar = agency.calendarServices.find(cs =>
            cs.calendarServiceId === trip.calendarServiceId
        );

        if (matchingCalendar) {
            trip.addCalendarService(matchingCalendar);
        }
    }

    if (trip.originNodeId) {
        const matchingOriginNode = agency.agencyNodes.find(node =>
            node.agencyNodeId === trip.originNodeId
        );

        if (matchingOriginNode) {
            trip.addOriginNode(matchingOriginNode);
        }
    }

    if (trip.destinationNodeId) {
        const matchingDestinationNode = agency.agencyNodes.find(node =>
            node.agencyNodeId === trip.destinationNodeId
        );

        if (matchingDestinationNode) {
            trip.addDestinationNode(matchingDestinationNode);
        }
    }
    return trip
}


// process trip nodes
function processTripNodes(
    trip: Trip,
    tripId: number,
    tripNodesMap: { [key: number]: any[] },
    agencyNodeMap: Map<number, AgencyNode>
) {
    const tripNodesList = tripNodesMap[tripId] || [];

    for (const tripNodeData of tripNodesList) {
        const tripNode = createTripNode(
            tripNodeData,
            agencyNodeMap.get(tripNodeData.agencyNodeId) || null,
            tripId, trip
        );

        trip.addTripNode(tripNode);
    }

    trip.tripNodes.sort((tripNodeA, tripNodeB) => tripNodeA.rank - tripNodeB.rank);

    trip.originNode = trip.tripNodes[0].agencyNode;
    trip.destinationNode = trip.tripNodes[trip.tripNodes.length - 1].agencyNode;

}

// create trip nodes
function createTripNode(
    tripNodeData: TripNodeDto,
    agencyNode: AgencyNode | null,
    tripId: number,
    trip: Trip
): TripNode {
    return new TripNode(
        tripNodeData.permutationId ?? null,
        tripNodeData.arrivalTime?.toString() ?? null,
        tripNodeData.departureTime?.toString() ?? null,
        tripNodeData.maxWait ?? null,
        tripNodeData.rank!,
        tripNodeData.capacity ?? null,
        tripNodeData.capacityUsed ?? null,
        tripNodeData.cumDistance ?? null,
        tripNodeData.cumTime ?? null,
        tripNodeData.status ?? "",
        tripNodeData.agencyNodeId ?? NaN,
        // tripNodeData.outBoundResourceId ?? null,
        agencyNode,
        tripNodeData.arrivalDay,
        tripNodeData.departureDay,
        tripNodeData.tripNodeId,
        tripId,
        trip
    );
}

// save agency data to a file (testing)
// async function saveAgencyToFile(_agency: Agency): Promise<void> {
//     const logsDir = path.join(process.cwd(), 'src/util/logs/temp_logs');
//     await fs.mkdir(logsDir, {recursive: true});
// }

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));