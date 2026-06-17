"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Step 1: Remove the three fare columns from rider_trips table
        await queryInterface.removeColumn("rider_trips", "p_fare");
        await queryInterface.removeColumn("rider_trips", "s_fare");
        await queryInterface.removeColumn("rider_trips", "t_fare");

        // Step 2: Create the new ride_metadata table
        await queryInterface.createTable("ride_metadata", {
            ride_metadata_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            rider_trip_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                references: {
                    model: "rider_trips",
                    key: "rider_trip_id",
                },
                onDelete: "CASCADE",
                onUpdate: "CASCADE",
            },
            fare_data: {
                type: Sequelize.JSONB,
                allowNull: false,
                defaultValue: {},
                comment:
                    "Stores fare information for primary (p), secondary (s), and tertiary (t) legs. Structure: { primary: number, secondary: number, tertiary: number }",
            },
            walk_duration_data: {
                type: Sequelize.JSONB,
                allowNull: false,
                defaultValue: {},
                comment:
                    "Stores walk duration in minutes for pre-transit walk, post-transit walk, and transfer walks. Structure: { preTransit: number, transfer1: number, transfer2: number, postTransit: number }",
            },
            walk_distance_data: {
                type: Sequelize.JSONB,
                allowNull: false,
                defaultValue: {},
                comment:
                    "Stores walk distance in kilometers for pre-transit walk, post-transit walk, and transfer walks. Structure: { preTransit: number, transfer1: number, transfer2: number, postTransit: number }",
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.fn("now"),
            },
            updated_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.fn("now"),
            },
        });

        // Add unique constraint on rider_trip_id to ensure one-to-one relationship
        await queryInterface.addConstraint("ride_metadata", {
            fields: ["rider_trip_id"],
            type: "unique",
            name: "uq_ride_metadata_rider_trip_id",
        });

        // Add GIN indexes for JSONB columns
        await queryInterface.addIndex("ride_metadata", {
            fields: ["fare_data"],
            name: "idx_rideMetadata_fareData",
            using: "GIN",
        });

        await queryInterface.addIndex("ride_metadata", {
            fields: ["walk_duration_data"],
            name: "idx_rideMetadata_walkDurationData",
            using: "GIN",
        });

        await queryInterface.addIndex("ride_metadata", {
            fields: ["walk_distance_data"],
            name: "idx_rideMetadata_walkDistanceData",
            using: "GIN",
        });
    },

    async down(queryInterface, Sequelize) {
        // Remove JSONB indexes
        await queryInterface.removeIndex(
            "ride_metadata",
            "idx_rideMetadata_fareData"
        );
        await queryInterface.removeIndex(
            "ride_metadata",
            "idx_rideMetadata_walkDurationData"
        );
        await queryInterface.removeIndex(
            "ride_metadata",
            "idx_rideMetadata_walkDistanceData"
        );

        // Step 1: Drop the ride_metadata table
        await queryInterface.dropTable("ride_metadata");

        // Step 2: Add back the three fare columns to rider_trips table
        await queryInterface.addColumn("rider_trips", "p_fare", {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
        });

        await queryInterface.addColumn("rider_trips", "s_fare", {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
        });

        await queryInterface.addColumn("rider_trips", "t_fare", {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
        });
    },
};
