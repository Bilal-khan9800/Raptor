// import multer, { Multer } from "multer";
// import {Request, Response, Router} from "express";
// import {CommercialTransitAccountForm} from "../util/interface.utility";
// import {TransitAccountController} from "../controller/transit.controller";
//
// class TransitAccountRouter {
//
//     private readonly router: Router;
//     private transitAccountController: TransitAccountController;
//
//     // private upload: Multer;
//
//     constructor() {
//         // this.upload = multer({ storage: multer.memoryStorage() });
//
//         this.transitAccountController = new TransitAccountController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getTransitAccountRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/", (req: Request, res: Response) => {
//             this.transitAccountController.listTransitAccounts(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("/", (req: Request, res: Response): void => {
//             this.transitAccountController.createTransitAccount(req.body as CommercialTransitAccountForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.patch("/:transitAccountId", (req: Request, res: Response): void => {
//             this.transitAccountController.updateTransitAccount(parseInt(req.params.transitAccountId as string) as number, req.body as CommercialTransitAccountForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/pagecount", (_req: Request, res: Response) => {
//             this.transitAccountController.getTransitAccountCount().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.delete("/:transitAccountId", (req: Request, res: Response) => {
//             this.transitAccountController.deleteTransitAccount(parseInt(req.params.transitAccountId as string) as number).then(data => res.status(data.status).json(data.data));
//         });
//     }
// }
//
// export default TransitAccountRouter;