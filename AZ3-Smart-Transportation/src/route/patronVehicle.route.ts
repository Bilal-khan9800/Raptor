import {Request, Response, Router} from "express";
import {AuthMiddleware} from "../middleware/auth.middleware";
import {PatronVehicleController} from "../controller/patronVehicle.controller";
import {PatronVehicleDto} from "../util/interface.utility";

class PatronVehicleRouter {


    private readonly router: Router;
    private patronVehicleController: PatronVehicleController = new PatronVehicleController();

    constructor() {
        this.router = Router();
        this.patronVehicleController = new PatronVehicleController();
        this.initializeRoutes();
    }

    public getPatronVehicleRouter(): Router {
        // console.log("Getting Patron Vehicle Router");
        return this.router;
    }

    private initializeRoutes() {

        this.router.post("/addVehicle", AuthMiddleware.ensureRoleIsPatron, async (req: Request, res: Response) => {
            try {
                const vehicleData: PatronVehicleDto = req.body;
                const createdVehicle = await this.patronVehicleController.createVehicle(vehicleData, req.headers.cookie as string);
                res.status(201).json(createdVehicle);
            } catch (error: any) {
                res.status(500).json({message: error.message});
            }
        });

        this.router.get("/", AuthMiddleware.ensureRoleIsPatron, async (req: Request, res: Response) => {
            try {

                const vehicles = await this.patronVehicleController.findVehiclesByAccountId(req.headers.cookie as string);
                res.status(200).json(vehicles);
            } catch (error: any) {
                res.status(500).json({message: error.message});
            }
        });

        this.router.patch("/updateStatus/:vehicleIdone/:vehicleIdtwo", AuthMiddleware.ensureRoleIsPatron, async (req: Request, res: Response) => {
            try {
                const vehicleIdone = parseInt(req.params.vehicleIdonea as string, 10);
                const vehicleIdtwo = parseInt(req.params.vehicleIdtwo as string, 10);
                const updatedVehicle = await this.patronVehicleController.updateVehicleStatus(vehicleIdone, vehicleIdtwo);
                res.status(200).json(updatedVehicle);
            } catch (error: any) {
                res.status(500).json({message: error.message});
            }
        });

        this.router.delete("/delete/:vehicleId", AuthMiddleware.ensureAuthenticated, async (req: Request, res: Response) => {
            try {
                const vehicleId = parseInt(req.params.vehicleId as string, 10);
                const deletedVehicle = await this.patronVehicleController.deleteVehicleById(vehicleId);
                res.status(200).json(deletedVehicle);
            } catch (error: any) {
                res.status(500).json({message: error.message});
            }
        });
    }
}

export default PatronVehicleRouter;
