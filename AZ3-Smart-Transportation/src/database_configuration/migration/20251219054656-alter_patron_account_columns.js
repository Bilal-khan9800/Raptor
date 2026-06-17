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

        // 1. Update existing NULL values to 0
        await queryInterface.sequelize.query("UPDATE patron_accounts SET current_balance = 0 WHERE current_balance IS NULL");
        await queryInterface.sequelize.query("UPDATE patron_accounts SET transit_miles = 0 WHERE transit_miles IS NULL");
        await queryInterface.sequelize.query("UPDATE patron_accounts SET co2_emission_saved = 0 WHERE co2_emission_saved IS NULL");

        // 2. Modify columns to be non-nullable and have default value 0
        // Using original types as requested
        await queryInterface.changeColumn('patron_accounts', 'current_balance', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0
        });

        await queryInterface.changeColumn('patron_accounts', 'transit_miles', {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0
        });

        // 3. Rename co2_emission_saved to co2_emission_reduced
        await queryInterface.renameColumn('patron_accounts', 'co2_emission_saved', 'co2_emission_reduced');

        // 4. Modify renamed column to be non-nullable and have default value 0
        await queryInterface.changeColumn('patron_accounts', 'co2_emission_reduced', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0
        });
    },

    async down(queryInterface, Sequelize) {
        /**
         * Add reverting commands here.
         *
         * Example:
         * await queryInterface.dropTable('users');
         */

        // Revert co2_emission_reduced to co2_emission_saved
        await queryInterface.renameColumn('patron_accounts', 'co2_emission_reduced', 'co2_emission_saved');

        // Revert columns to allow null and default null
        await queryInterface.changeColumn('patron_accounts', 'current_balance', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: true,
            defaultValue: null
        });

        await queryInterface.changeColumn('patron_accounts', 'transit_miles', {
            type: Sequelize.INTEGER,
            allowNull: true,
            defaultValue: null
        });

        await queryInterface.changeColumn('patron_accounts', 'co2_emission_saved', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: true,
            defaultValue: null
        });
    }
};
