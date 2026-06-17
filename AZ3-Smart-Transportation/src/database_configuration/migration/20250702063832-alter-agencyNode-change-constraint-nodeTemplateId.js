'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, _Sequelize) {
        // Remove the existing foreign key constraint
        await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_nodeTemplateId');

        // Add the new foreign key constraint with ON DELETE SET NULL
        await queryInterface.addConstraint('agency_nodes', {
            fields: ['node_template_id'],
            type: 'foreign key',
            name: 'fk_agencyNodes_nodeTemplateId',
            references: {
                table: 'node_templates',
                field: 'node_template_id'
            },
            onDelete: 'SET NULL',
            onUpdate: 'CASCADE'
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove the modified foreign key constraint
        await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_nodeTemplateId');

        // Revert to the original foreign key constraint with ON DELETE CASCADE
        await queryInterface.addConstraint('agency_nodes', {
            fields: ['node_template_id'],
            type: 'foreign key',
            name: 'fk_agencyNodes_nodeTemplateId',
            references: {
                table: 'node_templates',
                field: 'node_template_id'
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE'
        });
    }
};