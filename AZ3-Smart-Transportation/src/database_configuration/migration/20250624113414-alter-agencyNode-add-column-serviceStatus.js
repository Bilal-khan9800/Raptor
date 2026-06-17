'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn(
            'agency_nodes',
            'is_out_of_service',
            {
                type: Sequelize.BOOLEAN,
                allowNull: true,
                defaultValue: false,
            }
        );
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeColumn(
            'agency_nodes',
            'is_out_of_service'
        );
    }
};
