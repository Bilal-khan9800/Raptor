'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        try {
            // Add created_at column to patron_accounts as nullable
            await queryInterface.addColumn('patron_accounts', 'created_at', {
                type: Sequelize.DATE,
                allowNull: true,
                defaultValue: Sequelize.NOW
            });

            // Update existing records where created_at is null
            await queryInterface.sequelize.query(
                `UPDATE patron_accounts
                 SET created_at = CURRENT_TIMESTAMP
                 WHERE created_at IS NULL`
            );

            // Modify column to make created_at not nullable
            await queryInterface.changeColumn('patron_accounts', 'created_at', {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.NOW
            });

        } catch (e) {
            console.error('Migration failed:', e);
            throw e;
        }
    },
    async down(queryInterface, _Sequelize) {
        try {
            // Remove created_at column from patron_accounts
            await queryInterface.removeColumn('patron_accounts', 'created_at');
        } catch (e) {
            console.error('Down migration failed:', e);
            throw e;
        }
    }
};