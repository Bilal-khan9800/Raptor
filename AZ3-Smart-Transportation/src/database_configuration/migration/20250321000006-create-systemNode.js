'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the system_nodes table
        await queryInterface.createTable('system_nodes', {
            system_node_id: {
                type: Sequelize.UUID,
                allowNull: false,
                defaultValue: Sequelize.literal('gen_random_uuid()'),
                primaryKey: true,
                unique: true
            },
            // location: {
            //   type: Sequelize.TEXT,
            //   allowNull: true,
            //   defaultValue: null
            // },
            // description: {
            //   type: Sequelize.TEXT,
            //   allowNull: true,
            //   defaultValue: null
            // },
            // address: {
            //   type: Sequelize.TEXT,
            //   allowNull: true,
            //   defaultValue: null
            // },
            // city: {
            //   type: Sequelize.TEXT,
            //   allowNull: true,
            //   defaultValue: null
            // },
            // state_province: {
            //   type: Sequelize.TEXT,
            //   allowNull: true,
            //   defaultValue: null
            // },
            // zip_postal_code: {
            //   type: Sequelize.TEXT,
            //   allowNull: true,
            //   defaultValue: null
            // },
            latitude: {
                type: Sequelize.FLOAT,
                allowNull: true,
                validate: {
                    min: -90,
                    max: 90
                },
                defaultValue: null
            },
            longitude: {
                type: Sequelize.FLOAT,
                allowNull: true,
                validate: {
                    min: -180,
                    max: 180
                },
                defaultValue: null
            },
            // rider_transit_time: {
            //   type: Sequelize.SMALLINT,
            //   allowNull: true,
            //   defaultValue: null
            // },
            // driver_transit_time: {
            //   type: Sequelize.SMALLINT,
            //   allowNull: true,
            //   defaultValue: null
            // },
            service_cut_off_start: {
                type: Sequelize.DATEONLY,
                allowNull: true,
                defaultValue: null
            },
            service_cut_off_end: {
                type: Sequelize.DATEONLY,
                allowNull: true,
                defaultValue: null
            },
            n2n_calculated: {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false
            }
        });

        // Indexes
        await queryInterface.addIndex('system_nodes', {
            fields: ['system_node_id'],
            name: 'idx_systemNodes_systemNodeId',
            using: 'BTREE'
        });

        await queryInterface.addIndex('system_nodes', {
            fields: ['latitude'],
            name: 'idx_systemNodes_latitude',
            using: 'BTREE'
        });

        await queryInterface.addIndex('system_nodes', {
            fields: ['longitude'],
            name: 'idx_systemNodes_longitude',
            using: 'BTREE'
        });

        // Association: SystemNode hasMany AgencyNode
        // await queryInterface.addConstraint('agency_nodes', {
        //   fields: ['system_parent_node_id'],
        //   type: 'foreign key',
        //   name: 'fk_agencyNodes_systemParentNodeId',
        //   references: {
        //     table: 'system_nodes',
        //     field: 'system_node_id'
        //   },
        //   onDelete: 'SET NULL',
        //   onUpdate: 'CASCADE'
        // });


    },

    async down(queryInterface, _Sequelize) {
        // Remove foreign key constraint
        // await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_systemParentNodeId');

        // Remove indexes
        await queryInterface.removeIndex('system_nodes', 'idx_systemNodes_systemNodeId');
        await queryInterface.removeIndex('system_nodes', 'idx_systemNodes_latitude');
        await queryInterface.removeIndex('system_nodes', 'idx_systemNodes_longitude');

        // Drop the system_nodes table
        await queryInterface.dropTable('system_nodes');
    }
};
