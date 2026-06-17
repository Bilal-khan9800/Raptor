'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Add a new enum value to route_type
        await queryInterface.sequelize.query(`
      ALTER TYPE "enum_routes_route_type"
      ADD VALUE IF NOT EXISTS 'FLEXIBLE_CAR_ROUTE';
    `);

        // Set existing NULL values to 0 before altering column
        await queryInterface.sequelize.query(`
            UPDATE "trips"
            SET "departure_flexibility" = 0
            WHERE "departure_flexibility" IS NULL;
        `);

        // Change departureFlexibility: not null, default 0
        await queryInterface.changeColumn('trips', 'departure_flexibility', {
            type: Sequelize.SMALLINT,
            allowNull: false,
            defaultValue: 0,
        });
    },

    async down(_queryInterface, _Sequelize) {
        /**
         * Add reverting commands here.
         *
         * Example:
         * await queryInterface.dropTable('users');
         */
    }
}

