'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Creating TripNode Table
        await queryInterface.createTable('trip_nodes', {
            trip_node_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true
            },
            permutation_id: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null
            },
            arrival_time: {
                type: Sequelize.TIME,
                allowNull: true,
                defaultValue: null
            },
            departure_time: {
                type: Sequelize.TIME,
                allowNull: true,
                defaultValue: null
            },
            max_wait: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null
            },
            rank: {
                type: Sequelize.SMALLINT,
                allowNull: false
            },
            capacity: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null
            },
            capacity_used: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null
            },
            cum_distance: {
                type: Sequelize.DOUBLE,
                allowNull: true,
                defaultValue: null
            },
            cum_time: {
                type: Sequelize.DOUBLE,
                allowNull: true,
                defaultValue: null
            },
            status: {
                type: Sequelize.ENUM("ORIGIN", "DESTINATION", "POTENTIAL", "SCHEDULED", "LOCKED"),
                allowNull: false
            },
            arrival_day: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null
            },
            departure_day: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null
            },
            trip_id: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            agency_node_id: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null
            }
        });

        // Adding Indexes
        await queryInterface.addIndex('trip_nodes', ['status'], {
            name: 'idx_tripNodes_status',
            using: 'BTREE'
        });

        await queryInterface.addIndex('trip_nodes', ['agency_node_id'], {
            name: 'idx_tripNodes_agencyNodeId',
            using: 'BTREE'
        });

        await queryInterface.addIndex('trip_nodes', ['departure_time'], {
            name: 'idx_tripNodes_departureTime',
            using: 'BTREE'
        });

        await queryInterface.addIndex('trip_nodes', ['arrival_time'], {
            name: 'idx_tripNodes_arrivalTime',
            using: 'BTREE'
        });

        await queryInterface.addIndex('trip_nodes', ['trip_id', 'rank'], {
            unique: true,
            name: 'unique_tripNodes_tripId_rank',
            using: 'BTREE'
        });

        // Adding Foreign Key Constraints
        await queryInterface.addConstraint('trip_nodes', {
            fields: ['trip_id'],
            type: 'foreign key',
            name: 'fk_tripNodes_tripId',
            references: {
                table: 'trips',
                field: 'id'
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE'
        });

        await queryInterface.addConstraint('trip_nodes', {
            fields: ['agency_node_id'],
            type: 'foreign key',
            name: 'fk_tripNodes_agencyNodeId',
            references: {
                table: 'agency_nodes',
                field: 'id'
            },
            onDelete: 'RESTRICT',
            onUpdate: 'CASCADE'
        });

        // Adding hasMany Association Constraint for TripPassenger (if needed)
        // await queryInterface.addConstraint('trip_passengers', {
        //   fields: ['trip_node_id'],
        //   type: 'foreign key',
        //   name: 'fk_tripPassengers_tripNode_id',
        //   references: {
        //     table: 'trip_nodes',
        //     field: 'trip_node_id'
        //   },
        //   onDelete: 'RESTRICT',
        //   onUpdate: 'CASCADE'
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Removing Foreign Key Constraints
        await queryInterface.removeConstraint('trip_nodes', 'fk_tripNodes_tripId');
        await queryInterface.removeConstraint('trip_nodes', 'fk_tripNodes_agencyNodeId');

        // If hasMany association for TripPassenger exists, remove its constraint
        //await queryInterface.removeConstraint('trip_passengers', 'fk_tripPassengers_tripNode_id');

        // Removing Indexes
        await queryInterface.removeIndex('trip_nodes', 'idx_tripNodes_status');
        await queryInterface.removeIndex('trip_nodes', 'idx_tripNodes_agencyNodeId');
        await queryInterface.removeIndex('trip_nodes', 'idx_tripNodes_departureTime');
        await queryInterface.removeIndex('trip_nodes', 'idx_tripNodes_arrivalTime');
        await queryInterface.removeIndex('trip_nodes', 'unique_tripNodes_tripId_rank');

        // Dropping Table
        await queryInterface.dropTable('trip_nodes');
    }
};
