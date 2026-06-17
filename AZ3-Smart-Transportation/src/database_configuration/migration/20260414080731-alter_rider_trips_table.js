"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn("rider_trips", "search_basis", {
            type: Sequelize.TEXT,
            allowNull: true,
            defaultValue: "Address",
        });
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeColumn("rider_trips", "search_basis");
    },
};
