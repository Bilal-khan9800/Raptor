// import multer, { Multer } from "multer";
// import {Request, Response, Router} from "express";
// import {NodeTypeForm} from "../util/interface.utility";
// import {NodeTypeController} from "../controller/nodeType.controller";
//
// class NodeTypeRouter {
//
//     private readonly router: Router;
//     private nodeTypeController: NodeTypeController;
//
//     // private upload: Multer;
//
//     constructor() {
//         // this.upload = multer({ storage: multer.memoryStorage() });
//
//         this.nodeTypeController = new NodeTypeController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getNodeTypeRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/", (req: Request, res: Response) => {
//             this.nodeTypeController.listNodeTypes(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/options", (_req: Request, res: Response) => {
//             this.nodeTypeController.listNodeTypeOptions().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("", (req: Request, res: Response) => {
//             this.nodeTypeController.createNodeType(req.body as NodeTypeForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/pagecount", (_req: Request, res: Response) => {
//             this.nodeTypeController.getNodeTypeCount().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.delete("/:nodeTypeId", (req: Request, res: Response) => {
//             this.nodeTypeController.deleteNodeType(parseInt(req.params.nodeTypeId as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.patch("/:nodeTypeId", (req: Request, res: Response) => {
//             this.nodeTypeController.updateNodeType(parseInt(req.params.nodeTypeId as string, 10) as number, req.body as NodeTypeForm).then(data => res.status(data.status).json(data.data));
//         });
//     }
// }
//
// export default NodeTypeRouter;