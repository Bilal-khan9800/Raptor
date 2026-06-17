'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        /**
         * Add altering commands here.
         *
         * Example:
         * await queryInterface.createTable('users', { id: Sequelize.INTEGER });
         */
        await queryInterface.addColumn('patron_accounts', 'current_balance', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: true,
            defaultValue: null
        });
        await queryInterface.addColumn('patron_accounts', 'co2_emission_saved', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: true,
            defaultValue: null
        });
        await queryInterface.addColumn('patron_accounts', 'transit_miles', {
            type: Sequelize.INTEGER,
            allowNull: true,
            defaultValue: null
        });
    },

    async down(queryInterface) {
        /**
         * Add reverting commands here.
         *
         * Example:
         * await queryInterface.dropTable('users');
         */
        await queryInterface.removeColumn('patron_accounts', 'current_balance');
        await queryInterface.removeColumn('patron_accounts', 'co2_emission_saved');
        await queryInterface.removeColumn('patron_accounts', 'transit_miles');
    }
};
