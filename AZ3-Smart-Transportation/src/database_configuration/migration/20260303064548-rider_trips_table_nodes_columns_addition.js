"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn("rider_trips", "rider_origin_node", {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: {
                model: "agency_nodes",
                key: "id",
            },
            onDelete: "SET NULL",
            onUpdate: "CASCADE",
        });

        await queryInterface.addColumn("rider_trips", "rider_destination_node", {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: {
                model: "agency_nodes",
                key: "id",
            },
            onDelete: "SET NULL",
            onUpdate: "CASCADE",
        });
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeColumn("rider_trips", "rider_origin_node");
        await queryInterface.removeColumn("rider_trips", "rider_destination_node");
    },
};
