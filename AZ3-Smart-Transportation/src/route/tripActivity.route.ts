import {Request, Response, Router} from "express";
import {TripActivityController} from "../controller/tripActivity.controller";
import {AuthMiddleware} from "../middleware/auth.middleware";

class TripActivityRouter {

    private readonly router: Router;
    private tripActivityController: TripActivityController;


    constructor() {
        this.tripActivityController = new TripActivityController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getTripActivityRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/trip/scheduled/list", AuthMiddleware.ensurePatronOrAdmin, (req: Request, res: Response) => {
            // console.log("[TripActivity] GET /trip/scheduled/list", {
            //     path: req.originalUrl,
            //     method: req.method,
            //     hasCookie: Boolean(req.headers.cookie),
            // });
            this.tripActivityController.getScheduledTrips(req.headers.cookie as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/trip/scheduled/:riderTripId", AuthMiddleware.ensurePatronOrAdmin, (req: Request, res: Response) => {
            // console.log("[TripActivity] GET /trip/scheduled/:riderTripId", {
            //     path: req.originalUrl,
            //     method: req.method,
            //     riderTripId: req.params.riderTripId,
            //     hasCookie: Boolean(req.headers.cookie),
            // });
            this.tripActivityController.getScheduledTripDetails(req.headers.cookie as string, parseInt(req.params.riderTripId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/trip/inProgress/list", AuthMiddleware.ensurePatronOrAdmin, (req: Request, res: Response) => {
            // console.log("[TripActivity] GET /trip/inProgress/list", {
            //     path: req.originalUrl,
            //     method: req.method,
            //     hasCookie: Boolean(req.headers.cookie),
            // });
            this.tripActivityController.getInProgressTrips(req.headers.cookie as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/trip/history/list", AuthMiddleware.ensurePatronOrAdmin, (req: Request, res: Response) => {
            // console.log("[TripActivity] GET /trip/history/list", {
            //     path: req.originalUrl,
            //     method: req.method,
            //     hasCookie: Boolean(req.headers.cookie),
            // });
            this.tripActivityController.getHistoryTrips(req.headers.cookie as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/trip/scheduled/:riderTripId", AuthMiddleware.ensurePatronOrAdmin, (req: Request, res: Response) => {
            this.tripActivityController.deleteScheduledTrip(
                req.headers.cookie as string,
                parseInt(req.params.riderTripId as string, 10) as number
            ).then(data => res.status(data.status).json(data.data));
        });

    }
}

export default TripActivityRouter;