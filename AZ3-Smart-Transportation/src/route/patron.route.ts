// import multer, { Multer } from "multer";
import {Request, Response, Router} from "express";
import {LoginForm, SignupForm} from "../util/interface.utility";
import {AuthMiddleware} from "../middleware/auth.middleware";
import {PatronAccountController} from "../controller/patron.controller";

class PatronAccountRouter {

    private readonly router: Router;
    private patronAccountController: PatronAccountController;

    // private upload: Multer;

    constructor() {
        // this.upload = multer({ storage: multer.memoryStorage() });

        this.patronAccountController = new PatronAccountController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getPatronAccountRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {

        this.router.get("/", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.patronAccountController.listPatronAccounts(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/", (req: Request, res: Response): void => {
            const apnToken = (req.headers['apntoken'] as string || req.headers['devicetoken'] as string || req.body?.apnToken);
            const signupData = req.body as SignupForm;
            signupData.apnToken = apnToken;
            this.patronAccountController.createPatronAccount(signupData).then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/:patronAccountId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response): void => {
            this.patronAccountController.updatePatronAccount(parseInt(req.params.patronAccountId as string) as number, req.body as SignupForm).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/pagecount", AuthMiddleware.ensureAuthenticated, (_req: Request, res: Response) => {
            this.patronAccountController.getPatronAccountCount().then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/:patronAccountId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.patronAccountController.deletePatronAccount(parseInt(req.params.patronAccountId as string) as number).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/otp/resend/:userId", (req: Request, res: Response) => {
            this.patronAccountController.resendOtp(parseInt(req.params.userId as string) as number).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/otp/expiry/:userId", (req: Request, res: Response) => {
            this.patronAccountController.getOtpExpiryTime(parseInt(req.params.userId as string) as number).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/otp/verify/:userId", (req: Request, res: Response) => {
            const apnToken = (req.headers['apntoken'] as string || req.headers['devicetoken'] as string || req.body?.apnToken);
            this.patronAccountController.verifyOtp(
                parseInt(req.params.userId as string) as number,
                req.body.otpCode as string | undefined,
                (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string,
                apnToken
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/login", (req: Request, res: Response): void => {
            const apnToken = (req.headers['apntoken'] as string || req.headers['devicetoken'] as string || req.body?.apnToken);
            this.patronAccountController.loginPatron(req.body as LoginForm, apnToken).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/logout", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.patronAccountController.logoutPatron(req.headers.cookie as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/profile", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.patronAccountController.getUserProfile((req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/profile/:userId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.patronAccountController.updateUserProfile(parseInt(req.params.userId as string) as number, req.body as SignupForm).then(data => res.status(data.status).json(data.data));
        });

        // verify phone number for forgot password
        this.router.get("/forgotPassword/otp/:phoneNumber", (req: Request, res: Response) => {
            this.patronAccountController.verifyPhoneNumber(req.params.phoneNumber as string).then(data => res.status(data.status).json(data.data));
        })

        // reset password
        this.router.post("/resetPassword/:userId", (req: Request, res: Response) => {
            this.patronAccountController.resetPassword(
                parseInt(req.params.userId as string) as number,
                req.body.password as string | undefined,
                req.body.otpCode as string | undefined
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/otp", AuthMiddleware.ensureAnyAdmin, (req: Request, res: Response) => {
            this.patronAccountController.listOtp(parseInt(req.query.pageNumber as string, 10) as number).then((data: any) => res.status(data.status).json(data.data));
        });

        this.router.get("/otp/pagecount", AuthMiddleware.ensureAnyAdmin, (_req: Request, res: Response) => {
            this.patronAccountController.getOtpPageCount().then((data: any) => res.status(data.status).json(data.data));
        });

        this.router.delete("/otp/:otpId", AuthMiddleware.ensureAnyAdmin, (req: Request, res: Response) => {
            this.patronAccountController.deleteOtp(parseInt(req.params.otpId as string) as number).then((data: any) => res.status(data.status).json(data.data));
        });

    }
}

export default PatronAccountRouter;