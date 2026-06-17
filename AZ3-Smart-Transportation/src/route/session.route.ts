import {Request, Response, Router} from "express";
import {AuthMiddleware} from "../middleware/auth.middleware";
import {SessionController} from "../controller/session.controller";

class SessionRouter {

    private readonly router: Router;
    private sessionController: SessionController;

    constructor() {
        this.sessionController = new SessionController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getSessionRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/role", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.sessionController.getRoleByToken(req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string | undefined).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/isauthenticated", (req: Request, res: Response) => {
            this.sessionController.isAuthenticated(req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string | undefined).then(data => res.status(data.status).json(data.data));
        });
    }
}

export default SessionRouter;