'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {

        await queryInterface.addColumn(
            'trip_nodes',
            'time_to_destination',
            {
                type: Sequelize.DOUBLE,
                allowNull: true,
                defaultValue: null,
            }
        );

        await queryInterface.addColumn(
            'trip_nodes',
            'stop_penalty',
            {
                type: Sequelize.DOUBLE,
                allowNull: true,
                defaultValue: null,
            }
        );
    },

    async down(_queryInterface, _Sequelize) {
    }
};