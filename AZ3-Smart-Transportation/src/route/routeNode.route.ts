// import {Request, Response, Router} from "express";
// import {RouteNodeController} from "../controller/routeNode.controller";
//
// class RouteNodeRouter {
//
//     private readonly router: Router;
//     private routeNodeController: RouteNodeController;
//
//
//     constructor() {
//         this.routeNodeController = new RouteNodeController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getRouteNodeRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/pagecount", (req: Request, res: Response) => {
//             this.routeNodeController.getRouteNodePageCount(parseInt(req.query.routeId as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/:id", (req: Request, res: Response) => {
//             this.routeNodeController.listRouteNodesByRouteId(parseInt(req.params.id as string, 10) as number, parseInt(req.query.pageNumber as string, 10) as number,
//                 req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//
//
//     }
// }
//
// export default RouteNodeRouter;