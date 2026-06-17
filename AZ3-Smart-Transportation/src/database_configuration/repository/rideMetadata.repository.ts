import {RideMetadataDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";
import {RideMetadata} from "../pg.db"


export class RideMetadataRepository {
    constructor() {
    }

    async createRideMetadata(rideMetadataToCreate: Record<string, any>, associations: Record<string, any> = {}, transaction: Transaction | null = null): Promise<RideMetadataDto | null> {
        const createdRideMetadata: RideMetadata = await RideMetadata.create(rideMetadataToCreate, {
            ...associations,
            ...(transaction && {transaction})
        });
        return createdRideMetadata.toJSON() as RideMetadataDto ?? null;
    }

    async findRideMetadataByPK(rideMetadataId: number, attributes: Array<string> = [], include: Array<Record<string, any>> = []): Promise<RideMetadataDto | null> {
        if (attributes.length > 0) {
            const rideMetadata: RideMetadata | null = await RideMetadata.findByPk(rideMetadataId, {
                attributes: attributes,
                include: include
            });
            return rideMetadata?.toJSON() as RideMetadataDto ?? null;
        }
        const rideMetadata: RideMetadata | null = await RideMetadata.findByPk(rideMetadataId, {
            include: include
        });
        return rideMetadata?.toJSON() as RideMetadataDto ?? null;
    }

    async findRideMetadataByRiderTripId(riderTripId: number, attributes: Array<string> = [], include: Array<Record<string, any>> = []): Promise<RideMetadataDto | null> {
        const query: Record<string, any> = {
            where: {riderTripId},
            include: include
        };
        if (attributes.length > 0) {
            query.attributes = attributes;
        }
        const rideMetadata: RideMetadata | null = await RideMetadata.findOne(query);
        return rideMetadata?.toJSON() as RideMetadataDto ?? null;
    }

    async updateRideMetadata(rideMetadataToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction | null = null): Promise<void> {
        if (transaction) {
            await RideMetadata.update(rideMetadataToUpdate, {where: whereCondition, transaction});
        } else {
            await RideMetadata.update(rideMetadataToUpdate, {where: whereCondition});
        }
    }

    async findRideMetadataList(whereConditionPaginatedData: Record<string, any>): Promise<Array<RideMetadataDto>> {
        const rideMetadataList: Array<RideMetadata> = await RideMetadata.findAll(whereConditionPaginatedData);
        return rideMetadataList.map(rideMetadata => rideMetadata.toJSON());
    }

    async countRideMetadata(whereCondition: Record<string, any>): Promise<number> {
        return await RideMetadata.count(whereCondition);
    }
}
