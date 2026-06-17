'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn(
            'agency_accounts',
            'is_out_of_service',
            {
                type: Sequelize.BOOLEAN,
                allowNull: true,
                defaultValue: false,
            }
        );
        // Add index for is_out_of_service column
        await queryInterface.addIndex("agency_accounts", {
            fields: ["is_out_of_service"],
            name: "idx_agency_accounts_isOutOfService",
            using: "BTREE",
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove index for is_out_of_service column
        await queryInterface.removeIndex("agency_accounts", "idx_agency_accounts_isOutOfService");
        await queryInterface.removeColumn(
            'agency_accounts',
            'is_out_of_service'
        );
    }
};
