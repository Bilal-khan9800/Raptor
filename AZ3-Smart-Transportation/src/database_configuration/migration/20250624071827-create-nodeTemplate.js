'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the node_templates table
        await queryInterface.createTable('node_templates', {
            node_template_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true
            },
            agency_node_type: {
                type: Sequelize.ENUM('STOP(AZ3)', 'STOP(AGENCY)', 'PLATFORM', 'STATION', 'ENTRANCE/EXIT', 'GENERIC', 'BOARDING_AREA'),
                allowNull: false
            },
            description: {
                type: Sequelize.TEXT,
                allowNull: true
            },
            rider_transit_time: {
                type: Sequelize.SMALLINT,
                allowNull: true
            },
            driver_transit_time: {
                type: Sequelize.SMALLINT,
                allowNull: true
            },
            priority: {
                type: Sequelize.SMALLINT,
                allowNull: true
            },
            agency_account_id: {
                type: Sequelize.TEXT,
                allowNull: false
            }
        });

        // Add unique index for agency_node_type and agency_account_id
        await queryInterface.addIndex('node_templates', ['agency_node_type', 'agency_account_id'], {
            unique: true,
            name: 'unique_nodeTemplates_agencyNodeType_agencyAccountId',
            using: 'BTREE'
        });

        // Association: NodeTemplate belongs to AgencyAccount
        await queryInterface.addConstraint('node_templates', {
            fields: ['agency_account_id'],
            type: 'foreign key',
            name: 'fk_nodeTemplates_agencyAccountId',
            references: {
                table: 'agency_accounts',
                field: 'agency_account_id'
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE'
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove the foreign key
        await queryInterface.removeConstraint('node_templates', 'fk_nodeTemplates_agencyAccountId');

        // Remove the unique index
        await queryInterface.removeIndex('node_templates', 'unique_nodeTemplates_agencyNodeType_agencyAccountId');

        // Drop the node_templates table
        await queryInterface.dropTable('node_templates');
    }
};