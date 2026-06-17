import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class Zone extends Model {
    static associate(models: any) {
        Zone.hasMany(models.FareRule, {
            sourceKey: "zoneId",
            foreignKey: {
                name: "originZoneId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "originZoneFareRules"
        });
        Zone.hasMany(models.FareRule, {
            sourceKey: "zoneId",
            foreignKey: {
                name: "destinationZoneId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "destinationZoneFareRules"
        });
        Zone.hasMany(models.FareRule, {
            sourceKey: "zoneId",
            foreignKey: {
                name: "containsId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "fareClassZoneFareRules"
        });
        Zone.hasMany(models.AgencyNode, {
            sourceKey: "zoneId",
            foreignKey: {
                name: "zoneId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "RESTRICT",
            as: "agencyNodes"
        });
        Zone.belongsTo(models.Account, {
            foreignKey: {
                name: "accountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "zoneAccount"
        });
    }
}

Zone.init(
    {
        zoneId: {
            type: DataTypes.STRING,
            allowNull: false,
            primaryKey: true,
        },
        zoneName: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null
        }
    },
    {
        sequelize,
        modelName: "Zone",
        tableName: "zones",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                fields: ['zone_id', 'account_id'],
                name: 'unique_zones_zoneId_accountId',
                using: "BTREE"
            }
        ]
    }
);

Zone.beforeDestroy(async (_instance, _options) => {
    throw new Error('Cannot delete zones directly');
});

export default Zone;
