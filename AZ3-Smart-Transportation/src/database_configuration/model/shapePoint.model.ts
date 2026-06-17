import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class ShapePoint extends Model {
    static associate(models: any) {
        ShapePoint.belongsTo(models.Shape, {
            foreignKey: {
                name: "shapeId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "parentShape"
        });
    }
}

ShapePoint.init(
    {
        shapePointId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        latitude: {
            type: DataTypes.FLOAT,
            allowNull: false
        },
        longitude: {
            type: DataTypes.FLOAT,
            allowNull: false
        },
        distanceTravelled: {
            type: DataTypes.FLOAT,
            allowNull: true,
            defaultValue: null
        },
        sequence: {
            type: DataTypes.INTEGER,
            allowNull: false
        }

    },
    {
        sequelize,
        modelName: "ShapePoint",
        tableName: "shape_points",
        paranoid: false,
        timestamps: false,
        underscored: true,
    }
);


export default ShapePoint;
