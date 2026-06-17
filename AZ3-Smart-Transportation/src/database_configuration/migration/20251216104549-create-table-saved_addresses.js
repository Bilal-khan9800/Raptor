'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('saved_addresses', {
            address_id: {
                type: Sequelize.INTEGER,
                primaryKey: true,
                autoIncrement: true,
                allowNull: false
            },
            patron_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                references: {
                    model: 'patron_accounts',
                    key: 'patron_account_id'
                },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE'
            },
            origin_address: {
                type: Sequelize.STRING,
                allowNull: false
            },
            destination_address: {
                type: Sequelize.STRING,
                allowNull: false
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            },
            updated_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            }
        });

        // Add unique constraint to prevent duplicate address pairs for the same patron
        await queryInterface.addConstraint('saved_addresses', {
            fields: ['patron_id', 'origin_address', 'destination_address'],
            type: 'unique',
            name: 'unique_patron_origin_destination'
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('saved_addresses');
    }
};
