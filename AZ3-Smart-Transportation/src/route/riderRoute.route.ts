// import multer, {Multer} from "multer";
// import {Request, Response, Router} from "express";
// import {AuthMiddleware} from "../middleware/auth.middleware";
// import {RiderRouteController} from "../controller/riderRoute.controller";
//
// class RiderRouteRouter {
//
//     private readonly router: Router;
//     private riderRouteController: RiderRouteController;
//
//     private upload: Multer;
//
//     constructor() {
//         this.upload = multer({storage: multer.memoryStorage()});
//
//         this.riderRouteController = new RiderRouteController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getRiderRouteRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/", (req: Request, res: Response) => {
//             this.riderRouteController.listRiderRoutes(parseInt(req.query.pageNumber as string, 10) as number,
//                 req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/pagecount", (_req: Request, res: Response) => {
//             this.riderRouteController.getRiderRoutePageCount().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("/import/batch", AuthMiddleware.ensureAnyAdmin, this.upload.single("file"), (req: Request, res: Response) => {
//             this.riderRouteController.batchImportRiderRoutes(req.file as Express.Multer.File, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("/match/strategy/process/batch", AuthMiddleware.ensureAnyAdmin, this.upload.single("file"), (req: Request, res: Response) => {
//             this.riderRouteController.batchProcessFindMatchingRoutes(req.file as Express.Multer.File, req.body.scheduleFastestRoute as boolean, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/scheduled/detail/:rrouteId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
//             this.riderRouteController.getScheduledRouteDetail(parseInt(req.params.rrouteId as string, 10) as number | undefined, req.query.requestType as string | undefined, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/scheduled/between", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
//             this.riderRouteController.getScheduledRoutesBetweenTimeWindow(parseInt(req.query.nodeId as string, 10) as number | undefined, req.query.startTime as string | undefined, req.query.endTime as string | undefined, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/address/coordinate/:rrouteId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
//             this.riderRouteController.getRiderRouteCoordinateForAddress(parseInt(req.params.rrouteId as string, 10) as number | undefined).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/scheduled/check/:rrouteId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
//             this.riderRouteController.isRiderRouteScheduled(parseInt(req.params.rrouteId as string, 10) as number | undefined).then(data => res.status(data.status).json(data.data));
//         });
//
//     }
// }
//
// export default RiderRouteRouter;