import {Transaction} from "sequelize";
import {Shape} from "../pg.db"
import {ShapeDto} from "../../util/interface.utility";

export class ShapeRepository {
    constructor() {
    }

    async findShape(whereCondition: Record<string, any>): Promise<ShapeDto | null> {

        const shape: Shape | null = await Shape.findOne(whereCondition);

        return shape?.toJSON() as ShapeDto ?? null;
    }

    async createShape(shapeToCreate: Record<string, any>, associations: Record<string, any>): Promise<ShapeDto | null> {
        const createdShape: Shape | null = await Shape.create(shapeToCreate, associations);
        return createdShape?.toJSON() as ShapeDto ?? null;
    }


    async findShapeByPK(shapeId: number, attributes: Array<string> = [], associations: Record<string, any> = {}): Promise<ShapeDto | null> {
        const shape: Shape | null = await Shape.findByPk(shapeId, {
                ...(attributes.length && {attributes: attributes}),
                ...(Object.keys(associations).length && {associations: associations})
            }
        );
        return shape?.toJSON() as ShapeDto ?? null;
    }

    async findShapes(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<ShapeDto>> {
        const shapeList: Array<Shape> = await Shape.findAll(whereConditionPaginatedDtod);
        return shapeList.map(shape => shape.toJSON());
    }

    async deleteShape(destroyCondition: Record<string, any>): Promise<number> {
        return await Shape.destroy(destroyCondition)
    }

    async countShapes(whereCondition: Record<string, any>): Promise<number> {
        return await Shape.count(whereCondition);
    }

    async updateShape(shapeToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction): Promise<void> {
        await Shape.update(shapeToUpdate, {where: whereCondition, transaction});
    }

    async batchImportShapes(shapeBatchData: Array<Record<string, any>>, transaction: Transaction | null = null): Promise<Map<string, Record<string, any>>> {
        if (!shapeBatchData?.length) {
            return new Map();
        }

        const createdShapes: Array<any> = await Shape.bulkCreate(shapeBatchData, {
            ...(transaction ? {transaction} : {}),
            ignoreDuplicates: true,
            validate: true,
            returning: ["id", "shapeId", "accountId"]
        });

        return new Map(
            createdShapes.map(shape => [
                shape.shapeId,
                {
                    id: shape.id,
                    accountId: shape.accountId
                }
            ])
        );

    }
}