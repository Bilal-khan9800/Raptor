'use strict';

const v7 = require('uuid');


/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.changeColumn('system_nodes', 'system_node_id', {
            type: Sequelize.UUID,
            allowNull: false,
            defaultValue: () => v7.v7()

        });
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.changeColumn('system_nodes', 'system_node_id', {
            type: Sequelize.UUID,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()') // revert to PostgreSQL UUIDv4
        });
    }
};
