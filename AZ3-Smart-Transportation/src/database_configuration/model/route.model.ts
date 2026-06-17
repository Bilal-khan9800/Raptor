import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class Route extends Model {
    static associate(models: any) {
        Route.hasMany(models.Trip, {
            foreignKey: {
                name: "routeId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "trips"
        });
        Route.belongsTo(models.Account, {
            foreignKey: {
                name: "accountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "routeAccount"
        });
        Route.hasMany(models.FareRule, {
            foreignKey: {
                name: "routeId",
                allowNull: true,
                defaultValue: null,
            },
            onDelete: "CASCADE",
            as: "fareRules"
        });
    }
}

Route.init(
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        routeId: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        routeLongName: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        routeShortName: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        routeDescription: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        routeColor: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        routeType: {
            type: DataTypes.ENUM("TRAM_STREETCAR_RAIL(LIGHT)", "SUBWAY_METRO", "RAIL(LONG)", "BUS(LONG)", "FERRY", "TRAM", "LIFT(AERIAL)", "FUNICULAR", "TROLLEYBUS", "MONORAIL", "FLEXIBLE_CAR_ROUTE"),
            allowNull: false
        },
        category: {
            type: DataTypes.ENUM("INTERREGIONAL OR INTERCITY", "REGIONAL", "LOCAL", "COMMUNITY", "CONNECTOR"),
            allowNull: true,
            defaultValue: null
        },
        subCategory: {
            type: DataTypes.ENUM("INTERREGIONAL OR INTERCITY", "REGIONAL ALL DAY", "REGIONAL PEAK", "REGIONAL OWL", "LOCAL ALL DAY", "LOCAL PEAK", "LOCAL OWL", "COMMUNITY ALL DAY", "COMMUNITY SPECIAL", "COMMUNITY ONDEMAND", "FIRST LAST MILE CONNECTOR"),
            allowNull: true,
            defaultValue: null
        },
        runningWay: {
            type: DataTypes.ENUM("FULLY/PRIMARILY DEDICATED", "LIMITED DEDICATED: HIGHWAY/HOV", "LIMITED DEDICATED: LOCAL ROADWAY", "SHARED, WITH SIGNAL PRIORITY", "SHARED, NO PRIORITY"),
            allowNull: true,
            defaultValue: null
        },
        dbmTag: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        isOutOfService: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
            allowNull: false
        }
    },
    {
        sequelize,
        modelName: "Route",
        tableName: "routes",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                fields: ['route_id', 'account_id'],
                name: 'unique_routes_routeId_accountId',
                using: "BTREE"
            },
            // Note: idx_routes_isOutOfService already exists from previous migration
            {
                fields: ['account_id', 'is_out_of_service'],
                name: 'idx_routes_accountId_isOutOfService',
                using: "BTREE"
            }
        ]
    }
);


export default Route;
