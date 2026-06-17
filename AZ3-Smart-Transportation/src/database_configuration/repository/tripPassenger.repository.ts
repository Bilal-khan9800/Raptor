import {Transaction} from "sequelize";
import {TripPassenger} from "../pg.db";
import {TripPassengerDto} from "../../util/interface.utility";

export class TripPassengerRepository {
    constructor() {
    }

    async findTripPassengers(whereConditionPaginatedDtod: Record<string, any>): Promise<TripPassengerDto[]> {
        const tripPassengersList: Array<TripPassenger> = await TripPassenger.findAll(whereConditionPaginatedDtod);

        return tripPassengersList.map(tripPassenger => tripPassenger.toJSON());
    }

    async deleteTripPassengers(destroyCondition: Record<string, any>, transaction: Transaction | null = null): Promise<number> {
        return await TripPassenger.destroy({
            ...destroyCondition,
            ...(transaction ? {transaction} : {})
        })
    }

    async batchImportPassengerRoutes(passengerRouteBatchData: Array<Record<string, any>>, transaction: Transaction): Promise<Array<any>> {
        const createdPassengerRouteIds: Array<any> = await TripPassenger.bulkCreate(passengerRouteBatchData, {
            // validate: true, fields: [],
            transaction,
            returning: ["trip_passenger_id"]
        });
        return createdPassengerRouteIds.map(passengerRoute => passengerRoute.tripPassengerId);
    }

    // async batchImportPassengerRoutes(passengerRouteBatchData: Array<Record<string, any>>, transaction: Transaction, opType: string): Promise<Array<any>> {
    //     let options: any = {
    //         transaction,
    //         returning: ["trip_passenger_id"]
    //     }
    //     if (opType === "update") {
    //         options["updateOnDuplicate"] = ["distance", "duration"]
    //         options["conflictAttributes"] = ["originNodeId", "destinationNodeId"]
    //     } else {
    //         options["ignoreDuplicates"] = true
    //     }
    //     const createdPassengerRouteIds: Array<any> = await TripPassenger.bulkCreate(passengerRouteBatchData, options);
    //
    //     return createdPassengerRouteIds.map(passengerRoute => passengerRoute.tripPassengerId);
    //
    // }


}