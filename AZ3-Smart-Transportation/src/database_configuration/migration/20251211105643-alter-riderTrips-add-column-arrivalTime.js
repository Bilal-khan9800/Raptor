'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface) {
        // Keep arrival_time consistent with the updated departure_time (TIMESTAMP)
        await queryInterface.sequelize.query(`
            ALTER TABLE rider_trips
                ADD COLUMN arrival_time TIMESTAMP;
        `);
    },

    async down(queryInterface) {
        await queryInterface.sequelize.query(`
            ALTER TABLE rider_trips
            DROP
            COLUMN IF EXISTS arrival_time;
        `);
    }
};
