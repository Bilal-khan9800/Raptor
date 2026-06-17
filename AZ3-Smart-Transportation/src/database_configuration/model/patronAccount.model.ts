import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class PatronAccount extends Model {
    static associate(models: any) {
        // PatronAccount.belongsTo(models.RatePlan, {
        //     foreignKey: {
        //         name: "ratePlanId",
        //         allowNull: true,
        //         defaultValue: null
        //     },
        //     onDelete: "RESTRICT",
        //     as: "ratePlan"
        // });
        PatronAccount.hasMany(models.RiderTrip, {
            foreignKey: {
                name: "patronId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "riderTrips"
        });
        PatronAccount.hasOne(models.Account, {
            foreignKey: {
                name: "patronAccountId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "account"
        });
        PatronAccount.hasMany(models.SavedAddress, {
            foreignKey: {
                name: "patronId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "savedAddresses"
        });
        PatronAccount.hasOne(models.PaymentInformation, {
            foreignKey: {
                name: "patronAccountId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "paymentInformation",
        });

    }
}

PatronAccount.init(
    {
        patronAccountId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        firstName: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        lastName: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        address: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        city: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        stateProvince: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        zipPostalCode: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        phoneNumber: {
            type: DataTypes.TEXT,
            allowNull: false,
            unique: true
        },
        // timeZone: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        // },
        fareCategory: {
            type: DataTypes.ENUM("Adult", "Child", "Youth/Student", "Senior", "Disabled"),
            allowNull: false,
            defaultValue: "Adult"
        },
        profilePicture: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null
        },
        currentBalance: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0
        },
        co2EmissionReduced: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0
        },
        transitMiles: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        },
        createdAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }
    },
    {
        sequelize,
        modelName: "PatronAccount",
        tableName: "patron_accounts",
        paranoid: false,
        timestamps: true,
        createdAt: true,
        updatedAt: false,
        deletedAt: false,
        underscored: true,
    }
);

export default PatronAccount;