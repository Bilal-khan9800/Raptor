import multer, {Multer} from "multer";
import {Request, Response, Router} from "express";
//import {NodeTemplateDto} from "../util/interface.utility";
import {NodeTemplateController} from "../controller/nodeTemplate.controller";
import {AuthMiddleware} from "../middleware/auth.middleware";

class NodeTemplateRouter {

    private readonly router: Router;
    private nodeTemplateController: NodeTemplateController;

    private upload: Multer;

    constructor() {
        this.upload = multer({storage: multer.memoryStorage()});

        this.nodeTemplateController = new NodeTemplateController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getNodeTemplateRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/", (req: Request, res: Response) => {
            this.nodeTemplateController.listNodeTemplates(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/pagecount", (_req: Request, res: Response): void => {
            this.nodeTemplateController.getNodeTemplatesCount().then(data => res.status(data.status).json(data.data))
        });

        this.router.patch("/:nodeTemplateId", (req: Request, res: Response) => {
            this.nodeTemplateController.updateNodeTemplate(req.params.nodeTemplateId as string, req.body).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/", (req: Request, res: Response) => {
            this.nodeTemplateController.createNodeTemplate(req.body).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/batch/import", AuthMiddleware.ensureAnyAdmin, this.upload.single("file"),
            (req: Request, res: Response) => {
                this.nodeTemplateController.batchImportNodeTemplates(req.file as Express.Multer.File)
                    .then(data => res.status(data.status).json(data.data));
            });

        this.router.delete("/:nodeTemplateId", AuthMiddleware.ensureAnyAdmin, (req: Request, res: Response) => {
            this.nodeTemplateController.deleteNodeTemplate(req.params.nodeTemplateId as string).then(data => res.status(data.status).json(data.data));
        });
    }
}

export default NodeTemplateRouter;