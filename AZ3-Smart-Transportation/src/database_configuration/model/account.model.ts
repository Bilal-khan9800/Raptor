import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class Account extends Model {
    static associate(models: any) {
        Account.belongsTo(models.AgencyAccount, {
            foreignKey: {
                name: "agencyAccountId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "agencyAccount"
        });
        Account.belongsTo(models.PatronAccount, {
            foreignKey: {
                name: "patronAccountId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "patronAccount"
        });
        Account.hasMany(models.User, {
            foreignKey: {
                name: "accountId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "users"
        });
        // Account.hasOne(models.User, {
        //     foreignKey: {
        //         name: "accountId",
        //         allowNull: true,
        //         defaultValue: null
        //     },
        //     onDelete: "CASCADE",
        //     as: "user"
        // });
        // Account.hasMany(models.TripResource, {
        //     foreignKey: {
        //         name: "accountId",
        //         allowNull: true,
        //         defaultValue: null
        //     },
        //     onDelete: "CASCADE",
        //     as: "tripResources"
        // });
        Account.hasMany(models.Route, {
            foreignKey: {
                name: "accountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "accountRoutes"
        });
        Account.hasMany(models.CalendarService, {
            foreignKey: {
                name: "accountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "accountCalendarServices"
        });
        Account.hasMany(models.Zone, {
            foreignKey: {
                name: "accountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "accountZones"
        });
        Account.hasMany(models.PatronVehicle, {
            foreignKey: {
                name: "accountId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "accountVehicles",
        });
    }
}

Account.init(
    {
        accountId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true,
            unique: true
        },
        timeZone: {
            type: DataTypes.TEXT,
            allowNull: false,
            defaultValue: "America/Los_Angeles"
        },
    },
    {
        sequelize,
        modelName: "Account",
        tableName: "accounts",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["agency_account_id"],
                name: 'idx_accounts_agencyAccountId',
                using: "BTREE"
            },
            {
                fields: ["patron_account_id"],
                name: 'idx_accounts_patronAccountId',
                using: "BTREE"
            }
        ],
        validate: {
            patron_agency_fk_check() {
                if (
                    !(
                        (this.patronAccountId !== null && this.agencyAccountId === null) ||
                        (this.agencyAccountId !== null && this.patronAccountId === null)
                    )
                ) {
                    throw new Error('Invalid combination of patronAccountId or agencyAccountId');
                }
            },
        }
    }
);

export default Account;
