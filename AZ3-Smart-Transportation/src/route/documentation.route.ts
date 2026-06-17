import {Request, Response, Router} from "express";
import {AuthMiddleware} from "../middleware/auth.middleware";
import {DocumentationController} from "../controller/documentation.controller";

class DocumentationRouter {
    private readonly router: Router;
    private documentationController: DocumentationController;

    constructor() {
        this.documentationController = new DocumentationController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getDocumentationRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/content", AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
            this.documentationController.getReadmeContent().then(data => res.status(data.status).json(data.data));
        });
    }
}

export default DocumentationRouter;
