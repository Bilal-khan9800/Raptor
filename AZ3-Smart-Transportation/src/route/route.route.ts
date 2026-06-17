// import multer, {Multer} from "multer";
import {Request, Response, Router} from "express";
import {RouteController} from "../controller/route.controller";
import {AuthMiddleware} from "../middleware/auth.middleware";

// import { RouteOption } from "../util/interface.utility";

class RouteRouter {

    private readonly router: Router;
    private routeController: RouteController;

    // private upload: Multer;

    constructor() {
        // this.upload = multer({storage: multer.memoryStorage()});

        this.routeController = new RouteController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getRouteRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/", AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
            this.routeController.listRoutes(
                parseInt(_req.query.pageNumber as string, 10) as number,
                _req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string,
                _req.query.agencyIds as string | undefined,
                (_req.query.listOutOfServiceRoutes === "true") as boolean,
                _req.query.routeSearchId as string | undefined,
                _req.query.patronAccountId as string | undefined
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/:az3RouteId", (req: Request, res: Response) => {
            this.routeController.toggleRouteServiceStatus(parseInt(req.params.az3RouteId as string, 10) as number | undefined).then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/:routeId", AuthMiddleware.ensureAuthenticated, AuthMiddleware.ensureAnyAdmin, (req: Request, res: Response) => {
            this.routeController.deleteRouteById(parseInt(req.params.routeId as string, 10) as number | undefined).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/pagecount", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.routeController.getRoutePageCount(
                req.query.patronAccountId as string | undefined, req.query.agencyIds as string | undefined,
                (req.query.listOutOfServiceRoutes === "true") as boolean,
                req.query.routeSearchId as string | undefined
            ).then(data => res.status(data.status).json(data.data));
        });
    }
}

export default RouteRouter;