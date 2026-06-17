import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class FareRiderCategory extends Model {
    static associate(models: any) {
        FareRiderCategory.belongsTo(models.FareAttribute, {
            foreignKey: {
                name: "fareId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "fareAttribute"
        });
    }
}

FareRiderCategory.init(
    {
        fareCategoryId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        riderCategoryId: {
            type: DataTypes.ENUM("2", "3", "4", "5", "6", "7", "11", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24", "25"),
            allowNull: false,
        },
        riderCategoryDescription: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        price: {
            type: DataTypes.FLOAT,
            allowNull: false
        }
    },
    {
        sequelize,
        modelName: "FareRiderCategory",
        tableName: "fare_rider_categories",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["fare_id"],
                name: 'idx_fareRiderCategories_fareId',
                using: "BTREE"
            }
        ]
    }
);

FareRiderCategory.beforeDestroy(async (_instance, _options) => {
    throw new Error('Cannot delete fare_attributes directly');
});

export default FareRiderCategory;
