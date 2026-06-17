import {Zone} from "../pg.db"
import {ZoneDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class ZonesRepository {
    constructor() {
    }

    async findAllZones(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<ZoneDto>> {
        const zonesList: Zone[] = await Zone.findAll(whereConditionPaginatedDtod);
        return zonesList.map(Zone => Zone.toJSON());
    }

    async createZone(zonesToCreate: Record<string, any>, associations: Record<string, any>): Promise<ZoneDto> {
        const createdZones: Zone | null = await Zone.create(zonesToCreate, associations);
        return createdZones?.toJSON() as ZoneDto ?? null;
    }

    async upsertZone(
        zoneToCreateUpdate: Record<string, any>,
        associations: Record<string, any> = {},
        transaction: Transaction | null = null
    ): Promise<ZoneDto> {
        const [createZone] = await Zone.upsert(
            zoneToCreateUpdate,
            {
                ...associations,  // Include associations properly
                ...(transaction ? {transaction} : {}), // Conditionally add transaction
            }
        );

        return createZone?.toJSON() as ZoneDto;
    }

    async updateZones(zonesToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
        await Zone.update(zonesToUpdate, {where: whereCondition});
    }

    async deleteZones(destroyCondition: Record<string, any>): Promise<number> {
        return await Zone.destroy(destroyCondition)
    }

    async findZone(whereCondition: Record<string, any>): Promise<ZoneDto | null> {
        const zoneService: Zone | null = await Zone.findOne(whereCondition);
        return zoneService?.toJSON() as ZoneDto ?? null;
    }

    async countZones(whereCondition: Record<string, any>): Promise<number> {
        return await Zone.count(whereCondition);
    }

    async batchUpsertZones(
        zoneBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [],
        transaction: Transaction | null = null
    ): Promise<Record<string, any>[]> {
        if (!zoneBatchData.length) return [];

        let createdZones: Array<any> = [];

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }

            createdZones = await Zone.bulkCreate(zoneBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true

            });
        } else {
            // Perform bulk create with duplicate ignoring
            createdZones = await Zone.bulkCreate(zoneBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }

        // Return selected attributes
        return createdZones.map(createdZone => {
            const result: Record<string, any> = {};
            returnAttributes.forEach(attr => {
                result[attr] = createdZone[attr];
            });
            return result;
        });
    }
}