// import {Request, Response, Router} from "express";
// import {RatePlanForm} from "../util/interface.utility";
// import {AuthMiddleware} from "../middleware/auth.middleware";
// import {RatePlanController} from "../controller/ratePlan.controller";
//
// class RatePlanRouter {
//
//     private readonly router: Router;
//     private ratePlanController: RatePlanController;
//
//     constructor() {
//         this.ratePlanController = new RatePlanController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getRatePlanRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
//             this.ratePlanController.listRatePlans(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/options", (_req: Request, res: Response) => {
//             this.ratePlanController.listRatePlanOptions().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("/", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response): void => {
//             this.ratePlanController.createRatePlan(req.body as RatePlanForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.patch("/:ratePlanId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response): void => {
//             this.ratePlanController.updateRatePlan(parseInt(req.params.ratePlanId as string) as number, req.body as RatePlanForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/pagecount", AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
//             this.ratePlanController.getRatePlanCount().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.delete("/:ratePlanId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
//             this.ratePlanController.deleteRatePlan(parseInt(req.params.ratePlanId as string) as number).then(data => res.status(data.status).json(data.data));
//         });
//     }
// }
//
// export default RatePlanRouter;