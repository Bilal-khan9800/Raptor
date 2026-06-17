// import {Request, Response, Router} from "express";
// import {NodeServiceController} from "../controller/nodeService.controller";
//
// class NodeServiceRouter {
//
//     private readonly router: Router;
//     private nodeServiceController: NodeServiceController;
//
//     // private upload: Multer;
//
//     constructor() {
//         // this.upload = multer({storage: multer.memoryStorage()});
//
//         this.nodeServiceController = new NodeServiceController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getNodeServiceRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/", (req: Request, res: Response) => {
//             this.nodeServiceController.listNodeServices(parseInt(req.query.pageNumber as string, 10) as number, parseInt(req.query.nodeId as string, 10) as number | undefined).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/options", (req: Request, res: Response) => {
//             this.nodeServiceController.listServiceOptions(parseInt(req.query.nodeId as string, 10) as number | undefined).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("",
//             // this.upload.single("logoImage"),
//             (req: Request, res: Response) => {
//                 // this.nodeServiceController.createNodeService(req.file as Express.Multer.File, req.body.serviceName as string | undefined).then(data => res.status(data.status).json(data.data));
//                 this.nodeServiceController.createNodeService(req.body.serviceLogo as string | undefined, req.body.serviceName as string | undefined).then(data => res.status(data.status).json(data.data));
//             });
//
//         this.router.post("/add/node/service", (req: Request, res: Response) => {
//             this.nodeServiceController.AssociateServiceToAgencyNode(parseInt(req.body.nodeId as string, 10) as number, parseInt(req.body.serviceId as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("/remove/node/service", (req: Request, res: Response) => {
//             this.nodeServiceController.removeAssociatedServiceFromAgencyNode(parseInt(req.body.nodeId as string, 10) as number, parseInt(req.body.serviceId as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/pagecount", (req: Request, res: Response) => {
//             this.nodeServiceController.getNodeServiceCount(parseInt(req.query.nodeId as string, 10) as number | undefined).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.delete("/:serviceId", (req: Request, res: Response) => {
//             this.nodeServiceController.deleteService(parseInt(req.params.serviceId as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.patch("/:serviceId",
//             // this.upload.single("logoImage"),
//             (req: Request, res: Response) => {
//                 this.nodeServiceController.updateService(parseInt(req.params.serviceId as string, 10) as number,
//                     // req.file as Express.Multer.File
//                     req.body.serviceLogo as string | undefined, req.body.serviceName as string | undefined).then(data => res.status(data.status).json(data.data));
//             });
//     }
// }
//
// export default NodeServiceRouter;