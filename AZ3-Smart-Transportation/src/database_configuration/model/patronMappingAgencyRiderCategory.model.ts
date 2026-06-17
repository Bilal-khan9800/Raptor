import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class PatronMappingAgencyRiderCategory extends Model {
    static associate(models: any) {
        PatronMappingAgencyRiderCategory.belongsTo(models.AgencyAccount, {
            foreignKey: {
                name: "agencyAccountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "agencyAccount"
        });
    }
}

PatronMappingAgencyRiderCategory.init(
    {
        patronMappingCategoryId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        patronFareCategory: {
            type: DataTypes.ENUM("Adult", "Child", "Youth/Student", "Senior", "Disabled"),
            allowNull: false
        },
        riderCategoryId: {
            type: DataTypes.ENUM("2", "3", "4", "5", "6", "7", "11", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24", "25"),
            allowNull: false
        },
    },
    {
        sequelize,
        modelName: "PatronMappingAgencyRiderCategory",
        tableName: "patron_to_agency_fare_category_map",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                fields: ["agency_account_id", "rider_category_id", "patron_fare_category"],
                name: "unique_PatronMappingAgencyRiderCategory_agencyAccountId_riderCategoryId_patronFareCategory",
                using: "BTREE"
            }
        ]
    }
);


export default PatronMappingAgencyRiderCategory;
