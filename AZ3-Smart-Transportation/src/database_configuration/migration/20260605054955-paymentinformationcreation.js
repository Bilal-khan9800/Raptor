'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('payment_information', {
            payment_information_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            patron_account_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                unique: true,
            },
            credit_card_number: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            expiry_date: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            cvv: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            name_on_card: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            billing_address: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
            },
            updated_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
            },
        });

        await queryInterface.addIndex('payment_information', ['patron_account_id'], {
            name: 'idx_paymentInformation_patronAccountId',
            unique: true,
            using: 'BTREE',
        });

        await queryInterface.addConstraint('payment_information', {
            fields: ['patron_account_id'],
            type: 'foreign key',
            name: 'fk_paymentInformation_patronAccountId',
            references: {
                table: 'patron_accounts',
                field: 'patron_account_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeConstraint(
            'payment_information',
            'fk_paymentInformation_patronAccountId'
        );
        await queryInterface.removeIndex(
            'payment_information',
            'idx_paymentInformation_patronAccountId'
        );
        await queryInterface.dropTable('payment_information');
    },
};
