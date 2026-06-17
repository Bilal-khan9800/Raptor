'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface) {
        // Remove foreign key constraints first
        await queryInterface.removeConstraint('rider_trips', 'fk_riderTrips_originNodeId');
        await queryInterface.removeConstraint('rider_trips', 'fk_riderTrips_destinationNodeId');

        // Then drop the columns from rider_trips table
        await queryInterface.removeColumn('rider_trips', 'origin_node_id');
        await queryInterface.removeColumn('rider_trips', 'destination_node_id');
    },

    async down(_queryInterface, _Sequelize) {
        // Intentionally left blank (no rollback required for dropping origin_node_id & destination_node_id)
    }
};