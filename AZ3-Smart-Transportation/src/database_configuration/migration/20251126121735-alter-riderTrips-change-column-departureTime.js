'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, _Sequelize) {
        await queryInterface.sequelize.query(`
            ALTER TABLE rider_trips
            ALTER
            COLUMN departure_time TYPE TIMESTAMP;
        `);
    },

    async down(_queryInterface, _Sequelize) {
    },
};
