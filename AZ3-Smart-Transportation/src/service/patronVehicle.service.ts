import {PatronVehicleRepository} from "../database_configuration/repository/patronVehicle.repository";
import {PatronVehicleDto} from "../util/interface.utility";
import {Transaction} from "sequelize";
import {sequelize} from "../database_configuration/pg.db";

export class PatronVehicleService {
    private patronVehicleRepo: PatronVehicleRepository;

    constructor() {
        this.patronVehicleRepo = new PatronVehicleRepository();
    }

    async createVehicle(vehicleData: PatronVehicleDto, patronAccountId: number): Promise<PatronVehicleDto> {
        vehicleData.accountId = patronAccountId!;
        const transaction: Transaction = await sequelize.transaction();
        try {
            const createdVehicle = await this.patronVehicleRepo.createVehicle(vehicleData);
            await transaction.commit();
            return createdVehicle;
        } catch (error: any) {
            await transaction.rollback();
            throw error;
        }
    }

    async findVehiclesByAccountId(accountId: number): Promise<Array<PatronVehicleDto>> {
        if (!accountId || accountId <= 0) {
            throw new Error("Invalid accountId");
        }
        return await this.patronVehicleRepo.findVehiclesByAccountId(accountId);
    }

    async updateVehicleStatus(vehicleIdone: number, vehicleIdtwo: number): Promise<void> {
        await this.patronVehicleRepo.updateVehicleStatus(vehicleIdone, false);
        await this.patronVehicleRepo.updateVehicleStatus(vehicleIdtwo, true);
    }

    async deleteVehicleById(vehicleId: number): Promise<void> {
        await this.patronVehicleRepo.deleteVehicleById(vehicleId);
    }
}
