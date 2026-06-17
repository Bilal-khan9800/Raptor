import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class AgencyAccount extends Model {
    static associate(models: any) {
        // AgencyAccount.belongsTo(models.RatePlan, {
        //     foreignKey: {
        //         name: "ratePlanId",
        //         allowNull: true,
        //         defaultValue: null
        //     },
        //     onDelete: "RESTRICT",
        //     as: "ratePlan"
        // });
        AgencyAccount.hasOne(models.Account, {
            foreignKey: {
                name: "agencyAccountId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "account"
        });
        AgencyAccount.hasMany(models.AgencyNode, {
            sourceKey: "agencyAccountId",
            foreignKey: {
                name: "agencyAccountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "agencyNodes"
        });
        // AgencyAccount.hasMany(models.NodeTemplate, {
        //     sourceKey: "agencyAccountId",
        //     foreignKey: {
        //         name: "agencyAccountId",
        //         allowNull: false
        //     },
        //     onDelete: "CASCADE",
        //     as: "nodeTemplates"
        // });
        AgencyAccount.hasMany(models.FareAttribute, {
            sourceKey: "agencyAccountId",
            foreignKey: {
                name: "agencyAccountId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "fareAttributes"
        });
    }
}

AgencyAccount.init(
    {
        agencyAccountId: {
            type: DataTypes.TEXT,
            allowNull: false,
            primaryKey: true,
        },
        agencyName: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        // agencyShortName: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        // },
        // address: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        // },
        clipperCode: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        // timeZone: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        // },
        phoneNumber: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null
        },
        // agencyFareUrl: {
        //     type: DataTypes.TEXT,
        //     allowNull: true
        // }
        lastUpdatedDate: {
            type: DataTypes.DATE,
            allowNull: false,
            get() {
                const rawValue = this.getDataValue("lastUpdatedDate");
                return rawValue ? rawValue.toISOString() : null;
            }
        },
        agencyLogo: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null
        },
        isOutOfService: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
            allowNull: false
        },
        isGtfs: {
            type: DataTypes.BOOLEAN,
            defaultValue: true,
            allowNull: false
        }
    },
    {
        sequelize,
        modelName: "AgencyAccount",
        tableName: "agency_accounts",
        paranoid: false,
        timestamps: false,
        underscored: true,
    }
);


export default AgencyAccount;