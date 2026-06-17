import {Transaction} from "sequelize";
import {sequelize, Trip} from "../pg.db"
import {TripDto} from "../../util/interface.utility";

export class TripRepository {
    constructor() {
    }

    async findTrip(whereCondition: Record<string, any>): Promise<TripDto | null> {

        const trip: Trip | null = await Trip.findOne(whereCondition);

        return trip?.toJSON() as TripDto ?? null;
    }

    async findTripByPK(tripId: number, attributes: Array<string> = []): Promise<TripDto | null> {
        if (attributes.length > 0) {
            const trip: Trip | null = await Trip.findByPk(tripId, {attributes: attributes});
            return trip?.toJSON() as TripDto ?? null;
        }
        const trip: Trip | null = await Trip.findByPk(tripId);
        return trip?.toJSON() as TripDto ?? null;
    }

    async findTrips(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<TripDto>> {
        const tripList: Array<Trip> = await Trip.findAll(whereConditionPaginatedDtod);
        return tripList.map(trip => trip.toJSON());
    }

    async deleteTrip(destroyCondition: Record<string, any>): Promise<number> {
        return await Trip.destroy(destroyCondition)
    }

    async countTrips(whereCondition: Record<string, any>): Promise<number> {
        return await Trip.count(whereCondition);
    }

    async updateTrip(tripToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction): Promise<void> {
        await Trip.update(tripToUpdate, {where: whereCondition, ...(transaction && {transaction})});
    }

    async batchImportTrips(tripBatchData: Array<Record<string, any>>): Promise<Array<Record<string, any>>> {
        if (!tripBatchData?.length) {
            return [];
        }
        const transaction = await sequelize.transaction();
        try {
            const createdTrips: Array<any> = await Trip.bulkCreate(tripBatchData, {
                // validate: true, fields: [],
                transaction,
                returning: ["id", "tripId", "routeId"]
            });
            await transaction.commit();
            return createdTrips.map(trip => ({id: trip.id, tripId: trip.tripId, routeId: trip.routeId}));
        } catch (error: any) {
            await transaction.rollback();
            return [];
        }
    }

    async batchUpsertTrips(
        tripsBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [], transaction: Transaction | null = null
    ): Promise<Map<string, Record<string, any>>> {
        if (!tripsBatchData.length) return new Map();

        let createdTrips: Array<any> = [];

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }

            createdTrips = await Trip.bulkCreate(tripsBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true

            });
        } else {
            // Perform bulk create with duplicate ignoring
            createdTrips = await Trip.bulkCreate(tripsBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }

        return new Map(
            createdTrips.map(trip => [
                trip.tripId,
                {
                    id: trip.id,
                    tripId: trip.tripId,
                    routeId: trip.routeId
                }
            ])
        );
    }


}