import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class RiderTrip extends Model {
    static associate(models: any) {
        RiderTrip.belongsTo(models.PatronAccount, {
            foreignKey: {name: "patronId", allowNull: false},
            onDelete: "CASCADE",
            as: "patronAccount",
        });
        RiderTrip.belongsTo(models.AgencyNode, {
            foreignKey: {name: "riderOriginNode", allowNull: true},
            onDelete: "SET NULL",
            as: "riderOriginAgencyNode",
        });
        RiderTrip.belongsTo(models.AgencyNode, {
            foreignKey: {name: "riderDestinationNode", allowNull: true},
            onDelete: "SET NULL",
            as: "riderDestinationAgencyNode",
        });
        RiderTrip.hasMany(models.TripPassenger, {
            sourceKey: "riderTripId",
            foreignKey: {name: "riderTripId", allowNull: false},
            onDelete: "RESTRICT",
            as: "tripPassengers",
        });
        RiderTrip.hasOne(models.RideMetadata, {
            sourceKey: "riderTripId",
            foreignKey: {name: "riderTripId", allowNull: false},
            onDelete: "CASCADE",
            as: "rideMetadata",
        });
    }
}

RiderTrip.init(
    {
        riderTripId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true,
        },
        originAddress: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        destinationAddress: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        departureTime: {
            type: DataTypes.DATE,
            allowNull: true,
            get() {
                const rawValue = this.getDataValue("departureTime");
                return rawValue ? rawValue.toISOString() : null;
            }
        },
        arrivalTime: {
            type: DataTypes.DATE,
            allowNull: true,
            get() {
                const rawValue = this.getDataValue("arrivalTime");
                return rawValue ? rawValue.toISOString() : null;
            }
        },
        status: {
            type: DataTypes.ENUM("PENDING", "SCHEDULED", "UNDERWAY"),
            allowNull: false,
            defaultValue: "PENDING",
        },
        dbmTag: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        timeFlexibility: {
            type: DataTypes.SMALLINT,
            allowNull: true,
        },
        riderOriginNode: {
            type: DataTypes.INTEGER,
            allowNull: true,
        },
        riderDestinationNode: {
            type: DataTypes.INTEGER,
            allowNull: true,
        },
        originSearchBasis: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: "Address",
        },
        destinationSearchBasis: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: "Address",
        },
        originalDepartureTime: {
            type: DataTypes.TIME,
            allowNull: true,
            comment: "Original departure time shown on search results card (HH:mm:ss format)",
        },
        originalArrivalTime: {
            type: DataTypes.TIME,
            allowNull: true,
            comment: "Original arrival time shown on search results card (HH:mm:ss format)",
        },
    },
    {
        sequelize,
        modelName: "RiderTrip",
        tableName: "rider_trips",
        paranoid: false,
        timestamps: false,
        underscored: true,
    }
);

export default RiderTrip;
