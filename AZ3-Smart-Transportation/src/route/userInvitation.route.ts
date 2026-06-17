import multer, {Multer} from "multer";
import {Request, Response, Router} from "express";
import {UserInvitationController} from "../controller/userInvitation.controller";
import {AuthMiddleware} from "../middleware/auth.middleware";

class UserInvitationRouter {

    private readonly router: Router;
    private userInviteController: UserInvitationController;

    private upload: Multer;

    constructor() {
        this.upload = multer({storage: multer.memoryStorage()});

        this.userInviteController = new UserInvitationController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getUserInvitationRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.post("/invite", AuthMiddleware.ensureAnyAdmin,
            (req: Request, res: Response) => {
                this.userInviteController.inviteUser(req.body.mobile as string | undefined, req.body.email as string | undefined).then(data => res.status(data.status).json(data.data));
            });

        this.router.post("/invite/batch", AuthMiddleware.ensureAnyAdmin, this.upload.single("userInvitations"),
            (req: Request, res: Response) => {
                this.userInviteController.batchInviteUsers(req.file as Express.Multer.File)
                    .then(data => res.status(data.status).json(data.data));
            });

        this.router.delete(
            "/:invitationId",
            AuthMiddleware.ensureAnyAdmin,
            (req: Request, res: Response) => {
                this.userInviteController.deleteInvitation(req.params.invitationId as string)
                    .then(data => res.status(data.status).json(data.data));
            }
        );

        this.router.get("/pagecount", (_req: Request, res: Response) => {
            this.userInviteController.getInvitedUserCount().then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/", (req: Request, res: Response) => {
            this.userInviteController.listInvitedUsers(
                parseInt(req.query.pageNumber as string, 10) as number
            ).then(data => res.status(data.status).json(data.data));
        });

        // Invitation message endpoints
        this.router.get("/message", AuthMiddleware.ensureAnyAdmin, (_req: Request, res: Response) => {
            this.userInviteController.getInvitationMessage()
                .then(data => res.status(data.status).json(data.data));
        });
        this.router.patch("/message", AuthMiddleware.ensureAnyAdmin, (req: Request, res: Response) => {
            this.userInviteController.updateInvitationMessage(req.body.message as string)
                .then(data => res.status(data.status).json(data.data));
        });
    }
}

export default UserInvitationRouter;