"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.renameColumn(
            "ride_metadata",
            "walk_duration_data",
            "duration_data",
        );
        await queryInterface.renameColumn(
            "ride_metadata",
            "walk_distance_data",
            "distance_data",
        );

        await queryInterface.removeIndex(
            "ride_metadata",
            "idx_rideMetadata_walkDurationData",
        );
        await queryInterface.removeIndex(
            "ride_metadata",
            "idx_rideMetadata_walkDistanceData",
        );

        await queryInterface.addIndex("ride_metadata", {
            fields: ["duration_data"],
            name: "idx_rideMetadata_durationData",
            using: "GIN",
        });

        await queryInterface.addIndex("ride_metadata", {
            fields: ["distance_data"],
            name: "idx_rideMetadata_distanceData",
            using: "GIN",
        });

        await queryInterface.addColumn("ride_metadata", "origin_mode", {
            type: Sequelize.ENUM("drive", "walk"),
            allowNull: true,
            defaultValue: null,
        });

        await queryInterface.addColumn("ride_metadata", "destination_mode", {
            type: Sequelize.ENUM("drive", "walk"),
            allowNull: true,
            defaultValue: null,
        });
    },

    async down(queryInterface) {
        await queryInterface.removeColumn("ride_metadata", "origin_mode");
        await queryInterface.removeColumn("ride_metadata", "destination_mode");

        await queryInterface.removeIndex(
            "ride_metadata",
            "idx_rideMetadata_durationData",
        );
        await queryInterface.removeIndex(
            "ride_metadata",
            "idx_rideMetadata_distanceData",
        );

        await queryInterface.renameColumn(
            "ride_metadata",
            "duration_data",
            "walk_duration_data",
        );
        await queryInterface.renameColumn(
            "ride_metadata",
            "distance_data",
            "walk_distance_data",
        );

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

        await queryInterface.sequelize.query(
            'DROP TYPE IF EXISTS "enum_ride_metadata_origin_mode";',
        );
        await queryInterface.sequelize.query(
            'DROP TYPE IF EXISTS "enum_ride_metadata_destination_mode";',
        );
    },
};
