import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class FareRule extends Model {
    static associate(models: any) {
        FareRule.belongsTo(models.FareAttribute, {
            foreignKey: {
                name: "fareId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "fareAttribute"
        });
        FareRule.belongsTo(models.Route, {
            foreignKey: {
                name: "routeId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "route"
        });
        FareRule.belongsTo(models.Zone, {
            foreignKey: {
                name: "originZoneId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "originZone"
        });
        FareRule.belongsTo(models.Zone, {
            foreignKey: {
                name: "containsId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "fareClassZone"
        });
        FareRule.belongsTo(models.Zone, {
            foreignKey: {
                name: "destinationZoneId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "destinationZone"
        });
    }
}

FareRule.init(
    {
        fareRuleId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
    },
    {
        sequelize,
        modelName: "FareRule",
        tableName: "fare_rules",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ['contains_id'],
                name: 'fki_fareRules_containsZoneId',
                using: 'BTREE'
            },
            {
                fields: ['destination_zone_id'],
                name: 'fki_fareRules_destinationZoneId',
                using: 'BTREE'
            },
            {
                fields: ['fare_id'],
                name: 'fki_fareRules_fareId',
                using: 'BTREE'
            },
            {
                fields: ['origin_zone_id'],
                name: 'fki_fareRules_originZoneId',
                using: 'BTREE'
            },
            {
                fields: ['route_id'],
                name: 'fki_fareRules_routeId',
                using: 'BTREE'
            }
        ]
    }
);

FareRule.beforeDestroy(async (_instance, _options) => {
    throw new Error('Cannot delete fare_rules directly');
});

export default FareRule;
