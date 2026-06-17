import {Request, Response, Router} from "express";
import {GTFSController} from "../controller/GTFS.controller";
import multer, {Multer} from "multer";

// import router from "./upload.route";


class GTFSRouter {

    private readonly router: Router;
    private gtfsController: GTFSController;
    private upload: Multer;


    constructor() {
        this.upload = multer({storage: multer.memoryStorage()});
        this.gtfsController = new GTFSController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getGTFSRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/database/clear", (_req: Request, res: Response) => {
            this.gtfsController.clearDatabase().then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/database/initialize", (req: Request, res: Response) => {
            this.gtfsController.initializeDatabase(req.query.agenciesList as string, req.headers.cookie as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/database/graph/sync", (_req: Request, res: Response) => {
            this.gtfsController.syncGraphDatabase().then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/manual", this.upload.single("file"), async (req: Request, res: Response) => {
            this.gtfsController.manualSyncGTFSDatabase(req.file as Express.Multer.File).then(data => res.status(data.status).json(data.data));
        });

    }
}

export default GTFSRouter;