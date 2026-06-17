import {v7} from "uuid";
import * as crypto from 'crypto';
import {OperationType} from "../interface.utility";

export class Agency {
    public agencyId: string;
    public agencyName: string;
    public timeZone: string;
    public phoneNumber: string;

    public accountId: number;

    public emailAddress: string;
    public password: string | undefined;
    // public profilePicture: string | null;
    public agencyLogo: string | null;

    public roleId: number;

    public routes: Array<Route>;
    public fareAttributes: Array<FareAttribute>;
    public fareRules: Array<FareRule>;
    public calendarServices: Array<CalendarService>;
    public agencyNodes: Array<AgencyNode>;
    public zones: Array<Zone>;
    public shapes: Array<Shape>;

    public lastUpdatedDate: string | null;
    public syncOperationType: OperationType;
    public isGTFS: boolean;

    constructor(agencyId: string, agencyName: string, timeZone: string, phoneNumber: string,
                emailAddress: string, roleId: number, password: string, lastUpdatedDate: string | null, syncOperationType: OperationType = OperationType.Ignore) {
        this.agencyId = agencyId;
        this.agencyName = agencyName;
        this.timeZone = timeZone;
        this.phoneNumber = phoneNumber;
        this.routes = [];
        this.fareAttributes = [];
        this.calendarServices = [];
        this.agencyNodes = [];
        this.zones = [];
        this.accountId = NaN;
        this.emailAddress = emailAddress;
        this.lastUpdatedDate = lastUpdatedDate
        this.agencyLogo = null;
        this.roleId = roleId;
        this.password = password;
        this.shapes = [];
        this.fareRules = [];

        this.isGTFS = true;

        this.syncOperationType = syncOperationType;
    }

    public addRoute(route: Route) {
        this.routes.push(route);
    }

    public addFareRule(fareRule: FareRule) {
        this.fareRules.push(fareRule);
    }

    public addFareAttribute(fareAttribute: FareAttribute) {
        this.fareAttributes.push(fareAttribute);
    }

    public addCalendarService(calendarService: CalendarService) {
        this.calendarServices.push(calendarService);
    }

    public addAgencyNode(agencyNode: AgencyNode) {
        this.agencyNodes.push(agencyNode);
    }

    public addShapes(shape: Shape) {
        this.shapes.push(shape);
    }

    public addZone(zone: Zone) {
        this.zones.push(zone);
    }

    public generateHash(): string {
        const dataToHash = {
            agencyName: this.agencyName,
            // timeZone: this.timeZone,
            phoneNumber: this.phoneNumber,
            // emailAddress: this.emailAddress,  // I think email shouldn't be included
        };
        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }

}

export class Route {
    public id: number;
    public routeId: string;
    public routeShortName: string | null;
    public routeLongName: string | null;
    public routeType: string;
    public routeColor: string | null;
    public routeDescription: string | null;
    public category: string | null;
    public subcategory: string | null;
    public runningWay: string | null;
    public dbmTag: string | null;
    public trips: Array<Trip>;
    public syncOperationType: OperationType;

    constructor(routeId: string, routeShortName: string | null, routeLongName: string | null, routeType: string,
                routeColor: string | null, routeDescription: string | null, category: string | null,
                subcategory: string | null, runningWay: string | null, dbmTag: string | null, id: number = NaN,
                syncOperationType: OperationType = OperationType.Ignore) {
        this.id = id;
        this.routeId = routeId;
        this.routeShortName = routeShortName;
        this.routeLongName = routeLongName;
        this.routeType = routeType;
        this.routeColor = routeColor;
        this.routeDescription = routeDescription;
        this.category = category;
        this.subcategory = subcategory;
        this.runningWay = runningWay;
        this.dbmTag = dbmTag;
        this.trips = [];
        this.syncOperationType = syncOperationType;
    }

    public addTrip(trip: Trip) {
        this.trips.push(trip);
    }

    public generateHash(): string {
        const dataToHash = {
            routeShortName: this.routeShortName,
            routeLongName: this.routeLongName,
            routeType: this.routeType,
            routeColor: this.routeColor,
            routeDescription: this.routeDescription,
            category: this.category,
            subcategory: this.subcategory,
            runningWay: this.runningWay,
        };

        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }

}

export class Trip {
    public id: number;
    public tripId: string;
    public tripName: string | null;
    public departureTime: string | null;
    public capacity: number | null;
    public maxWait: number | null;
    public status: string;
    public fixedTrip: boolean;
    public departureFlexibility: number | null;
    public headSign: string | null;
    public direction: string | null;
    public tripNodes: Array<TripNode>;
    public shapeId: string | number | null;
    public calendarServiceId: string | null;

    public routeId: string | number | null;
    public route: Route | null;
    // public tripTemplateId: number | null;

    public originNodeId: number | string | null;
    public originNode: AgencyNode | null;

    public destinationNodeId: number | string | null;
    public destinationNode: AgencyNode | null;

    public shape: Shape | null;
    public calendarService: CalendarService | null;

    public syncOperationType: OperationType;


    constructor(tripId: string, tripName: string | null, departureTime: string | null, capacity: number | null, maxWait: number | null,
                status: string, fixedTrip: boolean, departureFlexibility: number | null, headSign: string | null,
                direction: string | null, shapeId: string | number | null, calendarServiceId: string | null,
                routeId: string | number | null,
                // tripTemplateId: number | null,
                originNodeId: number | string | null,
                destinationNodeId: number | string | null, id: number = NaN, route: Route | null = null,
                shape: Shape | null = null, calendarService: CalendarService | null = null,
                syncOperationType: OperationType = OperationType.Ignore, originNode: AgencyNode | null = null,
                destinationNode: AgencyNode | null = null
    ) {
        this.id = id;
        this.tripId = tripId;
        this.tripName = tripName;
        this.departureTime = departureTime;
        this.capacity = capacity;
        this.maxWait = maxWait;
        this.status = status;
        this.fixedTrip = fixedTrip;
        this.departureFlexibility = departureFlexibility;
        this.headSign = headSign;
        this.direction = direction;
        this.tripNodes = [];
        this.shapeId = shapeId;
        this.calendarServiceId = calendarServiceId;
        this.routeId = routeId;
        // this.tripTemplateId = tripTemplateId;

        this.originNodeId = originNodeId;
        this.originNode = originNode;

        this.destinationNodeId = destinationNodeId;
        this.destinationNode = destinationNode;

        this.shape = shape;
        this.calendarService = calendarService;

        this.route = route;

        this.syncOperationType = syncOperationType;
    }

    public addTripNode(tripNode: TripNode) {
        this.tripNodes.push(tripNode);
    }

    public addShape(shape: Shape) {
        this.shape = shape
    }

    public addCalendarService(cs: CalendarService) {
        this.calendarService = cs
    }

    public addOriginNode(originNode: AgencyNode) {
        this.originNode = originNode
    }

    public addDestinationNode(destinationNode: AgencyNode) {
        this.destinationNode = destinationNode
    }

    public generateHash(isGTFS: boolean = false): string {
        const dataToHash = {
            tripName: this.tripName,
            departureTime: this.departureTime,
            headSign: this.headSign,
            direction: this.direction,
            shapeId: !isGTFS ? this.shape?.shapeId ?? null : this.shapeId,
            calendarServiceId: !isGTFS ? this.calendarService?.calendarServiceId ?? null : this.calendarServiceId,
            // routeId: this.routeId, // Don't know whether to compare it or not

            // originNodeId: this.originNodeId, // Why not populated yet
            originNodeId: !isGTFS ? this.originNode?.agencyNodeId ?? null : this.originNodeId,

            // destinationNodeId: this.destinationNodeId, // Why not populated yet
            destinationNodeId: !isGTFS ? this.destinationNode?.agencyNodeId ?? null : this.destinationNodeId,

        };
        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }
}

export class TripNode {
    public tripNodeId: number;
    public permutationId: number | null;

    public originalArrivalTime?: number | null;
    public arrivalTime: string | null;
    public arrivalDay: number | null

    public originalDepartureTime?: number | null;
    public departureTime: string | null;
    public departureDay: number | null;

    public maxWait: number | null;
    public rank: number;
    public capacity: number | null;
    public capacityUsed: number | null;
    public cumDistance: number | null;
    public cumTime: number | null;
    public status: string;

    public agencyNodeId: string | null | number;
    public agencyNode: AgencyNode | null;

    // public outbResourceId: number | null;

    public syncOperationType: OperationType;

    public tripId: number | string;
    public trip: Trip | null;


    constructor(permutationId: number | null, arrivalTime: string | null, departureTime: string | null,
                maxWait: number | null, rank: number, capacity: number | null, capacityUsed: number | null,
                cumDistance: number | null, cumTime: number | null, status: string, agencyNodeId: string | null | number,
                // outbResourceId: number | null,
                agencyNode: AgencyNode | null, arrivalDay: number | null,
                departureDay: number | null, tripNodeId: number = NaN, tripId: number | string,
                trip: Trip | null = null, syncOperationType: OperationType = OperationType.Ignore, originalArrivalTime: number | null = null, originalDepartureTime: number | null = null
    ) {
        this.tripNodeId = tripNodeId;
        this.permutationId = permutationId;
        this.arrivalTime = arrivalTime;
        this.departureTime = departureTime;
        this.maxWait = maxWait;
        this.rank = rank;
        this.capacity = capacity;
        this.capacityUsed = capacityUsed;
        this.cumDistance = cumDistance;
        this.cumTime = cumTime;
        this.status = status;
        this.agencyNodeId = agencyNodeId;
        // this.outbResourceId = outbResourceId;
        this.agencyNode = agencyNode;
        this.arrivalDay = arrivalDay;
        this.departureDay = departureDay;

        this.tripId = tripId;
        this.trip = trip;

        this.originalArrivalTime = originalArrivalTime;
        this.originalDepartureTime = originalDepartureTime;

        this.syncOperationType = syncOperationType;
    }

    public generateHash(isGTFS: boolean = false): string {
        const dataToHash = {
            arrivalTime: this.arrivalTime,
            departureTime: this.departureTime,
            cumDistance: this.cumDistance ? Math.trunc(this.cumDistance) : this.cumDistance,
            status: this.status,
            agencyNodeId: !isGTFS ? this.agencyNode?.agencyNodeId ?? null : this.agencyNodeId,
            arrivalDay: this.arrivalDay,
            departureDay: this.departureDay,
        };
        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }
}

export class CalendarService {
    public serviceId: number;
    public calendarServiceId: string;
    public serviceDescription: string | null;
    public calendarServiceDates: Array<CalendarServiceDate>;
    public syncOperationType: OperationType;

    constructor(calendarServiceId: string, serviceDescription: string | null,
                syncOperationType: OperationType = OperationType.Ignore, serviceId: number = NaN
    ) {
        this.serviceId = serviceId;
        this.calendarServiceId = calendarServiceId;
        this.serviceDescription = serviceDescription;
        this.calendarServiceDates = [];
        this.syncOperationType = syncOperationType;
    }

    public addCalendarServiceDate(calendarServiceDate: CalendarServiceDate) {
        this.calendarServiceDates.push(calendarServiceDate);
    }

    public generateHash(): string {
        const dataToHash = {
            serviceDescription: this.serviceDescription,

        };

        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }
}

export class CalendarServiceDate {
    public calendarServiceDateId: number;
    public serviceDate: string;

    public calendarServiceId: string;
    public calendarService: CalendarService | null;

    public syncOperationType: OperationType

    constructor(serviceDate: string, calendarServiceDateId: number = NaN,
                calendarServiceId: string,
                calendarService: CalendarService | null = null, syncOperationType: OperationType = OperationType.Ignore
    ) {
        this.calendarServiceDateId = calendarServiceDateId
        this.serviceDate = serviceDate;

        this.calendarService = calendarService;
        this.calendarServiceId = calendarServiceId;

        this.syncOperationType = syncOperationType;
    }

    public generateHash(): string {
        const dataToHash = {
            serviceDate: this.serviceDate,
        };
        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }
}

export class Shape {
    public id: number;
    public shapeId: string;
    public shapePoints: Array<ShapePoint>;

    public syncOperationType: OperationType;

    constructor(shapeId: string, id: number = NaN, syncOperationType: OperationType = OperationType.Ignore) {
        this.id = id;
        this.shapeId = shapeId;
        this.shapePoints = [];
        this.syncOperationType = syncOperationType;
    }

    public addShapePoint(shapePoint: ShapePoint) {
        this.shapePoints.push(shapePoint);
    }

    public generateHashShapePoint(): string {
        this.shapePoints.sort((a, b) => a.sequence - b.sequence)

        return crypto.createHash('sha256')
            .update(JSON.stringify(this.shapePoints.map(shapePoint => ({
                latitude: shapePoint.latitude,
                longitude: shapePoint.longitude,
                sequence: shapePoint.sequence,
                distanceTravelled: shapePoint.distanceTravelled,
                shapeId: shapePoint.shapeId

            }))))
            .digest('hex');
    }
}

export class ShapePoint {
    public shapePointId: number;
    public latitude: number;
    public longitude: number;
    public sequence: number;
    public distanceTravelled: number | null;

    public shapeId: string | number | null;
    public shape: Shape | null;

    public syncOperationType: OperationType

    constructor(latitude: number, longitude: number, sequence: number, distanceTravelled: number | null = null,
                shapePointId: number = NaN, syncOperationType: OperationType = OperationType.Ignore,
                shapeId: null | number | string = null, shape: Shape | null = null
    ) {
        this.shapePointId = shapePointId;
        this.latitude = latitude;
        this.longitude = longitude;
        this.sequence = sequence;
        this.distanceTravelled = distanceTravelled;
        this.syncOperationType = syncOperationType;
        this.shapeId = shapeId;
        this.shape = shape;
    }
}

export class FareAttribute {
    public fareId: string;
    public price: number;
    public currencyType: string;
    public paymentMethod: string;
    public transfersAllowed: string;
    public transferDuration: number | null;
    public fareRiderCategories: Array<FareRiderCategory>;

    public syncOperationType: OperationType

    constructor(fareId: string = "", price: number, currencyType: string, paymentMethod: string,
                transfersAllowed: string, transferDuration: number | null,
                syncOperationType: OperationType = OperationType.Ignore
    ) {
        this.fareId = fareId;
        this.price = price;
        this.currencyType = currencyType;
        this.paymentMethod = paymentMethod;
        this.transfersAllowed = transfersAllowed;
        this.transferDuration = transferDuration;
        this.fareRiderCategories = [];
        this.syncOperationType = syncOperationType;
    }

    public addFareRiderCategory(fareRiderCategory: FareRiderCategory) {
        this.fareRiderCategories.push(fareRiderCategory);
    }

    public generateHash(): string {
        const dataToHash = {
            currencyType: this.currencyType,
            price: this.price,
            paymentMethod: this.paymentMethod,
            transfersAllowed: this.transfersAllowed,
            transferDuration: this.transferDuration,


        };
        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }

}

export class FareRiderCategory {
    public fareCategoryId: number;
    public riderCategoryId: string;
    public riderCategoryDescription: string;
    public price: number;

    public fareId: string

    public syncOperationType: OperationType

    constructor(riderCategoryId: string, riderCategoryDescription: string, price: number,
                fareId: string, fareCategoryId: number = NaN, syncOperationType: OperationType = OperationType.Ignore
    ) {
        this.fareCategoryId = fareCategoryId;
        this.riderCategoryDescription = riderCategoryDescription;
        this.price = price;
        this.riderCategoryId = riderCategoryId;

        this.fareId = fareId

        this.syncOperationType = syncOperationType;
    }

    public generateHash(): string {
        const dataToHash = {
            riderCategoryDescription: this.riderCategoryDescription,
            price: this.price,
        };
        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }
}

export class FareRule {
    public fareRuleId: number;
    public fareId: string;
    public routeId: string | number | null;
    public originZoneId: string | null;
    public destinationZoneId: string | null;
    public containsId: string | null;
    public route: Route | null;

    public syncOperationType: OperationType

    constructor(fareId: string, routeId: string | number | null, originZoneId: string | null,
                destinationZoneId: string | null, containsId: string | null, fareRuleId: number = NaN,
                syncOperationType: OperationType = OperationType.Ignore, route: Route | null = null
    ) {
        this.fareRuleId = fareRuleId;
        this.fareId = fareId;
        this.routeId = routeId;
        this.originZoneId = originZoneId;
        this.destinationZoneId = destinationZoneId;
        this.containsId = containsId;
        this.route = route

        this.syncOperationType = syncOperationType;
    }

    public addRoute(route: Route) {
        this.route = route;
    }
}

export class AgencyNode {
    id: number;
    public agencyNodeId: string;
    public agencyNodeName: string | null;
    public description: string | null;
    public latitude: number;
    public longitude: number;
    public agencyNodeType: string;
    public riderTransitTime: number | null;

    public agencyParentNodeId: string | null | number;
    public agencyParentNode: AgencyNode | null;

    public systemParentNodeId: string | null;
    public systemParentNode: SystemNode | null;

    public zoneId: string | null;

    public syncOperationType: OperationType;

    constructor(agencyNodeId: string, agencyNodeName: string | null, description: string, latitude: number,
                longitude: number, agencyNodeType: string, agencyParentNodeId: number | null,
                systemParentNodeId: string | null, zoneId: string | null, id: number = NaN,
                syncOperationType: OperationType = OperationType.Ignore
    ) {
        this.id = id;
        this.agencyNodeId = agencyNodeId;
        this.agencyNodeName = agencyNodeName;
        this.description = description;
        this.latitude = latitude;
        this.longitude = longitude;
        this.agencyNodeType = agencyNodeType;
        this.riderTransitTime = null;
        this.agencyParentNodeId = agencyParentNodeId;
        this.systemParentNodeId = systemParentNodeId;
        this.zoneId = zoneId;
        this.systemParentNode = null;
        this.agencyParentNode = null;
        this.syncOperationType = syncOperationType;
    }

    public generateHash(isGTFS: boolean = false): string {
        const dataToHash = {
            agencyNodeName: this.agencyNodeName,
            description: this.description,
            latitude: this.latitude,
            longitude: this.longitude,
            agencyNodeType: this.agencyNodeType,
            agencyParentNodeId: !isGTFS ? this.agencyParentNode?.agencyNodeId ?? null : this.agencyParentNodeId,
            zoneId: this.zoneId,
        };
        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }

    // private assignSystemParentNode(systemParentNode: SystemNode) {
    //     this.systemParentNode = systemParentNode;
    // }
}

export class SystemNode {
    public systemNodeId: string;
    public latitude: number | null;
    public longitude: number | null;
    public agencyNodes: Array<AgencyNode>;
    public syncOperationType: OperationType;

    constructor(latitude: number | null, longitude: number | null, systemNodeId: string = v7(),
                syncOperationType: OperationType = OperationType.Ignore
    ) {
        this.systemNodeId = systemNodeId;
        this.latitude = latitude;
        this.longitude = longitude;
        this.agencyNodes = [];
        this.syncOperationType = syncOperationType;
    }

    public associateAgencyNodeToSystemNode(agencyNode: AgencyNode) {
        this.agencyNodes.push(agencyNode);
    }
}

export class Zone {
    public zoneId: string;
    public zoneName: string | null;

    public syncOperationType: OperationType;

    constructor(zoneId: string, zoneName: string | null, syncOperationType: OperationType = OperationType.Ignore) {
        this.zoneId = zoneId;
        this.zoneName = zoneName;
        this.syncOperationType = syncOperationType;
    }

    public generateHash(): string {
        const dataToHash = {
            zoneName: this.zoneName
        };
        return crypto.createHash('sha256')
            .update(JSON.stringify(dataToHash))
            .digest('hex');
    }
}
