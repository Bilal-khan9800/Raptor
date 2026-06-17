import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class FareAttribute extends Model {
    static associate(models: any) {
        FareAttribute.belongsTo(models.AgencyAccount, {
            foreignKey: {
                name: "agencyAccountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "agencyAccount"
        });
        FareAttribute.hasMany(models.FareRule, {
            sourceKey: "fareId",
            foreignKey: {
                name: "fareId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "fareRules"
        });
        FareAttribute.hasMany(models.FareRiderCategory, {
            sourceKey: "fareId",
            foreignKey: {
                name: "fareId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "fareCategories"
        });
    }
}

FareAttribute.init(
    {
        fareId: {
            type: DataTypes.STRING,
            allowNull: false,
            primaryKey: true,
        },
        price: {
            type: DataTypes.FLOAT,
            allowNull: false
        },
        currencyType: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        paymentMethod: {
            type: DataTypes.ENUM("ON_BOARD", "BEFORE_BOARD"),
            allowNull: false,
        },
        transfersAllowed: {
            type: DataTypes.ENUM("NO_TRANSFER", "TRANSFER_ONCE", "TRANSFER_TWICE", "UNLIMITED_TRANSFERS"),
            allowNull: false,
        },
        transferDuration: {
            type: DataTypes.INTEGER,
            allowNull: true
        }
    },
    {
        sequelize,
        modelName: "FareAttribute",
        tableName: "fare_attributes",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                fields: ['fare_id', 'agency_account_id'],
                name: 'unique_fareAttributes_fareId_agencyAccountId',
                using: "BTREE"
            },
            {
                fields: ["agency_account_id"],
                name: 'idx_fareAttributes_agencyAccountId',
                using: "BTREE"
            }
        ]

    }
);

FareAttribute.beforeDestroy(async (_instance, _options) => {
    throw new Error('Cannot delete fare_attributes directly');
});

export default FareAttribute;
