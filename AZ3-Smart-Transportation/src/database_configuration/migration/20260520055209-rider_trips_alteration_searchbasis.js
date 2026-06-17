"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn("rider_trips", "origin_search_basis", {
            type: Sequelize.TEXT,
            allowNull: true,
            defaultValue: "Address",
        });

        await queryInterface.addColumn("rider_trips", "destination_search_basis", {
            type: Sequelize.TEXT,
            allowNull: true,
            defaultValue: "Address",
        });

        await queryInterface.sequelize.query(`
            UPDATE rider_trips
            SET origin_search_basis      = COALESCE(search_basis, 'Address'),
                destination_search_basis = COALESCE(search_basis, 'Address')
        `);

        await queryInterface.removeColumn("rider_trips", "search_basis");
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.addColumn("rider_trips", "search_basis", {
            type: Sequelize.TEXT,
            allowNull: true,
            defaultValue: "Address",
        });

        await queryInterface.sequelize.query(`
            UPDATE rider_trips
            SET search_basis = COALESCE(origin_search_basis, destination_search_basis, 'Address')
        `);

        await queryInterface.removeColumn("rider_trips", "origin_search_basis");
        await queryInterface.removeColumn(
            "rider_trips",
            "destination_search_basis",
        );
    },
};
