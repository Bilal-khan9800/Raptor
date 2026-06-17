'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('roles', {
            role_id: {
                type: Sequelize.SMALLINT,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            role_type: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('roles');
    },
};
