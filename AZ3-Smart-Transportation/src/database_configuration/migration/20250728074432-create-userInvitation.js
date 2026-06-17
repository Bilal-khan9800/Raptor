'use strict';
const v7 = require('uuid');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('user_invitations', {
            invitation_id: {
                type: Sequelize.UUID,
                primaryKey: true,
                allowNull: false,
                defaultValue: () => v7.v7()
            },
            invitee_phone: {
                type: Sequelize.TEXT,
                allowNull: false,
                unique: true
            },
            invitee_email: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
                unique: true
            },
            // token: {
            //     type: Sequelize.TEXT,
            //     allowNull: false,
            //     unique: true
            // },
            status: {
                type: Sequelize.ENUM("PENDING", "ACCEPTED", "REVOKED"),
                allowNull: false,
                defaultValue: "PENDING"
            },
            // expires_at: {
            //     type: Sequelize.DATE,
            //     allowNull: false
            // },
            account_id: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null
            }
        });

        // Foreign key: account_id → accounts.account_id
        await queryInterface.addConstraint('user_invitations', {
            fields: ['account_id'],
            type: 'foreign key',
            name: 'fk_userInvitations_accountId',
            references: {
                table: 'accounts',
                field: 'account_id'
            },
            onDelete: 'SET NULL',
            onUpdate: 'CASCADE'
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove FK constraint first
        await queryInterface.removeConstraint('user_invitations', 'fk_user_invitations_accountId');

        // Drop ENUM before dropping table
        await queryInterface.sequelize.query('DROP TYPE IF EXISTS enum_user_invitations_status');

        // Drop the table
        await queryInterface.dropTable('user_invitations');
    }
};
