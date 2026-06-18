export {CustomError} from "./shared/customError";
export {ProcessListEntry} from "./shared/process.types";
import {Coordinate} from "./shared/travel.types";
import {TripClassification} from "./shared/tripClassification.enum";

export {
    Coordinate,
    TravelMode,
    TravelProvider,
    TravelMetricInput,
    TravelMetricResult,
    RouteLineInput,
    RouteLineResult,
    FlexRouteRequestBody,
    WeekdayPattern,
} from "./shared/travel.types";
export {TripClassification} from "./shared/tripClassification.enum";
export {OperationType} from "./shared/operationType.enum";
export {SearchType} from "./shared/searchType.enum";
export {
    routeTypeMapping,
    paymentMethodMapping,
    transferMethodMapping,
    category,
    subCategory,
    runningWay,
} from "./shared/gtfsMappings.constants";

export interface RoleDto {
    roleId: number;
    roleType: string;
}

export interface SessionDto {
    sessionId: number;
    sessionToken: string;
    sessionExpireTimestamp: string;
    apnToken?: string;

    userId: number;
    user?: UserDto;
}

export interface UserDto {
    userId: number;
    email: string;
    // phoneNumber: string
    password: string;
    // profilePicture: string;

    sessions?: Array<SessionDto>;

    roleId: number
    role?: RoleDto;

    accountId: number | null;
    account?: AccountDto

    isLockedBySystem: boolean;
    phoneNumberVerified: boolean;
    emailVerified: boolean;

    userOtp?: OtpDto;
}

export interface OtpDto {
    otpId: number;
    otpType: string;
    sentAt: string;
    userId: number;
    user?: UserDto;
}

export interface AccountDto {
    accountId: number;

    patronAccountId: number | null;
    patronAccount?: PatronAccountDto;

    agencyAccountId: string | null;
    agencyAccount?: AgencyAccountDto;

    timeZone: string;

    users?: Array<UserDto>;
    tripResources?: Array<TripResourceDto>;
    accountRoutes?: Array<RouteDto>
    accountCalendarServices?: Array<CalendarServiceDto>
    accountZones?: Array<ZoneDto>

}

// export interface RatePlanForm {
//     ratePlanName: string;
//     rideCostPerMile: number;
//     rideCostPerMinute: number;
//     driveCostPerMile: number;
//     driveCostPerMinute: number;
// }

// export interface RatePlanDto extends RatePlanForm {
//     ratePlanId: number;
// }

export interface LoginForm {
    email: string;
    phoneNumber: string
    password: string;
    keepLoggedIn?: boolean;
    apnToken?: string;
}

export interface AgencyAccountDto {
    agencyAccountId: string;
    agencyName: string | null;
    // agencyShortName?: string;
    // address?: string;
    clipperCode: string | null;
    // timeZone?: string;
    phoneNumber: string | null;
    // agencyFareUrl?: string;

    // ratePlanId: number;
    // ratePlan?: RatePlanDto;

    account?: AccountDto;

    agencyNodes?: Array<AgencyNodeDto>;
    fareAttributes?: Array<FareAttributeDto>;

    lastUpdatedDate: string;

    agencyLogo: string | null;

    isOutOfService: boolean;
    isGtfs: boolean;

    // nodeTemplates?: Array<NodeTemplateDto>;
}

// export interface AgencyAccountForm {
//     agencyName: string;
//     agencyShortName: string;
//     address: string;
//     clipperCode: string;
//     timeZone: string;
//     phoneNumber: string;
//     agencyFareUrl: string;
//     ratePlanId: number;
//     email?: string;
//     password?: string;
//     profilePicture?: string;
// }

export interface PatronAccountDto {
    patronAccountId: number;
    firstName: string | null;
    lastName: string | null;
    address: string | null;
    city: string | null;
    stateProvince: string | null;
    zipPostalCode: string | null;
    phoneNumber: string;
    // timeZone?: string;
    fareCategory: string;
    profilePicture: string | null;


    // ratePlanId: number;
    // ratePlan?: RatePlanDto;

    account?: AccountDto;

    riderTrips?: Array<RiderTripDto>;

    createdAt: string;

    currentBalance?: number;
    co2EmissionReduced?: number;
    transitMiles?: number;

    patronVehicles?: Array<PatronVehicleDto>;
}

export interface PatronVehicleDto {
    id: number;
    vehicleDescription: string | null;
    capacity: number;
    isActive: boolean;

    accountId: number;      // <-- updated
    account?: AccountDto;    // <-- updated
}

export interface PaymentInformationForm {
    creditCardNumber?: string;
    expiryDate?: string;
    cvv?: string;
    nameOnCard?: string;
    billingAddress?: string;
}

export interface PaymentInformationDto extends PaymentInformationForm {
    paymentInformationId: number;
    patronAccountId: number;
    creditCardNumber: string;
    expiryDate: string;
    cvv: string;
    nameOnCard: string;
    billingAddress: string;
    createdAt?: string;
    updatedAt?: string;
}

export interface SignupForm {
    firstName: string;
    lastName: string;
    email?: string;
    password?: string;
    phoneNumber: string;
    // countryCode?: string;
    address: string;
    city?: string;
    stateProvince?: string;
    zipPostalCode?: string;
    postalCode?: string;
    vehicleDescription?: string;
    capacity?: number;
    // ratePlanId?: number;
    profilePicture?: string | null;
    timeZone?: string;
    fareCategory?: string;
    apnToken?: string;
    paymentInformation?: PaymentInformationForm;
}

export interface TripResourceForm {
    resourceDescription: string;
    defCapacity: number;
    defMaxWait: number;

    accountId?: number;
}

export interface TripResourceDto extends TripResourceForm {
    tripResourceId: number;

    resourceAccount?: AccountDto;
}

// export interface TripTemplateForm {
//     description: string;
//     fixedTrip: boolean | string;
//     defCapacity: number;
//     defMaxWait: number;
//     gisRenderUsingRoad: boolean | string;
//     logo: string;
// }

// export interface TripTemplateDto extends TripTemplateForm {
//     tripTemplateId: number;
// }

// export interface SystemNodeToSystemNodeDto {
//     originNodeId: number;
//     destinationNodeId: number;
//     duration: number;
//     distance: number;
// }

// export interface NodeTypeDto {
//     nodeTypeId: number;
//     description?: string;
//     level?: number;
//     defRiderTransitTime?: number;
//     defDriverTransitTime?: number;
//     priority?: number
//     logo?: string;
// }

// export interface NodeTypeForm {
//     description: string;
//     level: number;
//     defRiderTransitTime: number;
//     defDriverTransitTime: number;
//     priority: number
//     logo: string;
// }

export interface AZ3StopForm {
    agencyNodeId: string;
    agencyNodeName: string;
    description?: string;
    latitude: number;
    longitude: number;
    agencyNodeType: string;
}

// export interface FilterForm {
//     status?: string | null;
//     fixedTrip?: boolean | null;
//     maxWait?: number | null;
//     capacity?: number | null;
//     departureTime: {
//         start: string | null; end: string | null;
//     };
// }

export interface TripPassengerDto {
    tripPassengerId: number;
    tripRank: number;

    tripNodeId: number;
    passengerNode?: TripNodeAssociatedTripDto;

    riderTripId: number
    passengerTrip?: RiderTripDto;
}

export interface SystemNodeDto {
    systemNodeId: string;
    // location?: string;
    // description?: string;
    // address?: string;
    // city?: string;
    // stateProvince?: string;
    // zipPostalCode?: string;
    latitude: number;
    longitude: number;
    // riderTransitTime?: number;
    // driverTransitTime?: number;
    n2nCalculated: boolean
    serviceCutOffStart: string | null;
    serviceCutOffEnd: string | null;
    // emailVerified?: boolean;
    // phoneNumberVerified?: boolean;
    // isLockedBySystem?: boolean;

    childAgencyNodes?: Array<AgencyNodeDto>;
    // nodeServices?: Array<NodeServiceDto>;
}

// export interface N2N {
//     n2nId: number;
//     distance: number;
//     duration: number;
//
//     originNodeId: number;
//     destinationNodeId: number;
//
//     originNode?: SystemNodeDto;
//     destinationNode?: SystemNodeDto
// }

export interface AgencyNodeDto {
    id: number; // Assuming 'id' is the primary key
    agencyNodeId: string; // Changed to string if it represents an identifier
    agencyNodeName: string | null;
    description: string | null;
    latitude: number;
    longitude: number;
    agencyNodeType: string;

    agencyAccountId: string;

    agencyParentNodeId: number | null;
    parentAgencyNode?: AgencyNodeDto;
    childAgencyNodes?: Array<AgencyNodeDto>;

    systemParentNodeId: string | null;
    parentSystemNode?: SystemNodeDto;

    zoneId: string | null;
    zone?: ZoneDto;

    // nodeServices?: Array<NodeServiceDto>;

    agencyNodeTripNodes?: Array<TripNodeDto>;
    isOutOfService: boolean;

    nodeTemplateId: string;
    nodeTemplate?: NodeTemplateDto;
}

// export interface TripNodeMappingDto {
//     mappingId: number;
//
//     tripNodeId: number;
//     tripNode: TripNodeDto;
//
//     agencyNodeId: number;
//     agencyTripNode: AgencyNodeDto;
// }

export interface CalendarServiceDto {
    serviceId: number;
    calendarServiceId: string;
    serviceDescription: string | null;

    calendarServiceDates: Array<CalendarServiceDateDto>;

    accountId: number;
    calendarServiceAccount?: AccountDto;

    // trips?: Array<TripDto>;
}

export interface CalendarServiceDateDto {
    calendarServiceDateId: number;
    serviceDate: string;

    serviceId: number;
    parentCalendarService?: CalendarServiceDto;
}

export interface RiderTripDto {
    riderTripId: number;
    departureTime: string;
    arrivalTime: string;
    status: string;
    dbmTag: string;
    timeFlexibility: number;

    patronId: number;
    patronAccount?: PatronAccountDto;

    originAddress: string;
    destinationAddress: string;

    riderOriginNode?: number | null;
    riderDestinationNode?: number | null;
    originSearchBasis?: string | null;
    destinationSearchBasis?: string | null;
    riderOriginAgencyNode?: AgencyNodeDto;
    riderDestinationAgencyNode?: AgencyNodeDto;

    departureDate: string;

    // Original times from search results (HH:mm:ss format)
    originalDepartureTime?: string | null;
    originalArrivalTime?: string | null;

    rideMetadata?: RideMetadataDto;

    tripPassengers?: Array<TripPassengerDto>;
}

export interface RideMetadataDto {
    rideMetadataId: number;
    riderTripId: number;
    fareData: {
        primary?: number;
        secondary?: number;
        tertiary?: number;
    };
    durationData: {
        preTransit?: number;
        transfer1?: number;
        transfer2?: number;
        postTransit?: number;
    };
    distanceData: {
        preTransit?: number;
        transfer1?: number;
        transfer2?: number;
        postTransit?: number;
    };
    originMode?: "drive" | "walk" | null;
    destinationMode?: "drive" | "walk" | null;
    startRideName?: string | null;
    endRideName?: string | null;
}


export interface RouteDto {
    id: number;
    routeId: string;
    routeLongName: string | null;
    routeShortName: string | null;
    routeDescription: string | null;
    routeColor: string | null;
    routeType: string;
    dbmTag: string | null;

    category: string | null;
    subCategory: string | null;
    runningWay: string | null;

    trips?: Array<TripDto>;

    accountId: number;
    routeAccount?: AccountDto;

    fareRules?: Array<FareRuleDto>;

    isOutOfService: boolean;
}

export interface TripDto {
    id: number;
    tripId: string;
    tripName: string | null;
    departureTime: string;
    capacity: number | null;
    maxWait: number | null;
    status: string;
    fixedTrip: boolean;
    departureFlexibility: number;

    headSign: string | null;
    direction: string | null;

    serviceId: number;
    calendarService?: CalendarServiceDto;
    // calendarServices?: Array<CalendarServiceDto>;

    shapeId: number | null;
    shape?: ShapeDto;

    routeId: number;
    route?: RouteDto;

    // tripTemplateId: number | null;
    // tripTemplateName?: TripTemplateDto;

    originNodeId: number;
    originNode?: AgencyNodeDto;

    destinationNodeId: number;
    destinationNode?: AgencyNodeDto;

    tripNodes?: Array<TripNodeDto>;
    // tripNodeMapping?: Array<TripNodeMappingDto>;
}

export interface TripAssociatedNodeDto extends TripDto {
    tripNodes?: Array<TripNodeAssociatedTripDto>;
}

export interface ShapePointDto {
    shapePointId: number;
    latitude: number;
    longitude: number;
    distanceTravelled: number | null;
    sequence: number;

    shapeId: number;
    parentShape?: ShapeDto
}

export interface ShapeDto {
    id: number;
    shapeId: string;

    accountId: number;
    account?: AccountDto;

    shapePoints?: Array<ShapePointDto>;
}

export interface TripNodeDto {
    tripNodeId: number;
    // outBoundDriverId: number | null;
    permutationId: number | null;

    delayedDestinationArrivalTime: string | null;
    arrivalTime: string | null;
    arrivalDay: number;

    delayedOriginDepartureTime: string | null;
    departureTime: string | null;
    departureDay: number;

    maxWait: number | null;

    rank: number;

    capacity: number | null;
    capacityUsed: number | null;

    cumDistance: number | null;
    cumTime: number | null;

    timeToDestination: number | null;
    stopPenalty: number | null;

    status: string;

    agencyNodeId: number;
    agencyNode?: AgencyNodeDto;

    // systemNodeId: string;
    // systemNode?: SystemNodeDto;

    tripId: number;

    // outBoundResourceId?: number;
    // tripResource?: TripResourceDto;

    tripNodePassengers: Array<TripPassengerDto>;

    // tripNodeMapping?: TripNodeMappingDto;

    // latitude?: number;
    // longitude?: number;
}

export interface TripNodeAssociatedTripDto extends TripNodeDto {
    trip?: TripAssociatedNodeDto;


}

// export interface NodeServiceDto {
//     nodeServiceId: number;
//     nodeServiceName: string;
//     logo?: string;
//
//     // agencyNodes?: Array<AgencyNodeDto>
// }

export interface ClassifiedTrip {
    classifiedTripLeg: ClassifiedTripLeg;

    originNodeWalkDuration?: number;
    destinationNodeWalkDuration?: number;
    originNodeWalkDistance?: number;
    destinationNodeWalkDistance?: number;

    riderOriginAgencyNode: number;
    riderDestinationAgencyNode: number;

    originDestinationPairSelected: number;
    offerPreTransitRideOnDemand?: boolean;
    offerPostTransitRideOnDemand?: boolean;
    searchDepthCode?: string;

    // Generated during advanced filtering (matches the CSV column "TripKey")
    tripKey?: string;
    originalDepartureTime?: string;
    originalArrivalTime?: string;
    /** RAPTOR transit legs in order (for map geometry). */
    raptorTransitLegs?: Array<{
        from_stop_id: string;
        to_stop_id: string;
        shape_id?: string;
        type?: string;
    }>;
}

export interface ClassifiedTripLeg {
    confirmedDepartureDate: string;
    tripOriginalDate: string;
    timeQuality?: number;
    // distanceQuality?: number;
    // overallQuality?: number;

    classification: TripClassification;
    driverTrip: TripAssociatedNodeDto;
    intersectingTrip?: ClassifiedTripLeg;

    // riderCumulativeDistance?: number;
    riderCumulativeDuration?: number;

    riderOriginRank: number;
    riderDestinationRank: number;

    // tripOriginDepartureTime?: string;
    // tripDestinationArrivalTime?: string;

    // driverTripDirectDistance?: number;
    // driverTripDirectDuration?: number;

    // driverTripDistance?: number;
    // driverTripDuration?: number;

    transferWaitTime: number;
    transferWalkDuration?: number;
    transferWalkDistance?: number;

    combination?: number;

    adjustedDepartureArrivalDateTimes?: string[];

    addedDelay?: number;
}

// export interface SearchMeta {
//     originCoordinates: Coordinate;
//     destinationCoordinates: Coordinate;
//     timeFlexibility: number;
//     departureTime: string;
// }

export interface TripOption {
    primary?: TripDetail;
    secondary?: TripDetail;
    tertiary?: TripDetail;
    /** Additional transit legs beyond tertiary (leg3, leg4, …). */
    [legKey: `leg${number}`]: TripDetail | undefined;
    /** All transit legs in order — preferred for RAPTOR multi-transfer display. */
    transitLegs?: TripDetail[];
    /** Walk/drive time (minutes) between consecutive transit legs. */
    transferWalkDurations?: number[];
    /** RAPTOR legs for map geometry fallback. */
    raptorTransitLegs?: Array<{
        from_stop_id: string;
        to_stop_id: string;
        shape_id?: string;
        type?: string;
    }>;
    // renderDriverTrip?: boolean; // In the web version, we can see complete driver trip and only rider trip.
    // In case if we have to render a driver trip, we make this true.
    // In case it is false, it will only render rider trips.
    // riderTripId?: number;  // this is for rider trip matching algo if provided set riderTrip to request
    timeQuality?: number;

    riderOriginNode?: number | null;
    riderDestinationNode?: number | null;
    riderOriginCoordinates?: Coordinate | null;
    riderDestinationCoordinates?: Coordinate | null;
    riderOriginAddress?: string | null;
    riderDestinationAddress?: string | null;
    originSearchBasis?: string;
    destinationSearchBasis?: string;
    searchDepthCode?: string;
    offerPreTransitRideOnDemand?: boolean;
    offerPostTransitRideOnDemand?: boolean;
    originMode?: "drive" | "walk" | null;
    destinationMode?: "drive" | "walk" | null;

    tripStartNodeConfirmedDate?: string;
    tripEndNodeConfirmedDateTime?: string;
    tripStartNodeConfirmedDepartureDateTime?: string;
    durationData?: {
        preTransit?: number | null;
        transfer1?: number | null;
        transfer2?: number | null;
        postTransit?: number | null;
    };
    distanceData?: {
        preTransit?: number | null;
        transfer1?: number | null;
        transfer2?: number | null;
        postTransit?: number | null;
    };

    // Walk information (in minutes for duration, in km for distance)
    riderToTripOriginDuration?: number | null;
    riderToTripOriginDistance?: number | null;
    riderToTripDestinationDuration?: number | null;
    riderToTripDestinationDistance?: number | null;
    firstTransferWalkDuration?: number | null;
    firstTransferWalkDistance?: number | null;
    secondTransferWalkDuration?: number | null;
    secondTransferWalkDistance?: number | null;

    // Ride-on-demand provider names from search response
    startRideServiceName?: string | null;
    endRideServiceName?: string | null;

    // Ride-on-demand provider names from scheduled trips
    startRideName?: string | null;
    endRideName?: string | null;
    originalDepartureTime?: string;
    originalArrivalTime?: string;
}

export interface TripDetail {
    az3TripId: number;
    tripName?: string;

    originNode: number;
    originRank?: number;
    originDescription?: string;
    originLocation?: string;
    originNodeLogoId?: number;
    originDepartureTime?: string;

    destinationNode: number;
    destinationRank?: number;
    destinationDescription?: string;
    destinationLocation?: string;
    destinationNodeLogoId?: number;
    destinationArrivalTime?: string;

    duration?: number;
    distanceRatio?: number;

    timeRatio?: number;

    // logoId?: number;

    accountId?: number;
    logo?: string;

    originServiceLogos?: Array<number>;
    destinationServiceLogos?: Array<number>;

    shapeId?: number;
    fixedTrip: boolean;

    addedDelay?: number;

    confirmedDepartureDate?: string;
    originalDate?: string;

    routeId?: string;
    direction?: string;

    fare?: number;
    calculatedFare?: number | null;

    vehicleDescription?: string;
    vehicleCapacity?: number;
    tripNodes?: Array<TripNodeAssociatedTripDto>;
    transferWalkDuration?: number;
    /** RAPTOR stop/shape metadata for map display. */
    raptorFromStopId?: string;
    raptorToStopId?: string;
    raptorShapeId?: string;
}

export interface CalculatedTrip {
    // confirmedDepartureDate: string;
    tripStartNodeConfirmedDate: string;
    timeQuality: number;
    // distanceQuality: number;
    // overallQuality: number;

    tripCumulativeDuration: number;
    tripCumulativeDistance: number;

    riderTripDirectDistance: number;
    riderTripDirectDuration: number;

    primary?: calculatedTripDetail;
    secondary?: calculatedTripDetail;
    tertiary?: calculatedTripDetail;

    tripOption?: TripOption;

    combination: number;
    searchDepthCode?: string;

    offerPreTransitRideOnDemand: boolean;
    offerPostTransitRideOnDemand: boolean;

    riderToTripOriginDistance: number;
    riderToTripDestinationDistance: number;

    riderToTripOriginDuration: number;
    riderToTripDestinationDuration: number;

    riderOriginAgencyNode: number;
    riderDestinationAgencyNode: number;

    originDestinationPairSelected: number;

    originSearchBasis?: "Address" | "AgencyNode" | string;
    destinationSearchBasis?: "Address" | "AgencyNode" | string;

    // Generated during advanced filtering (matches the CSV column "TripKey")
    tripKey?: string;
    originalDepartureTime?: string;
    originalArrivalTime?: string;
}

// enum OptionType {
//     "Direct/Carpool", "1-Stop/Transit", "2-Stop/Transit"
// }

// interface IOSTripLegDetail {
//     az3TripId: number;
//
//     originNodeId: number;
//     destinationNodeId: number;
//
//     originRank: number;
//     destinationRank: number;
//
//     tripDuration: number;
//     durationRatio: number;
//
//     originDepartureTime: string;
//     destinationArrivalTime: string;
//
//     originDescription: string;
//     destinationDescription: string;
//
//     accountId: number;
//
//     fixedTrip: boolean;
//
//     shapeId?: number;
// }

// interface IOSTrip {
//     primary?: IOSTripLegDetail;
//     secondary?: IOSTripLegDetail;
//     tertiary?: IOSTripLegDetail;
// }

// export interface IOSTripOption {
//     optionType: OptionType;
//     initialDepartureTime?: string;
//     finalArrivalTime?: string;
//     price?: number;
//
//     totalTripDurationRatio: number;
//
//     trip: IOSTrip;
// }

export interface IOSTripOption {
    optionType: number;
    totalTripDurationRatio: number;
    trip: Record<string, any>;
    uniqueId: string;
    tripStartNodeConfirmedDate?: string;
    tripEndNodeConfirmedDateTime?: string;
    searchDepthCode?: string;
    originDestinationPairSelected?: number;
    offerPreTransitRideOnDemand?: boolean;
    offerPostTransitRideOnDemand?: boolean;
    originMode?: "drive" | "walk" | null;
    destinationMode?: "drive" | "walk" | null;
    riderOriginAgencyNode?: number;
    riderDestinationAgencyNode?: number;
    riderToTripOriginDistance?: number;
    riderToTripDestinationDistance?: number;
    riderToTripOriginDuration?: number;
    riderToTripDestinationDuration?: number;
    initialDepartureTime?: string;
    finalArrivalTime?: string;
    calculatedFare?: number;
    confirmedDepartureDate?: string;
    price?: number;
    startRideServiceName?: string | null;
    endRideServiceName?: string | null;
    startRideName?: string | null;
    endRideName?: string | null;
    originalDepartureTime?: string;
    originalArrivalTime?: string;
    riderOriginAddress?: string | null;
    riderDestinationAddress?: string | null;
    originSearchBasis?: "Address" | "AgencyNode" | string;
    destinationSearchBasis?: "Address" | "AgencyNode" | string;
    // Rank of this option when all options are sorted by each criterion (0 = best).
    // The array is delivered sorted by departureTimeRank by default.
    departureTimeRank?: number;
    arrivalTimeRank?: number;
    travelTimeRank?: number;
}

export interface NodeTemplateDto {
    nodeTemplateId: string;
    // agencyNodeType: string;
    description: string | null;
    riderTransitTime: number | null;
    driverTransitTime: number | null;
    priority: number | null;

    // agencyAccountId: string;
    // agencyAccount?: AgencyAccountDto;

    agencyNodes?: Array<AgencyNodeDto>;
}


export interface NodeTemplateForm {
    // agencyNodeType: string;
    description?: string;
    riderTransitTime: number;
    driverTransitTime: number;
    priority: number;
}

export interface calculatedTripDetail {
    az3TripId: number;
    tripId: string;

    tripName: string;

    accountId: number;
    agencyAccountId: string;
    patronAgencyAccountId: number;

    routeId: string;
    routeLongName: string;
    routeShortName: string;
    tripDirection: string;

    originNodeId: number;
    originNodeDescription: string;
    originNodeLocation?: string;
    originRank?: number;

    destinationNodeId: number;
    destinationNodeDescription: string;
    destinationNodeLocation?: string;
    destinationRank?: number;

    originDepartureTime: string | null;
    destinationArrivalTime: string | null;
    adjustedDepartureArrivalDateTimes?: string[];

    tripDuration: number;
    // tripDistance: number;

    driverTripDirectDistance?: number;
    driverTripDirectDuration?: number;

    driverTripDistance?: number;
    driverTripDuration?: number;

    tripNodes: Array<TripNodeAssociatedTripDto>;

    transferWaitTime: number;
    transferWalkDuration?: number;
    transferWalkDistance?: number;

    shapeId?: number;

    calculatedFare: number | null | undefined;

    addedDelay?: number; // Delay in seconds for flexible routes
    fixedTrip: boolean;

    confirmedDepartureDate: string;
    originalDate: string;

}

// export interface QualityMetrics {
//     directRouteDuration: number | null;
//     directRouteDistance: number | null;
//     primaryRouteDuration: number | null;
//     primaryRouteDistance: number | null;
//     secondaryRouteDuration: number | null;
//     secondaryRouteDistance: number | null;
//     tertiaryRouteDuration: number | null;
//     tertiaryRouteDistance: number | null;
//     routeQualityRatio: number | null;
//     status: string | null
// }

export interface OsrmCoordinates {
    primary: Array<[number, number]>;
    secondary: Array<[number, number]>;
    tertiary: Array<[number, number]>;

    primaryToSecondaryWalk?: Array<[number, number]>;
    secondaryToTertiaryWalk?: Array<[number, number]>;

    /** N transit leg polylines (supports >3 legs). */
    transitLegs?: Array<Array<[number, number]>>;
    /** Walk lines between consecutive transit legs. */
    transferWalks?: Array<Array<[number, number]>>;

    riderOriginWalk?: Array<[number, number]>;
    riderDestinationWalk?: Array<[number, number]>;
}

export interface ZoneDto {
    zoneId: string;
    zoneName: string | null;

    originZoneFareRules?: Array<FareRuleDto>;
    destinationZoneFareRules?: Array<FareRuleDto>;
    fareClassZoneFareRules?: Array<FareRuleDto>;

    agencyNodes?: Array<AgencyNodeDto>;

    accountId: number;
    zoneAccount?: AccountDto;
}

export interface FareRuleDto {
    fareRuleId: number;

    fareId: string;
    fareAttribute?: FareAttributeDto;

    routeId: number | null;
    route?: RouteDto;

    originZoneId: string | null;
    originZone?: ZoneDto;

    destinationZoneId: string | null;
    destinationZone: ZoneDto;

    containsId: string | null;
    containsZone?: ZoneDto;
}

export interface FareAttributeDto {
    fareId: string;
    price: number;
    currencyType: string;
    paymentMethod: string
    transfersAllowed: string
    transferDuration: number | null;

    agencyAccountId: string;
    agencyAccount?: AgencyAccountDto;

    fareRules?: Array<FareRuleDto>;

    fareCategories?: Array<FareRiderCategoryDto>;
}

export interface FareRiderCategoryDto {
    fareCategoryId: number;
    riderCategoryId: string;
    riderCategoryDescription: string;
    price: number;

    fareId: string;
    fareAttribute?: FareAttributeDto;
}

export interface PatronMappingAgencyRiderCategoryDto {
    patronMappingCategoryId: number;
    patronFareCategory: string;
    riderCategoryId: string;

    agencyAccountId: string;
    agencyAccount?: AgencyAccountDto;
}

// export interface GTFSFileLastUpdateDto {
//     id: number;
//     lastUpdatedDate: string;
//     fileName: string;
//
//     agencyAccountId: string;
//     agencyAccount?: AgencyAccountDto
//
// }

export interface UserInvitationDto {
    invitationId: string;
    inviteePhone: string;
    inviteeEmail: string | null;
    status: string;

    sentSmsSid: string | null;

    accountId: number | null;
    createdAccount?: AccountDto;
}

export interface SavedAddressDto {
    addressId: number;
    patronId: number;
    patronAccount?: PatronAccountDto;
    originAddress: string;
    destinationAddress: string;
    createdAt?: string;
}

export interface MetricClassifiedTrip {
    classifiedTrips: Array<ClassifiedTrip>
    riderTripDirectDuration: number
    riderTripDirectDistance: number
    originNode: AgencyNodeDto
    destinationNode: AgencyNodeDto
    auxiliaryOriginStationNode: AgencyNodeDto | null
    auxiliaryDestinationStationNode: AgencyNodeDto | null
    auxiliaryOriginHubNode: AgencyNodeDto | null
    auxiliaryDestinationHubNode: AgencyNodeDto | null
    nodeSearchTime: number
    graphSearchTime: number
    dbTime: number
    outputLog: string
    filteringCsvFileName?: string | null
    filterStageSummary?: {
        total: number
        accepted: number
        rejectedP1: number
        rejectedP2: number
        rejectedP3: number
        rejectedP4: number
        rejectedP5: number
        rejectedP6: number
        rejectedP7: number
        rejectedP8: number
    }
    searchDepthExecutionSummary?: {
        totalCombinedBeforeFiltering: number
        directFound: number
        oneTransferFound: number
        twoTransferFound: number
    }
}