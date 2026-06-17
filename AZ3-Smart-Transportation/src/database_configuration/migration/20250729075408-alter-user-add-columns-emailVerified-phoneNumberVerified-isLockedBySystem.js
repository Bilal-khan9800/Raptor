'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn(
            'users',
            'email_verified',
            {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            }
        );
        await queryInterface.addColumn(
            'users',
            'phone_number_verified',
            {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            }
        );
        await queryInterface.addColumn(
            'users',
            'is_locked_by_system',
            {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            }
        );
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeColumn(
            'users',
            'email_verified'
        );
        await queryInterface.removeColumn(
            'users',
            'phone_number_verified'
        );
        await queryInterface.removeColumn(
            'users',
            'is_locked_by_system'
        );
    }
};
