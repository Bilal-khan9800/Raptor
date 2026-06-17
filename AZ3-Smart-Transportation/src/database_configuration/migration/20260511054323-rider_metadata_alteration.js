"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        /**
         * Add altering commands here.
         *
         * Example:
         * await queryInterface.createTable('users', { id: Sequelize.INTEGER });
         */
        // Add columns for storing chosen ride-on-demand provider names
        await queryInterface.addColumn("ride_metadata", "start_ride_name", {
            type: Sequelize.STRING,
            allowNull: true,
            field: "start_ride_name",
            comment:
                "Stores the ride-on-demand provider chosen for the start (uber|lyft|waymo) or null",
        });

        await queryInterface.addColumn("ride_metadata", "end_ride_name", {
            type: Sequelize.STRING,
            allowNull: true,
            field: "end_ride_name",
            comment:
                "Stores the ride-on-demand provider chosen for the end (uber|lyft|waymo) or null",
        });
    },

    async down(queryInterface, _Sequelize) {
        /**
         * Add reverting commands here.
         *
         * Example:
         * await queryInterface.dropTable('users');
         */
        // revert columns
        await queryInterface.removeColumn("ride_metadata", "start_ride_name");
        await queryInterface.removeColumn("ride_metadata", "end_ride_name");
    },
};
