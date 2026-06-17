import {PatronVehicle} from "../pg.db";
import {PatronVehicleDto} from "../../util/interface.utility";

export class PatronVehicleRepository {

    constructor() {
    }

    async createVehicle(vehicleToCreate: Record<string, any>): Promise<PatronVehicleDto> {
        const createdVehicle: PatronVehicle = await PatronVehicle.create(vehicleToCreate);
        return createdVehicle.toJSON() as PatronVehicleDto;
    }

    async findVehiclesByAccountId(accountId: number): Promise<Array<PatronVehicleDto>> {
        const vehicles: Array<PatronVehicle> = await PatronVehicle.findAll({
            where: {accountId}
        });
        return vehicles.map(v => v.toJSON() as PatronVehicleDto);
    }

    //get active vehicle by account id with description and capacity
    async findActiveVehicleByAccountId(accountId: number): Promise<PatronVehicleDto | null> {
        const vehicle: PatronVehicle | null = await PatronVehicle.findOne({
            where: {accountId, isActive: true},
            attributes: ['id', 'vehicleDescription', 'capacity']
        });
        return vehicle?.toJSON() as PatronVehicleDto ?? null;
    }

    //update the is_active status of a vehicle by vehicle id
    async updateVehicleStatus(vehicleId: number, isActive: boolean): Promise<void> {
        await PatronVehicle.update(
            {isActive},
            {where: {id: vehicleId}}
        );
    }

    //delete a vehicle by its ID
    async deleteVehicleById(vehicleId: number): Promise<void> {
        await PatronVehicle.destroy({
            where: {id: vehicleId}
        });
    }
}