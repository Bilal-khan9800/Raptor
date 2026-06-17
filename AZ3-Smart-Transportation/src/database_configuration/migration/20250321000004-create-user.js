'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the users table
        await queryInterface.createTable('users', {
            email: {
                type: Sequelize.TEXT,
                allowNull: false,
                primaryKey: true
            },
            password: {
                type: Sequelize.TEXT,
                allowNull: false
            },
            user_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                autoIncrement: true,
                unique: true
            },
            profile_picture: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null
            },
            role_id: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            account_id: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null
            }
        });

        // Association: User belongs to Role
        await queryInterface.addConstraint('users', {
            fields: ['role_id'],
            type: 'foreign key',
            name: 'fk_users_roleId',
            references: {
                table: 'roles',
                field: 'role_id'
            },
            onDelete: 'RESTRICT',
            onUpdate: 'CASCADE'
        });

        // Association: User belongs to Account
        await queryInterface.addConstraint('users', {
            fields: ['account_id'],
            type: 'foreign key',
            name: 'fk_users_accountId',
            references: {
                table: 'accounts',
                field: 'account_id'
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE'
        });

        // Association: User hasMany Sessions
        // await queryInterface.addConstraint('sessions', {
        //   fields: ['user_id'],
        //   type: 'foreign key',
        //   name: 'fk_sessions_userId',
        //   references: {
        //     table: 'users',
        //     field: 'user_id'
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE'
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Remove the foreign keys
        await queryInterface.removeConstraint('users', 'fk_users_roleId');
        await queryInterface.removeConstraint('users', 'fk_users_accountId');
        // await queryInterface.removeConstraint('sessions', 'fk_sessions_userId');

        // Drop the users table
        await queryInterface.dropTable('users');
    }
};