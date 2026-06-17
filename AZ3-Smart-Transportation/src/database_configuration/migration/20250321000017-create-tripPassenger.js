'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Creating TripPassenger Table
        await queryInterface.createTable('trip_passengers', {
            trip_passenger_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true
            },
            trip_rank: {
                type: Sequelize.SMALLINT,
                allowNull: false
            },
            rider_trip_id: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            trip_node_id: {
                type: Sequelize.INTEGER,
                allowNull: false
            }
        });

        // Adding Foreign Key Constraints
        await queryInterface.addConstraint('trip_passengers', {
            fields: ['rider_trip_id'],
            type: 'foreign key',
            name: 'fk_tripPassengers_riderTripId',
            references: {
                table: 'rider_trips',
                field: 'rider_trip_id'
            },
            onDelete: 'RESTRICT',
            onUpdate: 'CASCADE'
        });

        await queryInterface.addConstraint('trip_passengers', {
            fields: ['trip_node_id'],
            type: 'foreign key',
            name: 'fk_tripPassengers_tripNodeId',
            references: {
                table: 'trip_nodes',
                field: 'trip_node_id'
            },
            onDelete: 'RESTRICT',
            onUpdate: 'CASCADE'
        });

        // Adding Unique Composite Index
        // await queryInterface.addIndex('trip_passengers', ['rider_trip_id', 'trip_node_id', 'trip_rank'], {
        //   unique: true,
        //   name: 'unique_tripPassengers_riderTrip_tripNode_tripRank',
        //   using: 'BTREE'
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Removing Foreign Key Constraints
        await queryInterface.removeConstraint('trip_passengers', 'fk_tripPassengers_riderTripId');
        await queryInterface.removeConstraint('trip_passengers', 'fk_tripPassengers_tripNodeId');

        // Removing Composite Index
        //await queryInterface.removeIndex('trip_passengers', 'unique_tripPassengers_riderTrip_tripNode_tripRank');

        // Dropping the Table
        await queryInterface.dropTable('trip_passengers');
    }
};
