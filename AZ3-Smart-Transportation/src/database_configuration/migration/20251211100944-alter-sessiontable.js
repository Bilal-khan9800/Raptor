"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Add apn_token column to sessions table
        await queryInterface.addColumn("sessions", "apn_token", {
            type: Sequelize.STRING,
            allowNull: true, // set to false if this is required
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove the apn_token column
        await queryInterface.removeColumn("sessions", "apn_token");
    },
};
