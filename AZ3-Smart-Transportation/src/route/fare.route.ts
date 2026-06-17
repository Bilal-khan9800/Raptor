import multer, {Multer} from "multer";
import {Request, Response, Router} from "express";
import {FareController} from "../controller/fare.controller";

interface MulterRequest extends Request {
    file?: Express.Multer.File;
}

class FareRouter {
    private readonly router: Router;
    private fareController: FareController;
    private upload: Multer;

    // private upload: Multer;

    constructor() {
        this.upload = multer({
            storage: multer.memoryStorage(),
            limits: {fileSize: 5 * 1024 * 1024}, // 5MB limit
            fileFilter: (_req, file, cb) => {
                if (
                    file.mimetype === "text/csv" ||
                    file.originalname.endsWith(".csv")
                ) {
                    cb(null, true);
                } else {
                    cb(new Error("Only CSV files are allowed"));
                }
            },
        });
        this.fareController = new FareController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getFareRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/route", (req: Request, res: Response) => {
            this.fareController
                .listRouteFares(parseInt(req.query.routeId as string, 10) as number)
                .then((data) => res.status(data.status).json(data.data));
        });

        this.router.get("/fareCategoryMapping", (req: Request, res: Response) => {
            this.fareController
                .listFareCategoryMappings(
                    parseInt(req.query.pageNumber as string, 10) as number
                )
                .then((data) => res.status(data.status).json(data.data));
        });

        this.router.get(
            "/fareCategoryMapping/pagecount",
            (_req: Request, res: Response): void => {
                this.fareController
                    .getFareCategoryCount()
                    .then((data) => res.status(data.status).json(data.data));
            }
        );

        this.router.delete(
            "/fareCategoryMapping/delete/:patronMappingCategoryId",
            (req: Request, res: Response) => {
                this.fareController
                    .deleteFareCategoryMapping(
                        parseInt(req.params.patronMappingCategoryId as string, 10) as number
                    )
                    .then((data) => res.status(data.status).json(data.data));
            }
        );

        this.router.get("/export", (_req: Request, res: Response) => {
            this.fareController
                .exportFareCategoryMapping().then(result => {
                if (result.status === 200) {
                    res.status(result.status).set(result.data.headers)
                        .send(result.data.file);
                } else {
                    res.status(result.status).json(result.data.message)
                }
                // .then((data) => res.status(data.status).json(data.data));
            });
        });

        this.router.post(
            "/import",
            this.upload.single("csvFile"),
            (req: MulterRequest, res: Response) => {
                this.fareController
                    .importFareCategoryMapping(req.file as Express.Multer.File)
                    .then((data) => res.status(data.status).json(data.data))
                    .catch((error) => {
                        res
                            .status(500)
                            .json({message: error.message || "Failed to import CSV file"});
                    });
            }
        );
    }
}

export default FareRouter;
