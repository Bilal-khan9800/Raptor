import {Request, Response, Router} from "express";
import {MapController} from "../controller/map.controller";
import {TripController} from "../controller/trip.controller";
import {TripOption} from "../util/interface.utility";
import {AuthMiddleware} from "../middleware/auth.middleware";

//import {RouteController} from "../controller/route.controller";

class MapRouter {

    private readonly router: Router;
    private mapController: MapController;
    private tripController: TripController;


    constructor() {
        this.mapController = new MapController();
        this.tripController = new TripController();

        this.router = Router();
        this.initializeRoutes();
    }

    public getMapRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        // this.router.get("/route/display/:routeId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
        //     this.routeController.displayRouteById(parseInt(req.params.routeId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        this.router.post("/trip/display/section", (req: Request, res: Response) => {
            this.tripController.getOptionOsrmTrip(req.body as TripOption).then((data: {
                status: number;
                data: any;
            }) => res.status(data.status).json(data.data));
        });

        // this.router.post("/route/display/list", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
        //     this.routeController.getOptionOsrmRouteList((req.body as Record<string, any>).routeList as Array<number>).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.patch("/waypointdistance", (req: Request, res: Response) => {
        //     this.mapController.setWaypointDistance(parseFloat(req.body.waypointDistance as string) as number, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string | undefined).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/node/nearest", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
        //     this.mapController.displayMapNearestNode(parseFloat(req.query.longitude as string) as number, parseFloat(req.query.latitude as string) as number).then(data => res.status(data.status).json(data.data));
        // });

        this.router.get("/node/all/display", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.mapController.displayNodesInAreaOfInterest(
                req.query.upperLeftCorner as string, req.query.lowerLeftCorner as string,
                req.query.upperRightCorner as string, req.query.lowerRightCorner as string,
                req.query.agencies as string, req.query.nodeTypes as string,
                (req.query.excludeTripLessNodes as string) === 'true',
                (req.query.showHubNodes as string) === 'true',
                (req.query.excludeParentAgencyNodes as string) === 'true'
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/node/all/radius/display", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.mapController.displayNodesInRadius(
                parseFloat(req.query.currentLatitude as string) as number,
                parseFloat(req.query.currentLongitude as string) as number,
                req.query.agencies as string, parseInt(req.query.requiredRadiusDistance as string) as number
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/distance", (req: Request, res: Response) => {
            this.mapController.calculateDistanceBetweenNodes(parseFloat(req.query.startLat as string) as number,
                parseFloat(req.query.startLng as string) as number,
                parseFloat(req.query.endLat as string) as number,
                parseFloat(req.query.endLng as string) as number
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.post('/merge-nodes', (req: Request, res: Response) => {
            this.mapController.mergeSystemNodes(req.body.sourceNodeId as string, req.body.targetNodeId as string).then(data => res.status(data.status).json(data.data));
        });

        // this.router.get("/route", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
        //     this.mapController.displayMapRouteWithIntermediateNodesBetweenPoints(req.query.originPoint as string | undefined, req.query.destinationPoint as string | undefined, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string | undefined).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/waypointdistance", (req: Request, res: Response) => {
        //     this.mapController.getWaypointDistance(req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string | undefined).then(data => res.status(data.status).json(data.data));
        // });

        // Main scheduling part. Hopefully it will work for both ios and web version
        // this.router.post("/route/schedule", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
        //     this.tripController.scheduleSelectedTrip(req.body.routeOption as TripOption, req.body.searchMetaData as SearchMeta, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string | undefined).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.post("/route/scheduled/cancel", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
        //     this.routeController.cancelScheduledRoute(parseInt(req.body.riderRouteId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.post("/route/requested/cancel", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
        //     this.routeController.cancelRequestedRoute(parseInt(req.body.riderRouteId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/511", (req: Request, res: Response) => {
        //     this.mapController.display511StopsPlatforms(req.query.descriptionFilterListStr as string | undefined, parseInt(req.query.distance as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/511/stations", (req: Request, res: Response) => {
        //     this.mapController.display511Stations(req.query.descriptionFilterListStr as string | undefined, parseInt(req.query.distance as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

    }
}

export default MapRouter;