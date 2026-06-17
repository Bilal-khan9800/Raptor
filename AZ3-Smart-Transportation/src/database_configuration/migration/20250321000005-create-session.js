'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the sessions table
        await queryInterface.createTable('sessions', {
            session_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            session_token: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            session_expire_timestamp: {
                type: Sequelize.DATE,
                allowNull: false,
            },
            user_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
        });

        // Association: Session belongs to User
        await queryInterface.addConstraint('sessions', {
            fields: ['user_id'],
            type: 'foreign key',
            name: 'fk_sessions_userId',
            references: {
                table: 'users',
                field: 'user_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove the association constraint
        await queryInterface.removeConstraint('sessions', 'fk_sessions_userId');

        // Drop the sessions table
        await queryInterface.dropTable('sessions');
    },
};
