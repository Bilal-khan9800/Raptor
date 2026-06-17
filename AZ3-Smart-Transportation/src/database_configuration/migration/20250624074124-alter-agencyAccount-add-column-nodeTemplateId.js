'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn(
            'agency_nodes',
            'node_template_id',
            {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null,
            }
        );
        await queryInterface.addIndex("agency_nodes", {
            fields: ["node_template_id"],
            name: "idx_agencyNodes_nodeTemplateId",
            using: "BTREE",
        });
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
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_nodeTemplateId');
        await queryInterface.removeIndex("agency_nodes", "idx_agencyNodes_nodeTemplateId");
        await queryInterface.removeColumn(
            'agency_nodes',
            'node_template_id'
        );
    }
};
