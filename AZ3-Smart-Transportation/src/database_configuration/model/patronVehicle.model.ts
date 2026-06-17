import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class PatronVehicle extends Model {
    static associate(models: any) {
        PatronVehicle.belongsTo(models.Account, {  // <-- reference Account model
            foreignKey: {
                name: "accountId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "account"
        });
    }
}

PatronVehicle.init(
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        vehicleDescription: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        capacity: {
            type: DataTypes.SMALLINT,
            allowNull: false,
            defaultValue: 1
        },
        isActive: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        accountId: {  // <-- updated to match migration
            type: DataTypes.INTEGER,
            allowNull: false,
            field: "account_id"
        }
    },
    {
        sequelize,
        modelName: "PatronVehicle",
        tableName: "patron_vehicles",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                name: "idx_patronVehicles_accountId",
                fields: ["account_id"],
                using: "BTREE",
            },
            {
                name: "idx_patronVehicles_isActive",
                fields: ["is_active"],
                using: "BTREE",
                where: {
                    is_active: true
                }
            },
        ]
    }
);


export default PatronVehicle;
