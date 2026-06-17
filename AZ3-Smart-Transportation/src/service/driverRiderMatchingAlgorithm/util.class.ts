import {TripAssociatedNodeDto, TripClassification} from "../../util/interface.utility";

export class ClassifiedRoute {
    public classification: TripClassification;
    public driverRoute: TripAssociatedNodeDto;
    public intersectingRoutes: Array<ClassifiedRoute>;
    public riderOriginRank: number;
    public riderDestinationRank: number;
    // public riderCumulativeDistance: number;
    // public riderCumulativeDuration: number;
    public driverRouteDirectDistance: number;
    public driverRouteDirectDuration: number;

    constructor(driverRoute: TripAssociatedNodeDto, classification: TripClassification,
                riderOriginRank: number = Infinity, riderDestinationRank: number = Infinity, driverRouteDirectDistance: number = Infinity,
                driverRouteDirectDuration: number = Infinity) {
        // this.riderCumulativeDistance = Infinity;
        // this.riderCumulativeDuration = Infinity;
        this.driverRouteDirectDistance = driverRouteDirectDistance;
        this.driverRouteDirectDuration = driverRouteDirectDuration;

        this.riderOriginRank = riderOriginRank;
        this.riderDestinationRank = riderDestinationRank;
        this.classification = classification;
        this.driverRoute = driverRoute;
        this.intersectingRoutes = [];
    }
}