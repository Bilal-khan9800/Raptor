'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();
        try {
            // Step 1: Add the is_gtfs column as nullable
            await queryInterface.addColumn(
                'agency_accounts',
                'is_gtfs',
                {
                    type: Sequelize.BOOLEAN,
                    allowNull: true,
                    defaultValue: null,
                },
                {transaction}
            );

            // Step 2: Set all existing records to true (assuming they are GTFS agencies)
            await queryInterface.sequelize.query(
                `UPDATE agency_accounts
                 SET is_gtfs = true
                 WHERE is_gtfs IS NULL`,
                {transaction}
            );

            // Step 2.1: Set specific agency_account_id = 'AZ' to false
            await queryInterface.sequelize.query(
                `UPDATE agency_accounts
                 SET is_gtfs = false
                 WHERE agency_account_id = 'AZ'`,
                {transaction}
            );

            // Step 3: Make the column non-nullable with default value true
            await queryInterface.changeColumn(
                'agency_accounts',
                'is_gtfs',
                {
                    type: Sequelize.BOOLEAN,
                    allowNull: false,
                    defaultValue: true,
                },
                {transaction}
            );

            await transaction.commit();
            console.log('✅ Successfully added is_gtfs column to agency_accounts table');
        } catch (error) {
            await transaction.rollback();
            console.error('❌ Error adding is_gtfs column:', error);
            throw error;
        }
    },

    async down(queryInterface, _Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();
        try {
            // Remove the is_gtfs column
            await queryInterface.removeColumn('agency_accounts', 'is_gtfs', {transaction});

            await transaction.commit();
            console.log('✅ Successfully removed is_gtfs column from agency_accounts table');
        } catch (error) {
            await transaction.rollback();
            console.error('❌ Error removing is_gtfs column:', error);
            throw error;
        }
    }
};
