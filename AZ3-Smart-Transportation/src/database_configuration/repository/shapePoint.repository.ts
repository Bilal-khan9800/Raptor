import {Transaction} from "sequelize";
import {ShapePoint} from "../pg.db"
import {ShapePointDto} from "../../util/interface.utility";

export class ShapePointRepository {
    constructor() {
    }

    async findShapePoint(whereCondition: Record<string, any>): Promise<ShapePointDto | null> {

        const shape: ShapePoint | null = await ShapePoint.findOne(whereCondition);

        return shape?.toJSON() as ShapePointDto ?? null;
    }

    async findShapePointByPK(id: number, attributes: Array<string> = []): Promise<ShapePointDto | null> {
        if (attributes.length > 0) {
            const shape: ShapePoint | null = await ShapePoint.findByPk(id, {attributes: attributes});
            return shape?.toJSON() as ShapePointDto ?? null;
        }
        const shape: ShapePoint | null = await ShapePoint.findByPk(id);
        return shape?.toJSON() as ShapePointDto ?? null;
    }

    async findShapePoints(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<ShapePointDto>> {
        const shapeList: Array<ShapePoint> = await ShapePoint.findAll(whereConditionPaginatedDtod);
        return shapeList.map(shape => shape.toJSON());
    }

    async deleteShapePoint(destroyCondition: Record<string, any>): Promise<number> {
        return await ShapePoint.destroy(destroyCondition)
    }

    async countShapePoints(whereCondition: Record<string, any>): Promise<number> {
        return await ShapePoint.count(whereCondition);
    }

    async updateShapePoint(shapeToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction): Promise<void> {
        await ShapePoint.update(shapeToUpdate, {where: whereCondition, transaction});
    }

    async batchImportShapePoints(shapeBatchData: Array<Record<string, any>>, transaction: Transaction | null = null): Promise<Array<Record<string, any>>> {
        if (!shapeBatchData?.length) {
            return [];
        }

        const createdShapePoints: Array<any> = await ShapePoint.bulkCreate(shapeBatchData, {
            validate: true,
            ...(transaction ? {transaction} : {}),
            returning: ["shapePointId"]
        });
        return createdShapePoints.map(shapePoint => ({
            shapePointId: shapePoint.shapePointId,
            sequence: shapePoint.sequence
        }));
    }
}