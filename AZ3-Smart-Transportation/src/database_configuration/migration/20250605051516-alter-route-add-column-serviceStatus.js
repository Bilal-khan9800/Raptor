'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn(
            'routes',
            'is_out_of_service',
            {
                type: Sequelize.BOOLEAN,
                allowNull: true,
                defaultValue: false,
            }
        );
        // Add index for is_out_of_service column
        await queryInterface.addIndex("routes", {
            fields: ["is_out_of_service"],
            name: "idx_routes_isOutOfService",
            using: "BTREE",
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove index for is_out_of_service column
        await queryInterface.removeIndex("routes", "idx_routes_isOutOfService");
        await queryInterface.removeColumn(
            'routes',
            'is_out_of_service'
        );
    }
};
