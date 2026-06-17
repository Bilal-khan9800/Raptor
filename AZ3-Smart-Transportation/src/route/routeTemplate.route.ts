// import {Request, Response, Router} from "express";
// import {RouteTemplateForm} from "../util/interface.utility";
// import {RouteTemplateController} from "../controller/routeTemplate.controller";
//
// class RouteTemplateRouter {
//
//     private readonly router: Router;
//     private routeTemplateController: RouteTemplateController;
//
//     constructor() {
//         this.routeTemplateController = new RouteTemplateController();
//         this.router = Router();
//         this.initializeRoutes();
//     }
//
//     public getRouteTemplateRouter(): Router {
//         return this.router;
//     }
//
//     private initializeRoutes() {
//         this.router.get("/", (req: Request, res: Response) => {
//             this.routeTemplateController.listRouteTemplates(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/options", (_req: Request, res: Response) => {
//             this.routeTemplateController.listRouteTemplateOptions().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.post("/", (req: Request, res: Response): void => {
//             this.routeTemplateController.createRouteTemplate(req.body as RouteTemplateForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.patch("/:routeTemplateId", (req: Request, res: Response): void => {
//             this.routeTemplateController.updateRouteTemplate(parseInt(req.params.routeTemplateId as string) as number, req.body as RouteTemplateForm).then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.get("/pagecount", (_req: Request, res: Response) => {
//             this.routeTemplateController.getRouteTemplateCount().then(data => res.status(data.status).json(data.data));
//         });
//
//         this.router.delete("/:routeTemplateId", (req: Request, res: Response) => {
//             this.routeTemplateController.deleteRouteTemplate(parseInt(req.params.routeTemplateId as string) as number).then(data => res.status(data.status).json(data.data));
//         });
//     }
// }
//
// export default RouteTemplateRouter;