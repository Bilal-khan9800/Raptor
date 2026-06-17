import {Request, Response, Router} from "express";
import {AuthMiddleware} from "../middleware/auth.middleware";
import {PaymentInformationController} from "../controller/paymentInformation.controller";
import {PaymentInformationForm} from "../util/interface.utility";

class PaymentInformationRouter {
    private readonly router: Router;
    private paymentInformationController: PaymentInformationController;

    constructor() {
        this.paymentInformationController = new PaymentInformationController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getPaymentInformationRouter(): Router {
        return this.router;
    }

    private getSessionToken(req: Request): string {
        return (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "";
    }

    private initializeRoutes() {
        this.router.get("/", AuthMiddleware.ensureRoleIsPatron, (req: Request, res: Response) => {
            this.paymentInformationController
                .getPaymentInformation(this.getSessionToken(req))
                .then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/", AuthMiddleware.ensureRoleIsPatron, (req: Request, res: Response) => {
            this.paymentInformationController
                .savePaymentInformation(this.getSessionToken(req), req.body as PaymentInformationForm)
                .then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/", AuthMiddleware.ensureRoleIsPatron, (req: Request, res: Response) => {
            this.paymentInformationController
                .updatePaymentInformation(this.getSessionToken(req), req.body as PaymentInformationForm)
                .then(data => res.status(data.status).json(data.data));
        });
    }
}

export default PaymentInformationRouter;
