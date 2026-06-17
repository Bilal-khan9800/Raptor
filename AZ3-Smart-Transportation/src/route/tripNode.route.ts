// import multer, {Multer} from "multer";
import {Request, Response, Router} from "express";
// import { AuthMiddleware } from "../middleware/auth.middleware";
import {TripNodeController} from "../controller/tripNode.controller";

class TripNodeRouter {

    private readonly router: Router;
    private tripNodeController: TripNodeController;

    // private upload: Multer;

    constructor() {
        // this.upload = multer({storage: multer.memoryStorage()});

        this.tripNodeController = new TripNodeController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getTripNodeRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/", (req: Request, res: Response) => {
            this.tripNodeController.getTripNodes(
                parseInt(req.query.tripId as string, 10) as number,
                req.query.showSystemNodes === 'true', // Convert inline to boolean
                req.query.showAgencyNodes === 'true'  // Convert inline to boolean
            ).then(data => res.status(data.status).json(data.data))
        });


        // this.router.get("/pagecount", (_req: Request, res: Response) => {
        //     this.tripNodeController.getTripNodePageCount().then(data => res.status(data.status).json(data.data));
        // });

        // Add more routes related to trip nodes as needed
    }
}

export default TripNodeRouter;