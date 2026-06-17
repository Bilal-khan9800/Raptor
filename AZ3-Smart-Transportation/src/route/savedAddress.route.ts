import {Request, Response, Router} from "express";
import {SavedAddressController} from "../controller/savedAddress.controller";
import {AuthMiddleware} from "../middleware/auth.middleware";

class SavedAddressRouter {
    private readonly router: Router;
    private savedAddressController: SavedAddressController;

    constructor() {
        this.savedAddressController = new SavedAddressController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getSavedAddressRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.post("/", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            const {patronId, originAddress, destinationAddress} = req.body;
            this.savedAddressController.addSavedAddress(patronId, originAddress, destinationAddress)
                .then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/:addressId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            const addressId = parseInt(req.params.addressId as string);
            this.savedAddressController.deleteSavedAddress(addressId)
                .then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/:userId", AuthMiddleware.ensureAuthenticated, (req: Request, res: Response) => {
            const userId = parseInt(req.params.userId as string);
            this.savedAddressController.getSavedAddressesByUserId(userId)
                .then(data => res.status(data.status).json(data.data));
        });
    }
}

export default SavedAddressRouter;
