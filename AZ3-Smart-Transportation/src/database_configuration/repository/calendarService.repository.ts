import {CalendarService, sequelize} from "../pg.db"
import {CalendarServiceDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class CalendarServiceRepository {
    constructor() {
    }

    async findAllCalendarServices(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<CalendarServiceDto>> {
        const calendarServiceList: CalendarService[] = await CalendarService.findAll(whereConditionPaginatedDtod);
        return calendarServiceList.map(calendarService => calendarService.toJSON());
    }

    async createCalendarService(calendarServiceToCreate: Record<string, any>, associations: Record<string, any>): Promise<CalendarServiceDto> {
        const createdCalendarService: CalendarService | null = await CalendarService.create(calendarServiceToCreate, associations);
        return createdCalendarService?.toJSON() as CalendarServiceDto ?? null;
    }

    async updateCalendarService(calendarServiceToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
        await CalendarService.update(calendarServiceToUpdate, {where: whereCondition});
    }

    async deleteCalendarService(destroyCondition: Record<string, any>): Promise<number> {
        return await CalendarService.destroy(destroyCondition)
    }

    async findCalendarService(whereCondition: Record<string, any>): Promise<CalendarServiceDto | null> {
        const calendarService: CalendarService | null = await CalendarService.findOne(whereCondition);
        return calendarService?.toJSON() as CalendarServiceDto ?? null;
    }

    async countCalendarServices(whereCondition: Record<string, any>): Promise<number> {
        return await CalendarService.count(whereCondition);
    }

    async batchImportCalendarServices(calendarServices: Array<Record<string, any>>, transaction: Transaction | null = null): Promise<Map<string, Record<string, any>>> {

        if (!calendarServices?.length) {
            return new Map();
        }

        if (!transaction) {
            transaction = await sequelize.transaction();
        }
        try {
            const createdServiceIds: Array<any> = await CalendarService.bulkCreate(calendarServices, {
                // validate: true, fields: ["originNode", "destinationNode", "departureTime", "capacity", "maxWait", "status", "driverId", "drouteDbmTag", "drouteName", "departureFlexibility", "fixedRoute"],
                transaction,
                returning: ["id", "calendarServiceId"]
            });
            await transaction.commit();
            // return createdServiceIds.map(calendarService => {
            //     return {calendarServiceId: calendarService.calendarServiceId, id: calendarService.id};
            // });

            return new Map(
                createdServiceIds.map(calendarService => [
                    calendarService.calendarServiceId,
                    {
                        id: calendarService.id,
                    }
                ])
            );
        } catch (error: any) {
            await transaction.rollback();
            return new Map();
        }
    }

    async batchUpsertCalendarServices(
        calendarServiceBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [],
        transaction: Transaction | null = null
    ): Promise<Map<string, Record<string, any>>> {
        if (!calendarServiceBatchData.length) new Map();

        let createdCalendarServices: Array<any> = [];
        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }
            createdCalendarServices = await CalendarService.bulkCreate(calendarServiceBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        } else {
            createdCalendarServices = await CalendarService.bulkCreate(calendarServiceBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }

        return new Map(
            createdCalendarServices.map(calendarService => [
                calendarService.calendarServiceId,
                {
                    id: calendarService.serviceId,
                    accountId: calendarService.accountId
                }
            ])
        );
    }
}