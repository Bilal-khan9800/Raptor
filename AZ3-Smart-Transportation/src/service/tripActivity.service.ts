// import {RiderTripRepository} from "../database_configuration/repository/riderTrip.repository";
import {SessionRepository} from "../database_configuration/repository/session.repository";
import {CustomError, RiderTripDto, SessionDto, TripDto, TripOption} from "../util/interface.utility";
import {RiderTripRepository} from "../database_configuration/repository/riderTrip.repository";
import {Op, Sequelize} from "sequelize";
import {getAgencyLogos} from "../util/helper.utility";
import {TripRepository} from "../database_configuration/repository/trip.repository";
import {PatronVehicleRepository} from "../database_configuration/repository/patronVehicle.repository";
import {SessionService} from "./session.service";

import {DateTime} from "luxon";

// import { Trip } from "src/database_configuration/pg.db";
// import { Trip } from "src/database_configuration/pg.db";
// import { Trip } from "src/database_configuration/pg.db";
export class TripActivityService {
    private readonly riderTripRepository: RiderTripRepository;
    private readonly tripRepository: TripRepository;
    private readonly sessionRepository: SessionRepository;
    private readonly patronVehicleRepository: PatronVehicleRepository;

    constructor() {
        this.riderTripRepository = new RiderTripRepository();
        this.sessionRepository = new SessionRepository();
        this.tripRepository = new TripRepository();
        this.patronVehicleRepository = new PatronVehicleRepository();
    }

    async getScheduledTrips(sessionToken: string): Promise<any> {
        const currentRole = await this.getCurrentRole(sessionToken);
        const isAdminView = ["Admin", "SuperAdmin"].includes(currentRole ?? "");

        const userSession: SessionDto | null = await this.sessionRepository.findSession({
            where: {sessionToken},
            attributes: [],
            include: {
                association: "user",
                attributes: ["userId", "accountId"],
                include: {
                    association: "account",
                    attributes: ["patronAccountId"]
                }
            }
        });
        const patronAccountId: number | null = userSession?.user?.account?.patronAccountId ?? null;

        if (!patronAccountId && !isAdminView) {
            throw new CustomError("Invalid user or user not found", 403);
        }

        const scheduledTripWhere: Record<string, any> = {
            departureTime: {
                [Op.gt]: Sequelize.literal(`NOW() AT TIME ZONE 'America/Los_Angeles'`)
            }
        };

        if (!isAdminView && patronAccountId) {
            scheduledTripWhere.patronId = patronAccountId;
        }

        const scheduledTrips: Array<RiderTripDto & { departureDate: string }> =
            await this.riderTripRepository.findRiderTrips({
                where: scheduledTripWhere,

                attributes: [
                    "riderTripId",
                    [
                        Sequelize.literal(`"RiderTrip"."departure_time"::text`),
                        "departureDate"
                    ],
                    [
                        Sequelize.literal(`"RiderTrip"."departure_time"::text`),
                        "departureTimestamp"
                    ],
                    [
                        Sequelize.literal(`"RiderTrip"."arrival_time"::text`),
                        "arrivalTimestamp"
                    ],
                    [
                        Sequelize.literal(`"RiderTrip"."original_departure_time"::text`),
                        "originalDepartureTime"
                    ],
                    [
                        Sequelize.literal(`"RiderTrip"."original_arrival_time"::text`),
                        "originalArrivalTime"
                    ],

                    "originAddress",
                    "destinationAddress",
                    "riderOriginNode",
                    "riderDestinationNode",
                    "originSearchBasis",
                    "destinationSearchBasis"
                ],

                include: [
                    {
                        association: "patronAccount",
                        attributes: ["patronAccountId", "firstName", "lastName"]
                    },
                    {
                        association: "rideMetadata",
                        attributes: ["rideMetadataId", "fareData", "durationData", "distanceData", "originMode", "destinationMode", "startRideName", "endRideName"]
                    },
                    {
                        association: "tripPassengers",
                        attributes: ["tripPassengerId", "tripRank"],
                        order: [["tripRank", "ASC"]],
                        include: {
                            association: "passengerNode",
                            attributes: [
                                "tripNodeId",
                                "tripId",
                                "agencyNodeId",
                                "rank",
                                "arrivalTime",
                                "departureTime",
                                "status",
                                [Sequelize.literal(`"tripPassengers->passengerNode"."arrival_time"::text`), "arrivalTime"],
                                [Sequelize.literal(`"tripPassengers->passengerNode"."departure_time"::text`), "departureTime"]
                            ],
                            include: [
                                {
                                    association: "trip",
                                    include: [{association: "route", attributes: ["routeId", "accountId"]}]
                                },
                                {
                                    association: "agencyNode"
                                }
                            ]
                        }
                    }
                ]
            }) as Array<RiderTripDto & { departureDate: string }>;


        let myRides: Array<TripDto> = await this.tripRepository.findTrips({
            // where: {
            //     departureTime: {
            //         [Op.gt]: Sequelize.literal(
            //             `(NOW() AT TIME ZONE 'America/Los_Angeles')::time`
            //         )
            //     }
            // },
            include: [
                {
                    association: "calendarService",
                    required: true,
                    include: {
                        association: "calendarServiceDates",
                        required: true,
                        where: {
                            serviceDate: DateTime.now().setZone("America/Los_Angeles").toFormat("yyyy-MM-dd"),
                        }
                    }
                },
                {
                    association: "route",
                    attributes: ["accountId"],
                    where: {
                        accountId: userSession?.user?.accountId
                    }
                },
                {
                    association: "tripNodes",
                    required: true,
                    include: {
                        association: "agencyNode",
                        required: true
                    }
                }
            ],
            order: [["tripNodes", "rank", "ASC"]],
        });
        const nowLA = DateTime.now().setZone("America/Los_Angeles");

        const filteredRides = myRides
            .map((ride) => {
                const first = ride.tripNodes?.slice(0, 1) ?? [];
                const last = ride.tripNodes?.slice(-1) ?? [];

                return {
                    ...ride,
                    tripNodes: [...first, ...last],
                };
            })
            .filter((ride) => {
                const arrivalTime = ride.tripNodes?.at(-1)?.arrivalTime;
                if (!arrivalTime) return false;

                const arrivalDT = DateTime.fromFormat(
                    arrivalTime,
                    "HH:mm:ss",
                    {zone: "America/Los_Angeles"}
                );

                return arrivalDT >= nowLA;
            });


        const accountId = userSession?.user?.accountId;
        const vehicle = accountId ? await this.patronVehicleRepository.findActiveVehicleByAccountId(accountId) : null;

        const myRideList = filteredRides.map((myRide) => {
            return {
                departureDate: myRide.calendarService?.calendarServiceDates.at(0)?.serviceDate,
                departureTime: myRide.tripNodes?.at(0)?.departureTime,
                originAddress: myRide.tripNodes?.at(0)?.agencyNode?.agencyNodeName,
                destinationAddress: myRide.tripNodes?.at(1)?.agencyNode?.agencyNodeName,
                arrivalTime: myRide.tripNodes?.at(1)?.departureTime,
                isScheduleTrip: false,
                accountId: myRide.route?.accountId,
                vehicleDescription: vehicle?.vehicleDescription,
                capacity: vehicle?.capacity
            }
        });


        const scheduledTripList = scheduledTrips.map(trip => {
            const passengerNodeStartTime = trip.tripPassengers?.at(0)?.passengerNode?.departureTime;
            const passengerNodeEndTime = trip.tripPassengers?.at(-1)?.passengerNode?.arrivalTime;
            const patronName = [trip.patronAccount?.firstName, trip.patronAccount?.lastName]
                .filter(Boolean)
                .join(" ")
                .trim();

            const tripPassengers = (trip.tripPassengers ?? []).map((passenger) => {
                const node = passenger.passengerNode;
                return {
                    tripPassengerId: passenger.tripPassengerId,
                    tripRank: passenger.tripRank,
                    tripNodeId: node?.tripNodeId ?? null,
                    az3NodeId: node?.agencyNodeId ?? null,
                    tripId: node?.tripId ?? null,
                    nodeName: node?.agencyNode?.agencyNodeName ?? null,
                    routeId: node?.trip?.route?.routeId ?? null,
                    departureTime: node?.departureTime ?? null,
                    arrivalTime: node?.arrivalTime ?? null,
                    status: node?.status ?? null,
                    latitude: node?.agencyNode?.latitude ?? null,
                    longitude: node?.agencyNode?.longitude ?? null,
                };
            });

            // Extract fare and walk data from rideMetadata
            const fareData = (trip.rideMetadata as any)?.fareData ?? {primary: 0, secondary: 0, tertiary: 0};
            const durationData = (trip.rideMetadata as any)?.durationData ?? {
                preTransit: 0,
                transfer1: 0,
                transfer2: 0,
                postTransit: 0
            };
            const distanceData = (trip.rideMetadata as any)?.distanceData ?? {
                preTransit: 0,
                transfer1: 0,
                transfer2: 0,
                postTransit: 0
            };

            const pFare = Number(fareData.primary ?? 0);
            const sFare = Number(fareData.secondary ?? 0);
            const tFare = Number(fareData.tertiary ?? 0);

            return {
                riderTripId: trip.riderTripId,
                departureDate: trip.departureDate,
                departureTime: passengerNodeStartTime ?? (trip as any).departureTimestamp ?? null,
                originAddress: trip.originAddress,
                destinationAddress: trip.destinationAddress,
                arrivalTime: passengerNodeEndTime ?? (trip as any).arrivalTimestamp ?? null,
                pFare,
                sFare,
                tFare,
                fare: Number((pFare + sFare + tFare).toFixed(2)),
                durationData,
                distanceData,
                // Backward-compat for older clients
                walkDurationData: durationData,
                walkDistanceData: distanceData,
                originMode: (trip.rideMetadata as any)?.originMode ?? null,
                destinationMode: (trip.rideMetadata as any)?.destinationMode ?? null,
                startRideServiceName: (trip.rideMetadata as any)?.startRideName ?? null,
                endRideServiceName: (trip.rideMetadata as any)?.endRideName ?? null,
                isScheduleTrip: true,
                riderOriginNode: trip.riderOriginNode ?? null,
                riderDestinationNode: trip.riderDestinationNode ?? null,
                originSearchBasis: trip.originSearchBasis ?? null,
                destinationSearchBasis: trip.destinationSearchBasis ?? null,
                patronAccountId: trip.patronAccount?.patronAccountId ?? null,
                patronName: patronName || "Unknown Patron",
                tripPassengerCount: tripPassengers.length,
                tripPassengers,
                // Original departure and arrival times from search results
                originalDepartureTime: (trip as any).originalDepartureTime ?? null,
                originalArrivalTime: (trip as any).originalArrivalTime ?? null

            };
        });

        return {status: 200, data: {scheduledRides: scheduledTripList, myRides: myRideList}};
    }

    async getScheduledTripDetails(sessionToken: string, riderTripId: number): Promise<any> {
        const currentRole = await this.getCurrentRole(sessionToken);
        const isAdminView = ["Admin", "SuperAdmin"].includes(currentRole ?? "");

        const userSession: SessionDto | null = await this.sessionRepository.findSession({
            where: {sessionToken},
            attributes: [],
            include: {
                association: "user",
                attributes: ["userId"],
                include: {
                    association: "account",
                    attributes: ["patronAccountId"]
                }
            }
        });
        const patronAccountId = userSession?.user?.account?.patronAccountId;
        if (!patronAccountId && !isAdminView) {
            throw new CustomError("Invalid user or user not found", 403);
        }

        const agencyLogoList: Record<string, string | null> = await getAgencyLogos()

        const scheduledTrip: RiderTripDto | null = await this.riderTripRepository.findRiderTripByPK(
            riderTripId,
            [],
            [
                {
                    association: "patronAccount",
                    attributes: ["patronAccountId", "firstName", "lastName"]
                },
                {
                    association: "tripPassengers",
                    order: [["tripRank", "ASC"]],
                    include: {
                        association: "passengerNode",
                        include: [
                            {
                                association: "trip",
                                include: [{association: "route", attributes: ["routeId", "accountId"]}]
                            },
                            {association: "agencyNode"}
                        ]
                    }
                },
                {
                    association: "riderOriginAgencyNode",
                    attributes: ["id", "agencyNodeName", "latitude", "longitude"]
                },
                {
                    association: "riderDestinationAgencyNode",
                    attributes: ["id", "agencyNodeName", "latitude", "longitude"]
                },
                {
                    association: "rideMetadata",
                    attributes: ["rideMetadataId", "fareData", "durationData", "distanceData", "originMode", "destinationMode", "startRideName", "endRideName"]
                }
            ]
        );

        if (!scheduledTrip) {
            throw new CustomError("Scheduled trip not found", 404);
        }

        if (!isAdminView && (!scheduledTrip?.patronId || scheduledTrip.patronId !== patronAccountId)) {
            throw new CustomError("Invalid user or trip does not belong to user", 403);
        }

        const patronName = [scheduledTrip.patronAccount?.firstName, scheduledTrip.patronAccount?.lastName]
            .filter(Boolean)
            .join(" ")
            .trim();

        const tripPassengerDetails = (scheduledTrip.tripPassengers || []).map((passenger) => {
            const node = passenger.passengerNode;
            return {
                tripPassengerId: passenger.tripPassengerId,
                tripRank: passenger.tripRank,
                tripNodeId: node?.tripNodeId ?? null,
                az3NodeId: node?.agencyNodeId ?? null,
                tripId: node?.tripId ?? null,
                routeId: node?.trip?.route?.routeId ?? null,
                nodeName: node?.agencyNode?.agencyNodeName ?? null,
                departureTime: node?.departureTime ?? null,
                arrivalTime: node?.arrivalTime ?? null,
                status: node?.status ?? null,
                latitude: node?.agencyNode?.latitude ?? null,
                longitude: node?.agencyNode?.longitude ?? null,
            };
        });

        const tripOptions: TripOption = {};
        const legKeys = ["primary", "secondary", "tertiary"] as const;

        let lastTripId = NaN;
        let legIndex = 0;

        for (const passenger of scheduledTrip.tripPassengers || []) {
            const node = passenger.passengerNode;
            const currentTripId = node?.tripId ?? NaN;

            if (!isNaN(lastTripId) && lastTripId !== currentTripId) {
                legIndex++;
            }

            const legKey = legKeys[legIndex];
            if (!legKey) continue;

            if (lastTripId !== currentTripId) {
                lastTripId = currentTripId;
                tripOptions[legKey] = {
                    az3TripId: currentTripId,
                    originNode: node?.agencyNodeId ?? NaN,
                    originRank: node?.rank ?? NaN,
                    destinationNode: NaN,
                    destinationRank: NaN,
                    fixedTrip: node?.trip?.fixedTrip ?? false,
                    shapeId: node?.trip?.shapeId ?? NaN,
                    originDepartureTime: node?.departureTime ?? "",
                    destinationArrivalTime: "",
                    originDescription: node?.agencyNode?.agencyNodeName ?? "",
                    destinationDescription: "",
                    routeId: node?.trip?.route?.routeId ?? "",
                    fare: 0,
                    direction: node?.trip?.direction ?? "",
                    accountId: node?.trip?.route?.accountId ?? NaN,
                    logo: agencyLogoList[node?.trip?.route?.accountId ?? ""] ?? ""
                };
            } else {
                const leg = tripOptions[legKey]!;
                leg.destinationNode = node?.agencyNodeId ?? NaN;
                leg.destinationRank = node?.rank ?? NaN;
                leg.destinationArrivalTime = node?.arrivalTime ?? "";
                leg.destinationDescription = node?.agencyNode?.agencyNodeName ?? "";
            }

        }

        // Flexible legs can occasionally contain a single passenger node in details payload.
        // Normalize destination fields so map rendering still receives a valid segment.
        legKeys.forEach((legKey) => {
            const leg = tripOptions[legKey];
            if (!leg) return;

            const hasDestination = Number.isFinite(Number(leg.destinationNode));
            if (hasDestination) return;

            leg.destinationNode = leg.originNode;
            leg.destinationRank = leg.originRank;
            leg.destinationDescription = leg.originDescription;
            leg.destinationArrivalTime = leg.originDepartureTime;
        });

        // Attach per-leg fare information from the stored rider trip
        const fareData = scheduledTrip.rideMetadata?.fareData as any ?? {primary: 0, secondary: 0, tertiary: 0};
        const farePerLeg = [Number(fareData.primary ?? 0), Number(fareData.secondary ?? 0), Number(fareData.tertiary ?? 0)];
        legKeys.forEach((legKey, idx) => {
            const leg = tripOptions[legKey];
            if (!leg) return;
            leg.fare = farePerLeg[idx] ?? 0;
        });

        // Attach rider origin/destination node info for walk computation
        tripOptions.riderOriginNode = scheduledTrip.riderOriginNode ?? null;
        tripOptions.riderDestinationNode = scheduledTrip.riderDestinationNode ?? null;
        tripOptions.originSearchBasis = scheduledTrip.originSearchBasis ?? undefined;
        tripOptions.destinationSearchBasis = scheduledTrip.destinationSearchBasis ?? undefined;

        const responseData = {
            status: 200,
            data: {
                tripOptions,
                originAddress: scheduledTrip.originAddress ?? "",
                destinationAddress: scheduledTrip.destinationAddress ?? "",
                originSearchBasis: scheduledTrip.originSearchBasis ?? null,
                destinationSearchBasis: scheduledTrip.destinationSearchBasis ?? null,
                riderTripId: scheduledTrip.riderTripId,
                departureDate: scheduledTrip.departureTime ?? "",
                departureTime: scheduledTrip.tripPassengers?.at(0)?.passengerNode?.departureTime ?? scheduledTrip.departureTime ?? "",
                arrivalTime: scheduledTrip.tripPassengers?.at(-1)?.passengerNode?.arrivalTime ?? scheduledTrip.arrivalTime ?? "",
                patronAccount: scheduledTrip.patronAccount ?? null,
                patronName: patronName || "Unknown Patron",
                riderOriginNode: scheduledTrip.riderOriginNode ?? null,
                riderDestinationNode: scheduledTrip.riderDestinationNode ?? null,
                riderOriginAgencyNode: scheduledTrip.riderOriginAgencyNode ?? null,
                riderDestinationAgencyNode: scheduledTrip.riderDestinationAgencyNode ?? null,
                tripPassengers: tripPassengerDetails,
                tripPassengerCount: tripPassengerDetails.length,
                offerPreTransitRideOnDemand: Boolean((scheduledTrip.rideMetadata as any)?.startRideName),
                offerPostTransitRideOnDemand: Boolean((scheduledTrip.rideMetadata as any)?.endRideName),
                originMode: (scheduledTrip.rideMetadata as any)?.originMode ?? null,
                destinationMode: (scheduledTrip.rideMetadata as any)?.destinationMode ?? null,
                startRideName: (scheduledTrip.rideMetadata as any)?.startRideName ?? null,
                endRideName: (scheduledTrip.rideMetadata as any)?.endRideName ?? null,
                pFare: Number((scheduledTrip.rideMetadata?.fareData as any)?.primary ?? 0),
                sFare: Number((scheduledTrip.rideMetadata?.fareData as any)?.secondary ?? 0),
                tFare: Number((scheduledTrip.rideMetadata?.fareData as any)?.tertiary ?? 0),
                fare: Number((Number((scheduledTrip.rideMetadata?.fareData as any)?.primary ?? 0) + Number((scheduledTrip.rideMetadata?.fareData as any)?.secondary ?? 0) + Number((scheduledTrip.rideMetadata?.fareData as any)?.tertiary ?? 0)).toFixed(2)),
                durationData: (scheduledTrip.rideMetadata?.durationData as any) ?? {
                    preTransit: 0,
                    transfer1: 0,
                    transfer2: 0,
                    postTransit: 0
                },
                distanceData: (scheduledTrip.rideMetadata?.distanceData as any) ?? {
                    preTransit: 0,
                    transfer1: 0,
                    transfer2: 0,
                    postTransit: 0
                },
                // Backward-compat for older clients
                walkDurationData: (scheduledTrip.rideMetadata?.durationData as any) ?? {
                    preTransit: 0,
                    transfer1: 0,
                    transfer2: 0,
                    postTransit: 0
                },
                walkDistanceData: (scheduledTrip.rideMetadata?.distanceData as any) ?? {
                    preTransit: 0,
                    transfer1: 0,
                    transfer2: 0,
                    postTransit: 0
                },
                riderToTripOriginDistance: Number(((scheduledTrip.rideMetadata?.distanceData as any)?.preTransit ?? 0)),
                riderToTripDestinationDistance: Number(((scheduledTrip.rideMetadata?.distanceData as any)?.postTransit ?? 0)),
                riderToTripOriginDuration: Number(((scheduledTrip.rideMetadata?.durationData as any)?.preTransit ?? 0)),
                riderToTripDestinationDuration: Number(((scheduledTrip.rideMetadata?.durationData as any)?.postTransit ?? 0)),
                // Original departure and arrival times from search results
                originalDepartureTime: (scheduledTrip as any).originalDepartureTime ?? null,
                originalArrivalTime: (scheduledTrip as any).originalArrivalTime ?? null,
            }
        };

        return responseData;
    }

    async getInProgressTrips(sessionToken: string): Promise<any> {
        const userSession: SessionDto | null = await this.sessionRepository.findSession({
            where: {sessionToken},
            attributes: [],
            include: {
                association: "user",
                attributes: ["userId"],
                include: {
                    association: "account",
                    attributes: ["patronAccountId"]
                }
            }
        });
        const patronAccountId: number | null = userSession?.user?.account?.patronAccountId ?? null;

        if (!patronAccountId) {
            throw new CustomError("Invalid user or user not found", 403);
        }

        const agencyLogoList: Record<string, string | null> = await getAgencyLogos();

        // Fetch in-progress trips with all necessary associations
        const inProgressTrips: Array<RiderTripDto> =
            await this.riderTripRepository.findRiderTrips({
                where: {
                    patronId: patronAccountId,
                    // Removed timing condition - fetch all rider trips regardless of departure/arrival time
                    departureTime: {
                        [Op.lte]: Sequelize.literal(
                            `NOW() AT TIME ZONE 'America/Los_Angeles'`
                        ),
                    },
                    arrivalTime: {
                        [Op.gt]: Sequelize.literal(
                            `NOW() AT TIME ZONE 'America/Los_Angeles'`
                        ),
                    },
                },

                attributes: [
                    "riderTripId",
                    [
                        Sequelize.literal(
                            `("RiderTrip".departure_time)::text`
                        ),
                        "departureDate",

                    ],
                    [
                        Sequelize.literal(`"RiderTrip"."original_departure_time"::text`),
                        "originalDepartureTime"
                    ],
                    [
                        Sequelize.literal(`"RiderTrip"."original_arrival_time"::text`),
                        "originalArrivalTime"
                    ],
                    "originAddress",
                    "destinationAddress",
                    "riderOriginNode",
                    "riderDestinationNode"
                ],

                include: [
                    {
                        association: "tripPassengers",
                        order: [["tripRank", "ASC"]],
                        include: [
                            {
                                association: "passengerNode",
                                include: [
                                    {
                                        association: "trip",
                                        include: [
                                            {
                                                association: "route",
                                                attributes: ["routeId", "accountId"],
                                            },
                                        ],
                                    },
                                    {association: "agencyNode"},
                                ],
                            },
                        ],
                    },
                    {
                        association: "rideMetadata",
                        attributes: ["rideMetadataId", "fareData", "durationData", "distanceData", "originMode", "destinationMode", "startRideName", "endRideName"]
                    },
                    {
                        association: "riderOriginAgencyNode",
                        attributes: ["id", "agencyNodeName", "latitude", "longitude"]
                    },
                    {
                        association: "riderDestinationAgencyNode",
                        attributes: ["id", "agencyNodeName", "latitude", "longitude"]
                    }
                ],
            });


        const inProgressTripList = await Promise.all(inProgressTrips.map(async (trip) => {
            const passengerNodeStartTime = trip.tripPassengers?.at(0)?.passengerNode?.departureTime;
            const passengerNodeEndTime = trip.tripPassengers?.at(-1)?.passengerNode?.arrivalTime;

            const tripOptions: TripOption = {};
            const legKeys = ["primary", "secondary", "tertiary"] as const;
            let lastTripId = NaN;
            let legIndex = 0;

            // Build trip options with all node details
            trip.tripPassengers?.forEach((passenger) => {
                const node = passenger.passengerNode;
                const currentTripId = node?.tripId ?? NaN;

                if (!isNaN(lastTripId) && lastTripId !== currentTripId) {
                    legIndex++;
                }

                const legKey = legKeys[legIndex];

                if (legKey) {
                    if (lastTripId !== currentTripId) {
                        lastTripId = currentTripId;
                        tripOptions[legKey] = {
                            az3TripId: currentTripId,
                            originNode: node?.agencyNodeId ?? NaN,
                            originRank: node?.rank ?? NaN,
                            destinationNode: NaN,
                            destinationRank: NaN,
                            fixedTrip: node?.trip?.fixedTrip ?? false,
                            shapeId: node?.trip?.shapeId ?? NaN,
                            originDepartureTime: node?.departureTime ?? "",
                            destinationArrivalTime: "",
                            originDescription: node?.agencyNode?.agencyNodeName ?? "",
                            destinationDescription: "",
                            routeId: node?.trip?.route?.routeId ?? "",
                            fare: 0,
                            direction: node?.trip?.direction ?? "",
                            accountId: node?.trip?.route?.accountId ?? NaN,
                            logo: agencyLogoList[node?.trip?.route?.accountId ?? ""] ?? ""
                        };
                    } else {
                        const leg = tripOptions[legKey]!;
                        leg.destinationNode = node?.agencyNodeId ?? NaN;
                        leg.destinationRank = node?.rank ?? NaN;
                        leg.destinationArrivalTime = node?.arrivalTime ?? "";
                        leg.destinationDescription = node?.agencyNode?.agencyNodeName ?? "";
                    }
                }
            });


            // Attach rider origin/destination node info for walk computation
            tripOptions.riderOriginNode = trip.riderOriginNode ?? null;
            tripOptions.riderDestinationNode = trip.riderDestinationNode ?? null;

            // Fetch all trip nodes for each leg
            const tripLegsWithNodes: Record<string, any> = {};
            for (const legKey of legKeys) {
                const leg = tripOptions[legKey];

                let vehicleInfo: any = {};
                if (leg?.accountId) {
                    const vehicle = await this.patronVehicleRepository.findActiveVehicleByAccountId(leg.accountId);
                    if (vehicle) {
                        vehicleInfo = {
                            vehicleDescription: vehicle.vehicleDescription,
                            capacity: vehicle.capacity
                        };
                    }
                }

                if (leg && leg.az3TripId) {
                    try {
                        const fullTrip = await this.tripRepository.findTrip({
                            where: {id: leg.az3TripId},
                            include: [{
                                association: "tripNodes",
                                where: {
                                    rank: {
                                        [Op.gte]: leg.originRank ?? 0,
                                        [Op.lte]: leg.destinationRank ?? Infinity
                                    }
                                },
                                include: [{association: "agencyNode"}],
                                order: [["rank", "ASC"]]
                            }]
                        });

                        if (fullTrip?.tripNodes) {
                            tripLegsWithNodes[legKey] = {
                                ...leg,
                                ...vehicleInfo,
                                tripNodes: fullTrip.tripNodes.map((node: any) => ({
                                    tripNodeId: node.tripNodeId,
                                    rank: node.rank,
                                    arrivalTime: node.arrivalTime,
                                    departureTime: node.departureTime,
                                    agencyNodeId: node.agencyNodeId,
                                    agencyNodeName: node.agencyNode?.agencyNodeName,
                                    latitude: node.agencyNode?.latitude,
                                    longitude: node.agencyNode?.longitude,

                                }))
                            };
                        } else {
                            tripLegsWithNodes[legKey] = {...leg, ...vehicleInfo};
                        }
                    } catch (_error) {
                        tripLegsWithNodes[legKey] = {...leg, ...vehicleInfo};
                    }
                } else if (leg) {
                    tripLegsWithNodes[legKey] = {...leg, ...vehicleInfo};
                }
            }


            const durationData = (trip.rideMetadata as any)?.durationData ?? {
                preTransit: 0,
                transfer1: 0,
                transfer2: 0,
                postTransit: 0
            };
            const distanceData = (trip.rideMetadata as any)?.distanceData ?? {
                preTransit: 0,
                transfer1: 0,
                transfer2: 0,
                postTransit: 0
            };

            return {
                riderTripId: trip.riderTripId,
                departureDate: inProgressTrips?.at(0)?.departureDate ?? "",
                departureTime: passengerNodeStartTime,
                originAddress: trip.originAddress,
                destinationAddress: trip.destinationAddress,
                arrivalTime: passengerNodeEndTime,
                pFare: Number((trip.rideMetadata?.fareData as any)?.primary ?? 0),
                sFare: Number((trip.rideMetadata?.fareData as any)?.secondary ?? 0),
                tFare: Number((trip.rideMetadata?.fareData as any)?.tertiary ?? 0),
                fare: Number((Number((trip.rideMetadata?.fareData as any)?.primary ?? 0) + Number((trip.rideMetadata?.fareData as any)?.secondary ?? 0) + Number((trip.rideMetadata?.fareData as any)?.tertiary ?? 0)).toFixed(2)),
                riderOriginNode: trip.riderOriginNode ?? null,
                riderDestinationNode: trip.riderDestinationNode ?? null,
                riderOriginAgencyNode: trip.riderOriginAgencyNode ?? null,
                riderDestinationAgencyNode: trip.riderDestinationAgencyNode ?? null,
                tripOptions: tripLegsWithNodes,
                durationData,
                distanceData,
                walkDurationData: durationData,
                walkDistanceData: distanceData,
                originMode: (trip.rideMetadata as any)?.originMode ?? null,
                destinationMode: (trip.rideMetadata as any)?.destinationMode ?? null,
                startRideServiceName: (trip.rideMetadata as any)?.startRideName ?? null,
                endRideServiceName: (trip.rideMetadata as any)?.endRideName ?? null,
                startRideName: (trip.rideMetadata as any)?.startRideName ?? null,
                endRideName: (trip.rideMetadata as any)?.endRideName ?? null,
                // Original departure and arrival times from search results
                originalDepartureTime: (trip as any).originalDepartureTime ?? null,
                originalArrivalTime: (trip as any).originalArrivalTime ?? null,
                // tripOptionsOsrm
            };
        }));
        // Get current California time
        //const now = DateTime.now().setZone("America/Los_Angeles");

        // Return all trips without timing filter - removed condition to fetch all rider trips
        const filteredTrips = inProgressTripList.filter((trip) => {
            // Only validate that required fields exist
            if (!trip.arrivalTime || !trip.departureTime || !trip.departureDate) return false;
            return true; // Return all trips regardless of timing

            // Commented out timing-based filtering - keep all trips
            // const datePart = trip.departureDate.split(' ')[0]; // 'YYYY-MM-DD'
            // const [depHour, depMinute] = trip.departureTime.split(':').map(Number);
            // const [arrHour, arrMinute] = trip.arrivalTime.split(':').map(Number);
            // let arrival = DateTime.fromISO(`${datePart}T${trip.arrivalTime}`, { zone: "America/Los_Angeles" });
            // if (arrHour < depHour || (arrHour === depHour && arrMinute < depMinute)) {
            //     arrival = arrival.plus({ days: 1 });
            // }
            // return arrival >= now;
        });

        return {status: 200, data: {inProgressRides: filteredTrips}};
    }

    async getHistoryTrips(sessionToken: string): Promise<any> {
        // Fetch user session
        const userSession: SessionDto | null = await this.sessionRepository.findSession({
            where: {sessionToken},
            attributes: [],
            include: {
                association: "user",
                attributes: ["userId"],
                include: {
                    association: "account",
                    attributes: ["patronAccountId"]
                }
            }
        });
        const patronAccountId: number | null = userSession?.user?.account?.patronAccountId ?? null;

        if (!patronAccountId) {
            throw new CustomError("Invalid user or user not found", 403);
        }

        // Fetch trips where departureTime is in the past
        const historyTrips: Array<RiderTripDto> = await this.riderTripRepository.findRiderTrips({
            where: {
                patronId: patronAccountId,
                departureTime: {
                    [Op.lt]: Sequelize.literal(`NOW() AT TIME ZONE 'America/Los_Angeles'`),
                },
                arrivalTime: {
                    [Op.lt]: Sequelize.literal(`NOW() AT TIME ZONE 'America/Los_Angeles'`),
                },
            },
            // Fetch all columns
            attributes:
                [
                    "riderTripId",
                    [
                        Sequelize.literal(`("RiderTrip".departure_time)::text`),
                        "departureDate",
                    ],
                    "originAddress",
                    "destinationAddress"
                ],
        });

        return {status: 200, data: {historyRides: historyTrips}};
    }

    private async getCurrentRole(sessionToken: string): Promise<string | null> {
        try {
            const roleType: Record<string, any> = await new SessionService().getRoleByToken(sessionToken);
            return roleType?.data?.currentRole ?? null;
        } catch {
            return null;
        }
    }

    async deleteScheduledTrip(sessionToken: string, riderTripId: number): Promise<any> {
        const currentRole = await this.getCurrentRole(sessionToken);
        const isAdminView = ["Admin", "SuperAdmin"].includes(currentRole ?? "");

        const userSession: SessionDto | null = await this.sessionRepository.findSession({
            where: {sessionToken},
            attributes: [],
            include: {
                association: "user",
                attributes: ["userId"],
                include: {
                    association: "account",
                    attributes: ["patronAccountId"]
                }
            }
        });
        const patronAccountId = userSession?.user?.account?.patronAccountId;

        if (!patronAccountId && !isAdminView) {
            throw new CustomError("Invalid user or user not found", 403);
        }

        // Find the scheduled trip to verify ownership
        const scheduledTrip: RiderTripDto | null = await this.riderTripRepository.findRiderTripByPK(
            riderTripId,
            [],
            [
                {
                    association: "tripPassengers",
                    attributes: ["tripPassengerId"]
                },
                {
                    association: "rideMetadata",
                    attributes: ["rideMetadataId"]
                }
            ]
        );

        if (!scheduledTrip) {
            throw new CustomError("Scheduled trip not found", 404);
        }

        // Verify ownership (unless admin)
        if (!isAdminView && (!scheduledTrip?.patronId || scheduledTrip.patronId !== patronAccountId)) {
            throw new CustomError("You do not have permission to delete this trip", 403);
        }

        // Delete in correct order to maintain referential integrity
        try {
            // 1. Delete trip_passengers records
            if (scheduledTrip.tripPassengers && scheduledTrip.tripPassengers.length > 0) {
                const tripPassengerIds = scheduledTrip.tripPassengers.map(tp => tp.tripPassengerId);
                await this.riderTripRepository.deleteTripPassengers(tripPassengerIds);
            }

            // 2. Delete ride_metadata record
            if (scheduledTrip.rideMetadata?.rideMetadataId) {
                await this.riderTripRepository.deleteRideMetadata(scheduledTrip.rideMetadata.rideMetadataId);
            }

            // 3. Delete rider_trips record
            await this.riderTripRepository.deleteRiderTrip(riderTripId);

            return {
                status: 200,
                data: {
                    message: "Trip deleted successfully",
                    deletedTripId: riderTripId
                }
            };
        } catch (error: any) {
            console.error("Error deleting scheduled trip:", error);
            throw new CustomError("Failed to delete trip. Please try again later.", 500);
        }
    }

}