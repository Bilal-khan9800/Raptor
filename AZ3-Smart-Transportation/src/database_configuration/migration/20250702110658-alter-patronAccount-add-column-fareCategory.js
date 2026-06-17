'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn(
            'patron_accounts',
            'fare_category',
            {
                type: Sequelize.ENUM("Adult", "Child", "Youth/Student", "Senior", "Disabled"),
                allowNull: true,
                defaultValue: null
            }
        );
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeColumn(
            'patron_accounts',
            'fare_category'
        );
    }
};
