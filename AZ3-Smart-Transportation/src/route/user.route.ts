import {Request, Response, Router} from "express";
import {LoginForm} from "../util/interface.utility";
import {AuthMiddleware} from "../middleware/auth.middleware";
import {UserController} from "../controller/user.controller";

class UserRouter {

    private readonly router: Router;
    private userController: UserController;

    constructor() {
        this.userController = new UserController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getUserRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.userController.listUsers(parseInt(req.query.pageNumber as string, 10) as number, parseInt(req.query.accountId as string) as number, req.query.accountType as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/pagecount", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.userController.getUserCount(parseInt(req.query.accountId as string) as number, req.query.accountType as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/login", (req: Request, res: Response) => {
            const apnToken = (req.headers['apntoken'] as string || req.headers['devicetoken'] as string || req.body?.apnToken);
            this.userController.loginUser(req.body as LoginForm, (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string | undefined, apnToken).then((data) => { //req.headers.sessionToken
                if (data.status == 200) {
                    res.status(data.status).cookie("sessionToken", data.data.sessionToken.token, {
                        expires: data.data.sessionToken.expireTime,
                        httpOnly: true,
                        path: "/",
                    }).json(data.data);
                } else {
                    res.status(data.status).json(data.data);
                }
            });
        });

        this.router.get("/logout", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            this.userController.logoutUser((req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string).then(data => res.clearCookie("sessionToken").status(data.status).json(data.data));
        });

        this.router.get("/options/admin/account", AuthMiddleware.ensureAuthenticated, AuthMiddleware.ensureAnyAdmin, (req: Request, res: Response) => {
            this.userController.getCommercialTransitAccountOptionsList(JSON.parse(decodeURIComponent(req.query.requiredAdminRoles as string)) as Array<string>).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/admin", AuthMiddleware.ensureAuthenticated, AuthMiddleware.ensureSuperAdmin, (req: Request, res: Response) => {
            this.userController.createAdmin(req.body).then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/admin/:userId/password", AuthMiddleware.ensureAuthenticated, AuthMiddleware.ensureSuperAdmin, (req: Request, res: Response) => {
            this.userController.updateAdminPassword(parseInt(req.params.userId as string, 10) as number, req.body).then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/admin/:userId", AuthMiddleware.ensureAuthenticated, AuthMiddleware.ensureSuperAdmin, (req: Request, res: Response) => {
            this.userController.deleteAdmin(parseInt(req.params.userId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        });

        // this.router.get("/history", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
        //     this.userController.getUserHistory(parseInt(req.query.pageNumber as string, 10) as number, (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string, parseInt(req.query.accountId as string, 10) as number | undefined).then(data => res.status(data.status).json(data.data));
        // });
        // TODO if needed
        // this.router.delete("/:userId", (req: Request, res: Response) => {
        //   this.userController.deleteUser(parseInt(req.params.userId as string) as number, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
        // });
    }
}

export default UserRouter;