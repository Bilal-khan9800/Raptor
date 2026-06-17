import {PatronVehicleService} from "../service/patronVehicle.service";
import {CustomError, PatronVehicleDto, SessionDto} from "../util/interface.utility";
import {SessionRepository} from "../database_configuration/repository/session.repository";

export class PatronVehicleController {
    private patronVehicleService: PatronVehicleService;
    private sessionRepository: SessionRepository;

    constructor() {
        this.patronVehicleService = new PatronVehicleService();
        this.sessionRepository = new SessionRepository();
    }

    /**
     * Create a new vehicle
     */
    async createVehicle(vehicleData: PatronVehicleDto, sessionToken: string): Promise<Record<string, any>> {
        try {
            const userSession: SessionDto | null = await this.sessionRepository.findSession({
                where: {sessionToken},
                attributes: [],
                include: {
                    association: "user",
                    attributes: ["userId", "accountId"],
                    include: {
                        association: "account",
                        attributes: ["patronAccountId"]
                    }
                }
            });
            const patronAccountId: number | null = userSession?.user?.accountId ?? null;

            // console.log("Patron Account ID:", patronAccountId);
            if (!patronAccountId) {
                throw new CustomError("Invalid user or user not found", 403);
            }

            //check if a patron vehicle exists with thisa same account id
            const existingVehicles = await this.patronVehicleService.findVehiclesByAccountId(patronAccountId);
            if (existingVehicles.length > 0) {
                console.log("Vehicle already exists for this account, setting isActive to false");
                vehicleData.isActive = false;
            } else {
                console.log("No vehicle exists for this account, setting isActive to true");
                vehicleData.isActive = true;
            }
            const createdVehicle = await this.patronVehicleService.createVehicle(vehicleData, patronAccountId);
            return {status: 201, data: createdVehicle};
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    /**
     * Get all vehicles by accountId
     */
    async findVehiclesByAccountId(sessionToken: string): Promise<Record<string, any>> {

        const userSession: SessionDto | null = await this.sessionRepository.findSession({
            where: {sessionToken},
            attributes: [],
            include: {
                association: "user",
                attributes: ["userId", "accountId"],
                include: {
                    association: "account",
                    attributes: ["patronAccountId"]
                }
            }
        });
        const patronAccountId: number | null = userSession?.user?.accountId ?? null;
        // console.log("Patron Account ID:", patronAccountId);
        if (!patronAccountId) {
            throw new CustomError("Invalid user or user not found", 403);
        }
        const vehicles = await this.patronVehicleService.findVehiclesByAccountId(patronAccountId);
        return {status: 200, data: vehicles};
    }

    catch(error: any) {
        if (error instanceof CustomError) {
            return {status: error.statusCode, data: {message: error.message}};
        }
        return {status: 500, data: {message: error.message}};
    }


    async updateVehicleStatus(vehicleIdone: number, vehicleIdtwo: number): Promise<Record<string, any>> {
        try {
            await this.patronVehicleService.updateVehicleStatus(vehicleIdone, vehicleIdtwo);
            return {status: 200, data: {message: "Vehicle Status changed"}};
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteVehicleById(vehicleId: number): Promise<Record<string, any>> {
        try {
            await this.patronVehicleService.deleteVehicleById(vehicleId);
            return {status: 200, data: {message: "Vehicle deleted successfully"}};
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }
}
