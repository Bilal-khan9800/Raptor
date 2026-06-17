// import multer, { Multer } from "multer";
// import {Request, Response, Router} from "express";
// import {CommercialTransitAccountForm} from "../util/interface.utility";
// import {CommercialAccountController} from "../controller/commercial.controller";
//
// class CommercialAccountRouter {
//
//     private readonly router: Router;
//     private commercialAccountController: CommercialAccountController;
//
//     // private upload: Multer;
//
//     constructor() {
//         // this.upload = multer({ storage: multer.memoryStorage() });
//
//         this.commercialAccountController = new CommercialAccountController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getCommercialAccountRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/", (req: Request, res: Response) => {
//             this.commercialAccountController.listCommercialAccounts(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("/", (req: Request, res: Response): void => {
//             this.commercialAccountController.createCommercialAccount(req.body as CommercialTransitAccountForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.patch("/:commercialAccountId", (req: Request, res: Response): void => {
//             this.commercialAccountController.updateCommercialAccount(parseInt(req.params.commercialAccountId as string) as number, req.body as CommercialTransitAccountForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/pagecount", (_req: Request, res: Response) => {
//             this.commercialAccountController.getCommercialAccountCount().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.delete("/:commercialAccountId", (req: Request, res: Response) => {
//             this.commercialAccountController.deleteCommercialAccount(parseInt(req.params.commercialAccountId as string) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//     }
// }
//
// export default CommercialAccountRouter;