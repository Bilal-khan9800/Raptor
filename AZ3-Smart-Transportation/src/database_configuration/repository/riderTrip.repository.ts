import {RiderTripDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";
import {RiderTrip} from "../pg.db"


export class RiderTripRepository {
    constructor() {
    }

    async createRiderTrip(riderTripToCreate: Record<string, any>, associations: Record<string, any>, transaction: Transaction | null = null): Promise<RiderTripDto | null> {
        const createdRiderTrip: RiderTrip = await RiderTrip.create(riderTripToCreate, {
            ...associations,
            ...(transaction && {transaction})
        });
        return createdRiderTrip.toJSON() as RiderTripDto ?? null;
    }

    async findRiderTripByPK(riderTripId: number, attributes: Array<string> = [], include: Array<Record<string, any>> = []): Promise<RiderTripDto | null> {
        if (attributes.length > 0) {
            const riderTrip: RiderTrip | null = await RiderTrip.findByPk(riderTripId, {
                attributes: attributes,
                include: include
            });
            return riderTrip?.toJSON() as RiderTripDto ?? null;
        }
        const riderTrip: RiderTrip | null = await RiderTrip.findByPk(riderTripId, {include: include});
        return riderTrip?.toJSON() as RiderTripDto ?? null;
    }

    async updateRiderTrip(riderTripToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction | null = null): Promise<void> {
        if (transaction) {
            await RiderTrip.update(riderTripToUpdate, {where: whereCondition, transaction});
        } else {
            await RiderTrip.update(riderTripToUpdate, {where: whereCondition});
        }
    }

    async findRiderTrips(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<RiderTripDto>> {
        const riderTripList: Array<RiderTrip> = await RiderTrip.findAll(whereConditionPaginatedDtod);
        return riderTripList.map(riderTrip => riderTrip.toJSON());
    }

    async countRiderTrips(whereCondition: Record<string, any>): Promise<number> {
        return await RiderTrip.count(whereCondition);
    }

    async batchImportRiderTrips(riderTripBatchData: Array<Record<string, any>>, transaction: Transaction): Promise<Array<any>> {
        try {
            const createdRiderTripIds: Array<any> = await RiderTrip.bulkCreate(riderTripBatchData, {
                // validate: true, fields: ["originNode", "destinationNode", "departureTime", "capacity", "maxWait", "status", "driverId", "drouteDbmTag", "drouteName", "departureFlexibility", "fixedRoute"],
                transaction,
                returning: ["rider_trip_id"]
            });
            return createdRiderTripIds.map(riderTrip => riderTrip.riderTripId);
        } catch (error: any) {
            return [];
        }
    }

    async deleteTripPassengers(tripPassengerIds: number[]): Promise<void> {
        const {TripPassenger} = require("../pg.db");
        await TripPassenger.destroy({
            where: {
                tripPassengerId: tripPassengerIds
            }
        });
    }

    async deleteRideMetadata(rideMetadataId: number): Promise<void> {
        const {RideMetadata} = require("../pg.db");
        await RideMetadata.destroy({
            where: {
                rideMetadataId: rideMetadataId
            }
        });
    }

    async deleteRiderTrip(riderTripId: number): Promise<void> {
        await RiderTrip.destroy({
            where: {
                riderTripId: riderTripId
            }
        });
    }
}