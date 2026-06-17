import {Request, Response, Router} from "express";
import {DBControlManualController} from "../controller/dbControlManual.controller";

class DBControlManualRouter {

    private readonly router: Router;
    private dbControlManualController: DBControlManualController;

    constructor() {
        this.dbControlManualController = new DBControlManualController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getDBControlManualRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        /**
         * GET /
         * Expects `manualType` from the frontend (typically as a query parameter).
         * Example: GET /api/dbControlManual?manualType=someType
         */
        this.router.get("/:manualType", (req: Request, res: Response) => {
            const manualType = (req.params.manualType as string | undefined);

            this.dbControlManualController
                .getManual(manualType)
                .then(data => res.status(data.status).json(data.data));
        });

        /**
         * POST /
         * Expects:
         *  - manualType      (in req.body.manualType)
         *  - manualContent   (in req.body.manualContent)
         * Example: POST /api/dbControlManual
         *          { "manualType": "someType", "manualContent": "..." }
         */
        this.router.post("/:manualType", (req: Request, res: Response) => {
            const manualType = (req.params.manualType as string | undefined);
            const manualContent = req.body.manualContent;

            this.dbControlManualController
                .saveManual(manualType, manualContent)
                .then(data => res.status(data.status).json(data.data));
        });
    }
}

export default DBControlManualRouter;


