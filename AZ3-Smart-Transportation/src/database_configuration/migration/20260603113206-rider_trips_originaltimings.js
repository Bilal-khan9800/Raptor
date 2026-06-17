'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn('rider_trips', 'original_departure_time', {
            type: Sequelize.TIME,
            allowNull: true,
            comment: 'Original departure time shown on search results card (HH:mm:ss format)'
        });

        await queryInterface.addColumn('rider_trips', 'original_arrival_time', {
            type: Sequelize.TIME,
            allowNull: true,
            comment: 'Original arrival time shown on search results card (HH:mm:ss format)'
        });
    },

    async down(queryInterface) {
        await queryInterface.removeColumn('rider_trips', 'original_departure_time');
        await queryInterface.removeColumn('rider_trips', 'original_arrival_time');
    }
};
