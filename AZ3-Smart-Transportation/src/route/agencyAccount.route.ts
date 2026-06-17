// import multer, { Multer } from "multer";
import {Request, Response, Router} from "express";
import {AgencyAccountController} from "../controller/agencyAccount.controller";
import {AuthMiddleware} from "../middleware/auth.middleware";

class AgencyAccountRouter {

    private readonly router: Router;
    private agencyAccountController: AgencyAccountController;

    // private upload: Multer;

    constructor() {
        // this.upload = multer({storage: multer.memoryStorage()});

        this.agencyAccountController = new AgencyAccountController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getAgencyAccountRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        // this.router.get("/", (req: Request, res: Response) => {
        //     this.agencyAccountController.listCommercialAccounts(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        this.router.get("/", (req: Request, res: Response) => {
            this.agencyAccountController.listAgencyAccounts(
                parseInt(req.query.pageNumber as string, 10) as number,
                (req.query.listOutOfServiceAccounts === "true") as boolean
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/status/:agencyAccountId", (req: Request, res: Response) => {
            this.agencyAccountController.toggleAgencyServiceStatus(req.params.agencyAccountId as string | undefined).then(data => res.status(data.status).json(data.data));
        });


        this.router.get("/meta/list", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.agencyAccountController.listAgencyAccountMeta(
                (req.query.fetchName === "true") as boolean,
                (req.query.fetchIdentifier === "true") as boolean,
                (req.query.fetchAgencyType === "true") as boolean,
                (req.query.fetchMapping === "true") as boolean,
                (req.query.fetchColor === "true") as boolean,
                (req.query.fetchGTFSOnly === "true") as boolean,
            ).then((data: {
                status: number;
                data: any;
            }) => res.status(data.status).json(data.data));
        });

        // get count
        this.router.get("/pagecount", (_req: Request, res: Response): void => {
            this.agencyAccountController.getAgencyAccountCount(
                (_req.query.listOutOfServiceAccounts === "true") as boolean
            ).then(data => res.status(data.status).json(data.data))
        });

        this.router.patch("/:agencyAccountId",
            // this.upload.single("logoImage"),
            (req: Request, res: Response) => {
                const agencyAccountId = req.params.agencyAccountId as string;
                const agencyLogo = req.body.agencyLogo as string | null | undefined;

                this.agencyAccountController.updateAgencyLogo(
                    agencyAccountId,
                    agencyLogo
                ).then(data => res.status(data.status).json(data.data));
            });

        this.router.patch("/details/:agencyAccountId", (req: Request, res: Response) => {
            this.agencyAccountController.updateAgencyDetails(req.params.agencyAccountId as string, {
                phoneNumber: req.body.phoneNumber as string | undefined,
                email: req.body.email as string | undefined,
                isOutOfService: req.body.isOutOfService as boolean | undefined
            }).then(data => res.status(data.status).json(data.data));
        });

        //
        // this.router.post("/", (req: Request, res: Response): void => {
        //     this.agencyAccountController.createCommercialAccount(req.body as CommercialTransitAccountForm).then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.patch("/:commercialAccountId", (req: Request, res: Response): void => {
        //     this.agencyAccountController.updateCommercialAccount(parseInt(req.params.commercialAccountId as string) as number, req.body as CommercialTransitAccountForm).then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.get("/pagecount", (_req: Request, res: Response) => {
        //     this.agencyAccountController.getCommercialAccountCount().then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.delete("/:commercialAccountId", (req: Request, res: Response) => {
        //     this.agencyAccountController.deleteCommercialAccount(parseInt(req.params.commercialAccountId as string) as number).then(data => res.status(data.status).json(data.data));
        // });

    }
}

export default AgencyAccountRouter;