import {Transaction} from "sequelize";
import {CalendarServiceDate} from "../pg.db"
import {CalendarServiceDateDto} from "../../util/interface.utility";

export class CalendarServiceDateRepository {
    constructor() {
    }

    async findCalendarServiceDate(whereCondition: Record<string, any>): Promise<CalendarServiceDateDto | null> {

        const shape: CalendarServiceDate | null = await CalendarServiceDate.findOne(whereCondition);

        return shape?.toJSON() as CalendarServiceDateDto ?? null;
    }

    async findCalendarServiceDateByPK(id: number, attributes: Array<string> = []): Promise<CalendarServiceDateDto | null> {
        if (attributes.length > 0) {
            const shape: CalendarServiceDate | null = await CalendarServiceDate.findByPk(id, {attributes: attributes});
            return shape?.toJSON() as CalendarServiceDateDto ?? null;
        }
        const shape: CalendarServiceDate | null = await CalendarServiceDate.findByPk(id);
        return shape?.toJSON() as CalendarServiceDateDto ?? null;
    }

    async findCalendarServiceDates(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<CalendarServiceDateDto>> {
        const shapeList: Array<CalendarServiceDate> = await CalendarServiceDate.findAll(whereConditionPaginatedDtod);
        return shapeList.map(shape => shape.toJSON());
    }

    async deleteCalendarServiceDate(destroyCondition: Record<string, any>): Promise<number> {
        return await CalendarServiceDate.destroy(destroyCondition)
    }

    async countCalendarServiceDates(whereCondition: Record<string, any>): Promise<number> {
        return await CalendarServiceDate.count(whereCondition);
    }

    async updateCalendarServiceDate(shapeToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction | null = null): Promise<void> {
        await CalendarServiceDate.update(shapeToUpdate, {where: whereCondition, transaction});
    }

    async batchImportCalendarServiceDates(calendarServiceDateBatchData: Array<Record<string, any>>, transaction: Transaction | null = null): Promise<Array<Record<string, any>>> {
        if (!calendarServiceDateBatchData?.length) {
            return [];
        }

        const createdCalendarServiceDates: Array<any> = await CalendarServiceDate.bulkCreate(calendarServiceDateBatchData, {
            validate: true,
            ...(transaction ? {transaction} : {}),
            returning: ["calendarServiceDateId"]
        });
        return createdCalendarServiceDates.map(calendarServiceDate => ({calendarServiceDateId: calendarServiceDate.calendarServiceDateId}));

    }
}