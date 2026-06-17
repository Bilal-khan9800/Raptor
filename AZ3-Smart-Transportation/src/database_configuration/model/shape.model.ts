import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class Shape extends Model {
    static associate(models: any) {
        Shape.belongsTo(models.Account, {
            foreignKey: {
                name: "accountId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "account"
        });
        Shape.hasMany(models.ShapePoint, {
            foreignKey: {
                name: "shapeId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "shapePoints"
        });
    }
}

Shape.init(
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        shapeId: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        accountId: {
            type: DataTypes.INTEGER,
            allowNull: false
        }
    },
    {
        sequelize,
        modelName: "Shape",
        tableName: "shapes",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                name: "unique_shapes_shapeId_accountId",
                fields: ['shape_id', 'account_id']
            }
        ]
    }
);


export default Shape;
