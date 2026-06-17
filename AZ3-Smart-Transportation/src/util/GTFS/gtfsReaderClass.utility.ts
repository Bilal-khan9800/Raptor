import dotenv from "dotenv";
import {
    category,
    OperationType,
    paymentMethodMapping,
    routeTypeMapping,
    runningWay,
    subCategory,
    transferMethodMapping
} from "../interface.utility";

import {
    determineAgencyNodeType,
    generatePasswordHash,
    getAgencyMeta,
    getMatchingDates,
    normalizeTime
} from "../helper.utility";

import {DateTime} from "luxon";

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

dotenv.config({quiet: true});

async function generateAgency(agency: Record<string, any>, lastModifiedDate: string): Promise<Agency> {
    // console.log(agency, lastModifiedDate)
    return new Agency(
        agency["agency_id"],
        agency["agency_name"],
        agency["agency_timezone"],
        agency["agency_phone"],
        agency["agency_email"] ? agency["agency_email"] : agency["agency_id"].concat("@mail.com"),
        3,
        await generatePasswordHash(agency["agency_id"].concat("@123")),
        lastModifiedDate,
        OperationType.Add
    );
}

async function generateAgencyRoutes(
    routes: Array<Record<string, any>>, routeAttributes: Array<Record<string, any>>
): Promise<Array<Route>> {
    return await Promise.all(routes.map(async (route: Record<string, any>) => {
        const matchingRouteAttribute = routeAttributes.find(
            ({route_id}) => route_id === route.route_id
        );

        return new Route(
            route.route_id, route.route_short_name,
            route.route_long_name, routeTypeMapping[route.route_type],
            route.route_color, route.route_desc,
            category[matchingRouteAttribute?.category] ?? null,
            subCategory[matchingRouteAttribute?.subcategory] ?? null,
            runningWay[matchingRouteAttribute?.running_way] ?? null,
            "511 Agency Import",
            NaN,
            OperationType.Add
        );
    }));
}

async function generateAgencyNodes(stops: Array<Record<string, any>>, agencyId: string): Promise<Array<AgencyNode>> {

    const agencyConfig = await getAgencyMeta(false, false, false, true, false);
    const newAgencyNodes: AgencyNode[] = await Promise.all(stops.map(async (stop: Record<string, any>) => {
        return new AgencyNode(
            stop.stop_id,
            stop.stop_name || null,
            stop.stop_desc || null,
            parseFloat(stop.stop_lat),
            parseFloat(stop.stop_lon),
            await determineAgencyNodeType(agencyId, stop["location_type"] || null, stop["parent_station"] || null, agencyConfig),
            stop["parent_station"] || null,
            null,
            stop["zone_id"] || null,
            NaN,
            OperationType.Add
        );
    }));

    for (const agencyNode of newAgencyNodes) {
        if (agencyNode.agencyParentNodeId) {
            agencyNode.agencyParentNode = newAgencyNodes.find(newAgencyNode => newAgencyNode.agencyNodeId === agencyNode.agencyParentNodeId) ?? null;
        }
    }
    return newAgencyNodes;
}

async function generateAgencyTrips(
    rawTrips: Array<Record<string, any>>,
    routes: Array<Route>,
    directions: Array<Record<string, any>>,
    agencyShapes: Array<Shape>,
    agencyCalendarServices: Array<CalendarService>
): Promise<Array<Trip>> {
    const routeMap = new Map(routes.map(route => [route.routeId, route]));
    const shapeMap = new Map(agencyShapes.map(shape => [shape.shapeId, shape]));
    const calendarServiceMap = new Map(agencyCalendarServices.map(calendarService => [calendarService.calendarServiceId, calendarService]));
    const generatedTrips: Array<Trip> = [];

    await Promise.all(rawTrips.map(async (trip: Record<string, any>) => {
        const direction = directions.find(direction => direction.route_id === trip.route_id && direction.direction_id === trip.direction_id);
        const route = routeMap.get(trip.route_id);

        if (route) {
            const newTrip = new Trip(
                trip.trip_id,
                trip.trip_short_name || null,
                trip.departure_time ?? null,
                trip.capacity || null,
                trip.max_wait || null,
                trip.status || "NEW",
                trip.fixed_trip || true,
                trip.departure_flexibility || 0,
                trip.trip_headsign || null,
                (direction?.direction as string)?.toUpperCase() ?? null,
                trip.shape_id || null,
                trip.service_id,
                trip.route_id,
                // trip.trip_template_id || null,
                null,
                null,
                NaN,
                route,
                trip.shape_id ? shapeMap.get(trip.shape_id) ?? null : null,
                calendarServiceMap.get(trip.service_id) ?? null,
                OperationType.Add
            );
            route.addTrip(newTrip);
            generatedTrips.push(newTrip);
        }
    }));

    return generatedTrips;
}

async function generateZones(agencyNodes: Array<AgencyNode>, zoneAttributes: Array<Record<string, any>>): Promise<Array<Zone>> {

    const zoneAttributesMap = new Map(
        zoneAttributes.map(attr => [attr.zone_id, attr.zone_name])
    );
    const seenZones = new Set<string>();
    return agencyNodes.reduce((zones: Zone[], node: AgencyNode) => {
        if (node.zoneId && !seenZones.has(node.zoneId)) {
            seenZones.add(node.zoneId);
            zones.push(new Zone(
                node.zoneId,
                zoneAttributesMap.get(node.zoneId) ?? null,
                OperationType.Add
            ));
        }
        return zones;
    }, []);
}

async function generateShapeAndShapePoints(
    shapes: Array<Record<string, any>>
): Promise<Array<Shape>> {
    // console.log(shapes);
    const uniqueShapeIds: Set<string> = new Set<string>(await Promise.all(shapes.map(async (shape: Record<string, any>) => {
        return shape.shape_id;
    })));

    return await Promise.all(Array.from(uniqueShapeIds).map(async (shapeId: string) => {
        let filteredShapePoints: Array<Record<string, any>> = shapes.filter(
            (shape: Record<string, any>) => shape.shape_id === shapeId
        );

        let shape: Shape = new Shape(shapeId, NaN,
            OperationType.Add
        );

        await Promise.all(filteredShapePoints.map(async (shapePoint) => {
            shape.addShapePoint(new ShapePoint(
                parseFloat(shapePoint.shape_pt_lat),
                parseFloat(shapePoint.shape_pt_lon),
                parseInt(shapePoint.shape_pt_sequence),
                shapePoint.shape_dist_traveled ? parseFloat(shapePoint.shape_dist_traveled) : null,
                NaN,
                OperationType.Add,
                shapeId,
                shape
            ));
        }));
        return shape;
    }));
}

// Main function to generate trip nodes
async function generateTripNodes(
    stopTimes: Array<Record<string, any>>,
    trips: Array<Trip>,
    agencyNodes: Array<AgencyNode>
): Promise<void> {
    // console.log(stopTimes);
    // Create maps for quick lookups
    const tripMap: Map<string, Trip> = new Map(trips.map(trip => [trip.tripId, trip]));
    const agencyNodeMap: Map<string, AgencyNode> = new Map(agencyNodes.map(agencyNode => [agencyNode.agencyNodeId, agencyNode]));

    const normalizeCache = new Map<string, { normalizedTime: string | null, daysPassed: number | null }>();

    for (let i = 0, len = stopTimes.length; i < len; i++) {
        const stopTime = stopTimes[i];
        // if (i % 100000 === 0) {
        //     console.log(`Processing index: ${i}`);
        // }
        const trip = tripMap.get(stopTime.trip_id);
        if (!trip) continue;

        let arrivalNorm = normalizeCache.get(stopTime.arrival_time);
        if (!arrivalNorm) {
            arrivalNorm = normalizeTime(stopTime.arrival_time);
            normalizeCache.set(stopTime.arrival_time, arrivalNorm);
        }

        let departureNorm = normalizeCache.get(stopTime.departure_time);
        if (!departureNorm) {
            departureNorm = normalizeTime(stopTime.departure_time);
            normalizeCache.set(stopTime.departure_time, departureNorm);
        }

        trip.tripNodes.push(
            new TripNode(
                null,
                arrivalNorm.normalizedTime ?? null,
                departureNorm.normalizedTime ?? null,
                null,
                parseInt(stopTime.stop_sequence as string, 10),
                null,
                null,
                isNaN(parseFloat(stopTime.shape_dist_traveled as string)) ? null : parseFloat(stopTime.shape_dist_traveled as string),
                null,
                "SCHEDULED",
                stopTime.stop_id ?? null,
                // null,
                agencyNodeMap.get(stopTime.stop_id) ?? null,
                // arrivalNorm.daysPassed ?? null,
                // departureNorm.daysPassed ?? null,
                null,
                null,
                NaN,
                stopTime.trip_id,
                trip,
                OperationType.Add
            )
        )

    }


    // await Promise.all(stopTimes.map(async (stopTime) => {
    //     tripMap.get(stopTime.trip_id)?.tripNodes.push(
    //         new TripNode(
    //             null,
    //             normalizeTime(stopTime.arrival_time).normalizedTime ?? null,
    //             normalizeTime(stopTime.departure_time).normalizedTime ?? null,
    //             null,
    //             parseInt(stopTime.stop_sequence as string, 10),
    //             null,
    //             null,
    //             parseFloat(stopTime.shape_dist_traveled as string) || 0,
    //             null,
    //             "SCHEDULED",
    //             stopTime.stop_id ?? null,
    //             null,
    //             agencyNodeMap.get(stopTime.stop_id) ?? null,
    //             normalizeTime(stopTime.arrival_time).daysPassed ?? null,
    //             normalizeTime(stopTime.departure_time).daysPassed ?? null,
    //             NaN,
    //             stopTime.trip_id,
    //             tripMap.get(stopTime.trip_id) ?? null,
    //             OperationType.Add
    //         )
    //     );
    // }));

    await Promise.all(trips.map(async (trip: Trip) => {
        // console.log(trip.tripId)
        trip.tripNodes.sort((tripNodeA, tripNodeB) => tripNodeA.rank - tripNodeB.rank);
        const initialRank: number = trip.tripNodes[0].rank;
        trip.tripNodes.forEach((tripNode, idx) => {
                tripNode.rank = initialRank + idx;
            }
        )
        calculateDayOffsets(trip.tripNodes);
        trip.tripNodes[0].status = "ORIGIN";
        trip.tripNodes[trip.tripNodes.length - 1].status = "DESTINATION";
        trip.departureTime = trip.tripNodes[0].departureTime;

        trip.originNodeId = trip.tripNodes[0].agencyNodeId;
        trip.originNode = trip.tripNodes[0].agencyNode;

        trip.destinationNodeId = trip.tripNodes[trip.tripNodes.length - 1].agencyNodeId;
        trip.destinationNode = trip.tripNodes[trip.tripNodes.length - 1].agencyNode;
        calculateCumulativeTime(trip.tripNodes);
    }));
}

// Function to calculate arrivalOffset and departureOffset depending upon lowest rank i.e, rank = 0
// function calculateDayOffsets(tripNodes: TripNode[]): void {
//     if (tripNodes.length === 0) return;

//     tripNodes.sort((a, b) => a.rank - b.rank);

//     let prevDepartureDayOffset = 0;

//     for (let i = 0; i < tripNodes.length; i++) {
//         const current = tripNodes[i];

//         if (!current.arrivalTime || !current.departureTime) {
//             current.arrivalDay = null;
//             current.departureDay = null;
//             continue;
//         }

//         if (i === 0) {
//             // First node: check arrival vs departure time
//             if (current.arrivalTime > current.departureTime) {
//                 current.arrivalDay = -1;
//                 current.departureDay = 0;
//             } else {
//                 current.arrivalDay = 0;
//                 current.departureDay = 0;
//             }
//         } else {
//             const prev = tripNodes[i - 1];

//             if (!prev.departureTime) {
//                 current.arrivalDay = null;
//                 current.departureDay = null;
//                 continue;
//             }

//             if (current.arrivalTime < prev.departureTime) {
//                 // If the arrival time is before the previous departure, it's the next day
//                 current.arrivalDay = prevDepartureDayOffset + 1;
//             } else {
//                 current.arrivalDay = prevDepartureDayOffset;
//             }

//             if (current.departureTime < current.arrivalTime) {
//                 // If departure time is before arrival time, it's the next day
//                 current.departureDay = current.arrivalDay + 1;
//             } else {
//                 current.departureDay = current.arrivalDay;
//             }
//         }

//         // Update previous offsets for the next iteration
//         prevDepartureDayOffset = current.departureDay!;
//     }
// }

// Function to calculate arrivalOffset and departureOffset depending upon the lowest rank (may and may not be 0)
function calculateDayOffsets(tripNodes: TripNode[]): void {
    if (tripNodes.length === 0) return;

    // Sort by rank (ascending)
    tripNodes.sort((a, b) => a.rank - b.rank);

    // Find the lowest-ranked node
    const firstNode = tripNodes[0];

    // Set initial offsets for the lowest-ranked node
    if (firstNode?.arrivalTime !== null && firstNode?.departureTime !== null && firstNode.arrivalTime > firstNode.departureTime) {
        firstNode.arrivalDay = -1;
        firstNode.departureDay = 0;
    } else {
        firstNode.arrivalDay = 0;
        firstNode.departureDay = 0;
    }

    // Process the rest of the nodes
    for (let i = 1; i < tripNodes.length; i++) {
        const prev = tripNodes[i - 1];
        const current = tripNodes[i];

        if (current.arrivalTime !== null && prev.departureTime !== null && current.arrivalTime < prev.departureTime) {
            // If the arrival time is earlier than the previous departure time, it's the next day
            current.arrivalDay = (prev.departureDay ?? 0) + 1;
        } else {
            current.arrivalDay = prev.departureDay;
        }

        if (current.departureTime !== null && current.arrivalTime !== null && current.departureTime < current.arrivalTime) {
            // If departure is before arrival, it's the next day
            current.departureDay = (current.arrivalDay ?? 0) + 1;
        } else {
            current.departureDay = current.arrivalDay;
        }
    }
}


function calculateCumulativeTime(tripNodes: TripNode[]): void {
    if (tripNodes.length === 0) return;

    //tripNodes.sort((a, b) => a.rank - b.rank);

    const timeToMinutes = (timeStr: string): number => {
        const [hours, minutes, seconds] = timeStr.split(":").map(Number);
        return hours * 60 + minutes + Math.floor(seconds / 60);
    };

    const getTotalMinutes = (node: TripNode): number => {
        const baseMinutes = timeToMinutes(node.departureTime ?? "00:00:00");
        return (node.departureDay ?? 0) * 1440 + baseMinutes;
    };

    tripNodes[0].cumTime = 0;

    for (let i = 1; i < tripNodes.length; i++) {
        const prevNode = tripNodes[i - 1];
        const currentNode = tripNodes[i];

        const prevTotalMinutes = getTotalMinutes(prevNode);
        const currTotalMinutes = getTotalMinutes(currentNode);

        const delta = currTotalMinutes - prevTotalMinutes;
        currentNode.cumTime = (prevNode.cumTime ?? 0) + delta;
    }
}


async function generateCalendarServices(
    serviceDates: Array<Record<string, any>>, exceptionDates: Array<Record<string, any>>,
    calendarAttributes: Array<Record<string, any>>): Promise<Array<CalendarService>> {
    const serviceDatesMap: Record<string, Set<string>> = {};
    const exceptionDatesMap: Record<string, Set<string>> = {};

    const uniqueCalendarServiceIds: Set<string> = new Set<string>();

    const processedExceptionDates = exceptionDates.map(async ({service_id, date, exception_type}) => {
        uniqueCalendarServiceIds.add(service_id);
        const convertedDate = DateTime.fromFormat(date, "yyyyMMdd", {zone: 'America/Los_Angeles'}).toISODate();
        if (convertedDate) {
            const targetMap = exception_type === '2' ? exceptionDatesMap : serviceDatesMap;
            if (!targetMap[service_id]) targetMap[service_id] = new Set();
            targetMap[service_id].add(convertedDate);
        }
    });

    const processedServiceDates = serviceDates.map(
        async (
            {service_id, start_date, end_date, monday, tuesday, wednesday, thursday, friday, saturday, sunday}
        ) => {
            uniqueCalendarServiceIds.add(service_id);

            const weekDays = `${monday}${tuesday}${wednesday}${thursday}${friday}${saturday}${sunday}`;
            const existingDates = serviceDatesMap[service_id] || new Set();

            const generatedDates = await getMatchingDates(service_id, start_date, end_date, weekDays, exceptionDatesMap);
            serviceDatesMap[service_id] = new Set([...existingDates, ...generatedDates]);
        });

    await Promise.all([...processedExceptionDates, ...processedServiceDates]);


    return Array.from(uniqueCalendarServiceIds).map((uniqueServiceId) => {
        const matchingCalendarAttribute = calendarAttributes.find(
            ({service_id}) => uniqueServiceId === service_id
        );

        const calendarService: CalendarService = new CalendarService(
            uniqueServiceId,
            (matchingCalendarAttribute?.service_description as string) ?? null,
            // NaN,
            OperationType.Add
        )

        Array.from(serviceDatesMap[uniqueServiceId]).map(async (serviceDate) => {
            calendarService.addCalendarServiceDate(new CalendarServiceDate(serviceDate, NaN,
                uniqueServiceId,
                calendarService,
                OperationType.Add));
        })

        return calendarService;
    });
}

async function generateFaresAttributes(
    fareAttributes: Record<string, any>[], riderCategories: Record<string, any>[],
    fareRiderCategories: Record<string, any>[]): Promise<FareAttribute[]> {
    // Create a map of rider categories for O(1) lookup
    const riderCategoryMap = new Map(
        riderCategories.map(category => [
            category.rider_category_id,
            {
                id: category.rider_category_id.toString(),
                description: category.rider_category_description.toString()
            }
        ])
    );

    // Process all fare attributes concurrently
    return Promise.all(fareAttributes.map(async fareAttribute => {
        const newFareAttribute = new FareAttribute(
            fareAttribute.fare_id,
            parseFloat(fareAttribute.price),
            fareAttribute.currency_type,
            paymentMethodMapping[fareAttribute.payment_method],
            transferMethodMapping[fareAttribute.transfers],
            fareAttribute.transfer_duration ? parseInt(fareAttribute.transfer_duration, 10) : null,
            OperationType.Add
        );

        // Process all rider categories for this fare
        for (const fareRiderCategory of fareRiderCategories) {
            if (fareRiderCategory.fare_id === fareAttribute.fare_id) {
                const riderCategory = riderCategoryMap.get(fareRiderCategory.rider_category_id);
                if (riderCategory) {
                    newFareAttribute.addFareRiderCategory(
                        new FareRiderCategory(
                            riderCategory.id,
                            riderCategory.description,
                            parseFloat(fareRiderCategory.price),
                            //  NaN,
                            fareAttribute.fare_id,
                            NaN,
                            OperationType.Add
                        )
                    );
                }
            }
        }

        return newFareAttribute;
    }));
}

async function generateFaresRules(
    fareRules: Record<string, any>[], routes: Route[]): Promise<FareRule[]> {

    return await Promise.all(fareRules.map(async (fareRule: Record<string, any>) => {
        return new FareRule(
            fareRule.fare_id,
            fareRule.route_id ? fareRule.route_id : null,
            fareRule.origin_id !== "" ? fareRule.origin_id : null,
            fareRule.destination_id !== "" ? fareRule.destination_id : null,
            fareRule.contains_id !== "" ? fareRule.contains_id : null, NaN,
            OperationType.Add,
            fareRule.route_id ? routes.find(route => route.routeId === fareRule.route_id) ?? null : null
        );
    }));
}

//Main method where we have to do all work. This is the entry point.
export async function read511DataWithClasses(
    rawAgency: { agencyData: Record<string, Record<string, any>[]>; lastUpdatedDate: string; }): Promise<Agency> {
    let agency: Agency = await generateAgency(rawAgency.agencyData.agency[0], rawAgency.lastUpdatedDate)

    agency.routes = await generateAgencyRoutes(
        rawAgency.agencyData.routes,
        rawAgency.agencyData.route_attributes ?? []
    );

    agency.agencyNodes = await generateAgencyNodes(
        rawAgency.agencyData.stops,
        agency.agencyId,
    );

    agency.zones = await generateZones(agency.agencyNodes, rawAgency.agencyData.farezone_attributes ?? []);

    agency.shapes = await generateShapeAndShapePoints(rawAgency.agencyData.shapes ?? []);

    agency.calendarServices = await generateCalendarServices(
        rawAgency.agencyData.calendar, rawAgency.agencyData.calendar_dates,
        rawAgency.agencyData.calendar_attributes ?? []
    );

    const trips = await generateAgencyTrips(
        rawAgency.agencyData.trips, agency.routes, rawAgency.agencyData.directions ?? [],
        agency.shapes, agency.calendarServices
    );

    await generateTripNodes(rawAgency.agencyData.stop_times, trips, agency.agencyNodes);

    agency.fareAttributes = await generateFaresAttributes(
        rawAgency.agencyData.fare_attributes ?? [],
        rawAgency.agencyData.rider_categories ?? [],
        rawAgency.agencyData.fare_rider_categories ?? []
    );

    agency.fareRules = await generateFaresRules(
        rawAgency.agencyData.fare_rules ?? [], agency.routes
    );

    return agency;
}