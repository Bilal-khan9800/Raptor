'use strict';

const v7 = require('uuid');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        try {
            // 1. Add new UUID column to node_templates
            await queryInterface.addColumn('node_templates', 'node_template_uuid', {
                type: Sequelize.UUID,
                allowNull: true,
                defaultValue: () => v7.v7()
            });
            // 2. Backfill UUIDs
            const [templates] = await queryInterface.sequelize.query(`SELECT node_template_id
                                                                      FROM node_templates`);
            for (const row of templates) {
                // @ts-ignore
                const uuid = row.node_template_id === 1 ? '0198e0c5-78d2-714d-90ec-c899a16365eb' : v7.v7();
                await queryInterface.sequelize.query(
                    `UPDATE node_templates
                     SET node_template_uuid = :uuid::uuid
                     WHERE node_template_id = :id`,
                    // @ts-ignore
                    {replacements: {uuid, id: row.node_template_id}}
                );
            }

            // 3. Add UNIQUE constraint (needed for FK reference)
            await queryInterface.addConstraint('node_templates', {
                fields: ['node_template_uuid'],
                type: 'unique',
                name: 'uq_nodeTemplates_nodeTemplateId'
            });

            // 4. Add UUID column to agency_nodes
            await queryInterface.addColumn('agency_nodes', 'node_template_uuid', {
                type: Sequelize.UUID,
                allowNull: true,
                defaultValue: null,
            });

            // 5. Backfill agency_nodes.node_template_uuid
            await queryInterface.sequelize.query(`
                UPDATE agency_nodes an
                SET node_template_uuid = nt.node_template_uuid FROM node_templates nt
                WHERE an.node_template_id = nt.node_template_id
            `);

            // 6. Drop old FK & index on agency_nodes
            await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_nodeTemplateId');
            await queryInterface.removeIndex('agency_nodes', 'idx_agencyNodes_nodeTemplateId');

            // 7. Add new FK + index on UUID column
            await queryInterface.addIndex('agency_nodes', {
                fields: ['node_template_uuid'],
                name: 'idx_agencyNodes_nodeTemplateId',
                using: 'BTREE',
            });

            await queryInterface.addConstraint('agency_nodes', {
                fields: ['node_template_uuid'],
                type: 'foreign key',
                name: 'fk_agencyNodes_nodeTemplateId',
                references: {
                    table: 'node_templates',
                    field: 'node_template_uuid',
                },
                onDelete: 'SET NULL',
                onUpdate: 'CASCADE',
            });

            // 8. Drop old PK and promote UUID column
            // await queryInterface.removeConstraint('node_templates', 'PRIMARY');
            await queryInterface.removeColumn('node_templates', 'node_template_id');
            await queryInterface.renameColumn('node_templates', 'node_template_uuid', 'node_template_id');

            // 9. Set node_template_id as primary key and add index
            await queryInterface.addConstraint('node_templates', {
                fields: ['node_template_id'],
                type: 'primary key',
                name: 'pk_nodeTemplates_id'
            });

            await queryInterface.addIndex('node_templates', {
                fields: ['node_template_id'],
                name: 'idx_nodeTemplates_nodeTemplateId',
                using: 'BTREE',
            });

            await queryInterface.removeColumn('agency_nodes', 'node_template_id');
            await queryInterface.renameColumn('agency_nodes', 'node_template_uuid', 'node_template_id');
        } catch (e) {
            console.log(e);
        }
    },
    async down() {
        throw new Error("Down migration not supported safely");
    }
};