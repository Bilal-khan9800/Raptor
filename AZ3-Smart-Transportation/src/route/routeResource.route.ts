// import {Request, Response, Router} from "express";
// import {RouteResourceForm} from "../util/interface.utility";
// import {RouteResourceController} from "../controller/routeResource.controller";
//
// class RouteResourceRouter {
//
//     private readonly router: Router;
//     private routeResourceController: RouteResourceController;
//
//     constructor() {
//         this.routeResourceController = new RouteResourceController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getRouteResourceRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/", (req: Request, res: Response) => {
//             this.routeResourceController.listRouteResources(parseInt(req.query.pageNumber as string, 10) as number, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string, parseInt(req.query.accountId as string) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/options", (req: Request, res: Response) => {
//             this.routeResourceController.listRouteResourceOptions(req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("/", (req: Request, res: Response): void => {
//             this.routeResourceController.createRouteResource(req.body as RouteResourceForm, parseInt(req.body.accountId as string) as number | undefined, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.patch("/:routeResourceId", (req: Request, res: Response): void => {
//             this.routeResourceController.updateRouteResource(parseInt(req.params.routeResourceId as string) as number, req.body as RouteResourceForm, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string
//             ).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/pagecount", (req: Request, res: Response) => {
//             this.routeResourceController.getRouteResourceCount(req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string, parseInt(req.query.accountId as string) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.delete("/:routeResourceId", (req: Request, res: Response) => {
//             this.routeResourceController.deleteRouteResource(parseInt(req.params.routeResourceId as string) as number, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
//         });
//     }
// }
//
// export default RouteResourceRouter;