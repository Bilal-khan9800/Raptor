'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, _Sequelize) {
        try {
            // Remove foreign key constraint
            await queryInterface.removeConstraint('node_templates', 'fk_nodeTemplates_agencyAccountId');

            // Remove unique index
            await queryInterface.removeIndex('node_templates', 'unique_nodeTemplates_agencyNodeType_agencyAccountId');

            // // Add default values to columns
            // await queryInterface.changeColumn('node_templates', 'rider_transit_time', {
            //     type: Sequelize.SMALLINT,
            //     allowNull: true,
            //     defaultValue: 5
            // });
            //
            // await queryInterface.changeColumn('node_templates', 'driver_transit_time', {
            //     type: Sequelize.SMALLINT,
            //     allowNull: true,
            //     defaultValue: 5
            // });
            //
            // await queryInterface.changeColumn('node_templates', 'priority', {
            //     type: Sequelize.SMALLINT,
            //     allowNull: true,
            //     defaultValue: 1
            // });

            // Remove agency_node_type and agency_account_id columns
            await queryInterface.removeColumn('node_templates', 'agency_node_type');
            await queryInterface.removeColumn('node_templates', 'agency_account_id');

            // Truncate node_templates table
            await queryInterface.sequelize.query('DELETE FROM node_templates');
            await queryInterface.sequelize.query('ALTER SEQUENCE node_templates_node_template_id_seq RESTART WITH 1;');


            // Insert default node template
            await queryInterface.bulkInsert('node_templates', [{
                description: 'Default Node Template',
                rider_transit_time: 5,
                driver_transit_time: 5,
                priority: 1
            }]);

            // Retrieve the inserted node template's ID
            const [defaultNodeTemplates] = await queryInterface.sequelize.query(
                `SELECT node_template_id
                 FROM node_templates LIMIT 1;`
            );
            // @ts-ignore
            const nodeTemplateId = defaultNodeTemplates[0]?.node_template_id;

            // @ts-ignore
            await queryInterface.sequelize.query(
                'UPDATE agency_nodes SET node_template_id = :nodeTemplateId',
                {replacements: {nodeTemplateId: nodeTemplateId}}
            );
        } catch (e) {
            console.log(e);
        }
    },

    async down(_queryInterface, _Sequelize) {
    }
};