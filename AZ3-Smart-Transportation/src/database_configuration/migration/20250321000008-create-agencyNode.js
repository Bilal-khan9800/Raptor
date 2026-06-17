'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('agency_nodes', {
            id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                autoIncrement: true,
                primaryKey: true,
            },
            agency_node_id: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            agency_node_name: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            description: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            latitude: {
                type: Sequelize.FLOAT,
                allowNull: true,
                validate: {
                    min: -90,
                    max: 90,
                },
            },
            longitude: {
                type: Sequelize.FLOAT,
                allowNull: true,
                validate: {
                    min: -180,
                    max: 180,
                },
            },
            agency_node_type: {
                type: Sequelize.ENUM(
                    "STOP(AZ3)",
                    "STOP(AGENCY)",
                    "PLATFORM",
                    "STATION",
                    "ENTRANCE/EXIT",
                    "GENERIC",
                    "BOARDING_AREA"
                ),
                allowNull: false,
            },
            agency_account_id: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            agency_parent_node_id: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null,
            },
            system_parent_node_id: {
                type: Sequelize.UUID,
                allowNull: true,
                defaultValue: null,
            },
            zone_id: {
                type: Sequelize.STRING,
                allowNull: true,
                defaultValue: null,
            }
        });

        // Indexes
        await queryInterface.addIndex('agency_nodes', {
            fields: ['latitude'],
            name: 'idx_agencyNodes_latitude',
            using: 'BTREE',
        });

        await queryInterface.addIndex('agency_nodes', {
            fields: ['longitude'],
            name: 'idx_agencyNodes_longitude',
            using: 'BTREE',
        });

        await queryInterface.addIndex('agency_nodes', {
            fields: ['agency_node_id', 'agency_account_id'],
            name: 'unique_agencyNodes_agencyNodeId_agencyAccountId',
            unique: true,
            using: 'BTREE',
        });

        // Associations
        // Association 1: Belongs to AgencyAccount
        await queryInterface.addConstraint('agency_nodes', {
            fields: ['agency_account_id'],
            type: 'foreign key',
            name: 'fk_agencyNodes_agencyAccountId',
            references: {
                table: 'agency_accounts',
                field: 'agency_account_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        // Association 2: Belongs to Parent AgencyNode (self-referential)
        await queryInterface.addConstraint('agency_nodes', {
            fields: ['agency_parent_node_id'],
            type: 'foreign key',
            name: 'fk_agencyNodes_agencyParentNodeId',
            references: {
                table: 'agency_nodes',
                field: 'id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        // Association 3: Belongs to SystemNode
        await queryInterface.addConstraint('agency_nodes', {
            fields: ['system_parent_node_id'],
            type: 'foreign key',
            name: 'fk_agencyNodes_systemParentNodeId',
            references: {
                table: 'system_nodes',
                field: 'system_node_id',
            },
            onDelete: 'SET NULL',
            onUpdate: 'CASCADE',
        });

        // Association 4: Belongs to Zone
        await queryInterface.addConstraint('agency_nodes', {
            fields: ['zone_id'],
            type: 'foreign key',
            name: 'fk_agencyNodes_zoneId',
            references: {
                table: 'zones',
                field: 'zone_id',
            },
            onDelete: 'RESTRICT',
            onUpdate: 'RESTRICT',
        });

        // Association 5: Belongs to Child AgencyNode (self-referential)
        await queryInterface.addConstraint('agency_nodes', {
            fields: ['agency_parent_node_id'],
            type: 'foreign key',
            name: 'fk_agencyNodes_childAgencyNodes',
            references: {
                table: 'agency_nodes',
                field: 'id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove all constraints before dropping the table
        await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_agencyAccountId');
        await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_agencyParentNodeId');
        await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_systemParentNodeId');
        await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_zoneId');
        await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_childAgencyNodes');
        await queryInterface.removeIndex('agency_nodes', 'idx_agencyNodes_latitude');
        await queryInterface.removeIndex('agency_nodes', 'idx_agencyNodes_longitude');
        await queryInterface.removeIndex('agency_nodes', 'unique_agencyNodes_agencyNodeId_agencyAccountId');
        await queryInterface.dropTable('agency_nodes');
    },
};
