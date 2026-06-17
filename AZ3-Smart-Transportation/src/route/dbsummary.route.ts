import {Request, Response, Router} from "express";
import {AuthMiddleware} from "../middleware/auth.middleware";
import {DBSummaryController} from "../controller/dbsummary.controller";
import multer, {Multer} from "multer";


class DBSummaryRouter {

    private readonly router: Router;
    private dbSummaryController: DBSummaryController;
    private upload: Multer;

    constructor() {
        this.upload = multer({storage: multer.memoryStorage()});
        this.dbSummaryController = new DBSummaryController();
        this.router = Router();
        this.initializeRoutes();

    }

    public getDBSummaryRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {

        this.router.get("/sync/freeze/status", AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
            this.dbSummaryController.getOperationFreezeStatus().then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/sync/freeze/toggle", AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
            this.dbSummaryController.toggleFreezeStatus().then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/database/delete-log-file", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.dbSummaryController.deleteLogFile(req.query.fileName as string).then(data => res.status(data.status).json(data.data));
        })

        this.router.get("/database/statistics", AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
            this.dbSummaryController.listDBTableStatistics().then(data => res.status(data.status).json(data.data));
        });

        this.router.get('/database/node/backup', AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
            this.dbSummaryController.backupNodes().then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/database/node/restore", this.upload.single("file"), (req: Request, res: Response) => {
            this.dbSummaryController.restoreNodes(req.file as Express.Multer.File).then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/database/graph/purge", AuthMiddleware.ensureAnyAdmin, (_req: Request, res: Response) => {
            this.dbSummaryController.purgeGraphDatabase().then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/database/:tableName", AuthMiddleware.ensureAnyAdmin, (req: Request, res: Response) => {
            this.dbSummaryController.purgeTable(req.params.tableName as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/database/get-log-files-name", AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
            this.dbSummaryController.getLogFilesName().then(data => res.status(data.status).json(data.data));
        })

        this.router.get("/database/download-log-file", AuthMiddleware.ensureAuthenticated, async (req: Request, res: Response) => {
            // const result = await
            //     this.dbSummaryController.downloadLogFile(req.query.fileName as string);
            // res.status(result.status).set(result.data.headers)
            //     .send(result.data.file);
            this.dbSummaryController.downloadLogFile(req.query.fileName as string).then(result => {
                // console.log(result);
                if (result.status === 200) {
                    res.status(result.status).set(result.data.headers)
                        .send(result.data.file);
                } else {
                    res.status(result.status).json(result.data.message)
                }
            });
        });

        // this.router.get("/agency/name/list", AuthMiddleware.ensureAuthenticated, async (_req: Request, res: Response) => {
        //     this.dbSummaryController.getAgencyNames().then(data => res.status(data.status).json(data.data));
        // });

        // this.router.post("/agency/name", async (req: Request, res: Response) => {
        //     this.dbSummaryController.addAgencyName(req.query.agencyIdentifier as string).then(data => res.status(data.status).json(data.data));
        // });

        this.router.post("/agency/mapping", AuthMiddleware.ensureAuthenticated, async (req: Request, res: Response) => {
            this.dbSummaryController.addAgencyMapping(
                req.body.agencyIdentifier as string | undefined,
                req.body.agencyName as string | undefined,
                req.body.nodeMapping as unknown as Array<{
                    type: string | number;
                    hasStation: boolean;
                    nodeType: string
                }> | undefined,
                req.body.agencyColor as string | undefined, req.body.isGtfs as boolean
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/global/transfer-wait-time", AuthMiddleware.ensureAuthenticated, async (req: Request, res: Response) => {
            this.dbSummaryController.changeMaxTransferWaitTime(
                parseFloat(req.body.maxTransferWaitTime as string) as number | undefined,
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/global/transfer-wait-time", AuthMiddleware.ensureAuthenticated, async (_req: Request, res: Response) => {
            this.dbSummaryController.getMaxTransferWaitTime().then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/global/rideOnDemandTriggerDistanceThreshold", AuthMiddleware.ensureAuthenticated, async (req: Request, res: Response) => {
            this.dbSummaryController.changeRideOnDemandTriggerDistanceThreshold(
                parseFloat(req.body.rideOnDemandTriggerDistanceThreshold as string) as number | undefined,
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/global/rideOnDemandTriggerDistanceThreshold", AuthMiddleware.ensureAuthenticated, async (_req: Request, res: Response) => {
            this.dbSummaryController.getRideOnDemandTriggerDistanceThreshold().then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/global/timeQualityThreshold", AuthMiddleware.ensureAuthenticated, async (req: Request, res: Response) => {
            this.dbSummaryController.changeTimeQualityThreshold(
                parseFloat(req.body.timeQualityThreshold as string) as number | undefined,
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/global/timeQualityThreshold", AuthMiddleware.ensureAuthenticated, async (_req: Request, res: Response) => {
            this.dbSummaryController.getTimeQualityThreshold().then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/global/max-lowest-cost-matching-results", AuthMiddleware.ensureAuthenticated, async (req: Request, res: Response) => {
            this.dbSummaryController.changeMaxLowestCostMatchingResults(
                req.body.maxLowestCostMatchingResults as number | undefined,
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/global/max-lowest-cost-matching-results", AuthMiddleware.ensureAuthenticated, async (_req: Request, res: Response) => {
            this.dbSummaryController.getMaxLowestCostMatchingResults().then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/global/hub-node-distance", AuthMiddleware.ensureAuthenticated, async (req: Request, res: Response) => {
            this.dbSummaryController.changeHubNodeDistance(
                parseFloat(req.body.hubNodeDistance as string) as number | undefined,
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/global/hub-node-distance", AuthMiddleware.ensureAuthenticated, async (_req: Request, res: Response) => {
            this.dbSummaryController.getHubNodeDistance().then(data => res.status(data.status).json(data.data));
        });


        // this.router.get("/agency/gtfs/update/date", AuthMiddleware.ensureAuthenticated, async (_req: Request, res: Response) => {
        //     this.dbSummaryController.listAgencyLastUpdateDate().then(data => res.status(data.status).json(data.data));
        // });
    }
}

export default DBSummaryRouter;