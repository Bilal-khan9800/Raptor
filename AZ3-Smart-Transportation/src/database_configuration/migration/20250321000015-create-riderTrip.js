'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the rider_trips table
        await queryInterface.createTable('rider_trips', {
            rider_trip_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            origin_address: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            destination_address: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            departure_time: {
                type: Sequelize.DATE,
                allowNull: true,
            },
            status: {
                type: Sequelize.ENUM("PENDING", "SCHEDULED", "UNDERWAY"),
                allowNull: false,
                defaultValue: "PENDING",
            },
            dbm_tag: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            time_flexibility: {
                type: Sequelize.SMALLINT,
                allowNull: true,
            },
            patron_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
            origin_node_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
            destination_node_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
        });

        // Association 1: RiderTrip belongsTo PatronAccount
        await queryInterface.addConstraint('rider_trips', {
            fields: ['patron_id'],
            type: 'foreign key',
            name: 'fk_riderTrips_patronId',
            references: {
                table: 'patron_accounts',
                field: 'patron_account_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        // Association 2: RiderTrip belongsTo AgencyNode (originNode)
        await queryInterface.addConstraint('rider_trips', {
            fields: ['origin_node_id'],
            type: 'foreign key',
            name: 'fk_riderTrips_originNodeId',
            references: {
                table: 'agency_nodes',
                field: 'id',
            },
            onDelete: 'RESTRICT',
            onUpdate: 'CASCADE',
        });

        // Association 3: RiderTrip belongsTo AgencyNode (destinationNode)
        await queryInterface.addConstraint('rider_trips', {
            fields: ['destination_node_id'],
            type: 'foreign key',
            name: 'fk_riderTrips_destinationNodeId',
            references: {
                table: 'agency_nodes',
                field: 'id',
            },
            onDelete: 'RESTRICT',
            onUpdate: 'CASCADE',
        });

        // Association 4: RiderTrip hasMany TripPassenger
        // await queryInterface.addConstraint('trip_passengers', {
        //   fields: ['rider_trip_id'],
        //   type: 'foreign key',
        //   name: 'fk_tripPassengers_riderTripId',
        //   references: {
        //     table: 'rider_trips',
        //     field: 'rider_trip_id',
        //   },
        //   onDelete: 'RESTRICT',
        //   onUpdate: 'CASCADE',
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Remove associations
        await queryInterface.removeConstraint('rider_trips', 'fk_riderTrips_patronId');
        await queryInterface.removeConstraint('rider_trips', 'fk_riderTrips_originNodeId');
        await queryInterface.removeConstraint('rider_trips', 'fk_riderTrips_destinationNodeId');
        // await queryInterface.removeConstraint('trip_passengers', 'fk_tripPassengers_riderTripId');

        // Drop the table
        await queryInterface.dropTable('rider_trips');
    },
};
