import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class RideMetadata extends Model {
    static associate(models: any) {
        RideMetadata.belongsTo(models.RiderTrip, {
            foreignKey: {name: "riderTripId", allowNull: false},
            onDelete: "CASCADE",
            as: "riderTrip",
        });
    }
}

RideMetadata.init(
    {
        rideMetadataId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true,
            field: "ride_metadata_id",
        },
        riderTripId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: "rider_trip_id",
        },
        fareData: {
            type: DataTypes.JSONB,
            allowNull: false,
            defaultValue: {},
            field: "fare_data",
            comment: "Stores fare information for primary, secondary, and tertiary legs. Structure: { primary: number, secondary: number, tertiary: number }",
        },
        durationData: {
            type: DataTypes.JSONB,
            allowNull: false,
            defaultValue: {},
            field: "duration_data",
            comment: "Stores access duration in minutes for pre-transit, transfer, and post-transit sections. Structure: { preTransit: number, transfer1: number, transfer2: number, postTransit: number }",
        },
        distanceData: {
            type: DataTypes.JSONB,
            allowNull: false,
            defaultValue: {},
            field: "distance_data",
            comment: "Stores access distance in kilometers for pre-transit, transfer, and post-transit sections. Structure: { preTransit: number, transfer1: number, transfer2: number, postTransit: number }",
        },
        originMode: {
            type: DataTypes.ENUM("drive", "walk"),
            allowNull: true,
            field: "origin_mode",
            comment: "Access mode for first mile: drive, walk, or null when not applicable",
        },
        destinationMode: {
            type: DataTypes.ENUM("drive", "walk"),
            allowNull: true,
            field: "destination_mode",
            comment: "Access mode for last mile: drive, walk, or null when not applicable",
        },
        startRideName: {
            type: DataTypes.STRING,
            allowNull: true,
            field: "start_ride_name",
            comment: "Chosen ride-on-demand provider for origin (uber|lyft|waymo)",
        },
        endRideName: {
            type: DataTypes.STRING,
            allowNull: true,
            field: "end_ride_name",
            comment: "Chosen ride-on-demand provider for destination (uber|lyft|waymo)",
        },
    },
    {
        sequelize,
        modelName: "RideMetadata",
        tableName: "ride_metadata",
        indexes: [
            {
                fields: ["fare_data"],
                name: "idx_rideMetadata_fareData",
                using: "GIN",
            },
            {
                fields: ["duration_data"],
                name: "idx_rideMetadata_durationData",
                using: "GIN",
            },
            {
                fields: ["distance_data"],
                name: "idx_rideMetadata_distanceData",
                using: "GIN",
            },
        ],
        paranoid: false,
        timestamps: true,
        underscored: true,
    }
);

export default RideMetadata;
