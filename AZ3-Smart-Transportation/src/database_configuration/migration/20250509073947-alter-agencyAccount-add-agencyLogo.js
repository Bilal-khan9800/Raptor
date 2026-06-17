'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn(
            'agency_accounts',
            'agency_logo',
            {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            }
        );
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeColumn(
            'agency_accounts',
            'agency_logo'
        );
    }
};
