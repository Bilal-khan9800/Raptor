'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Table Creation: fare_attributes
        await queryInterface.createTable('fare_attributes', {
            fare_id: {
                type: Sequelize.STRING,
                allowNull: false,
                primaryKey: true,
            },
            price: {
                type: Sequelize.FLOAT,
                allowNull: false,
            },
            currency_type: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            payment_method: {
                type: Sequelize.ENUM("ON_BOARD", "BEFORE_BOARD"),
                allowNull: false,
            },
            transfers_allowed: {
                type: Sequelize.ENUM("NO_TRANSFER", "TRANSFER_ONCE", "TRANSFER_TWICE", "UNLIMITED_TRANSFERS"),
                allowNull: false,
            },
            transfer_duration: {
                type: Sequelize.INTEGER,
                allowNull: true,
            },
            agency_account_id: {
                type: Sequelize.TEXT,
                allowNull: false,
                // references: {
                //   model: 'agency_accounts',  // Reference to the AgencyAccount table
                //   key: 'agency_account_id',
                // },
                // onDelete: 'CASCADE',
                // onUpdate: 'CASCADE',
            },
        });

        // Unique Composite Index
        await queryInterface.addIndex('fare_attributes', {
            unique: true,
            fields: ['fare_id', 'agency_account_id'],
            name: 'unique_fareAttributes_fareId_agencyAccountId',
            using: 'BTREE',
        });

        // Foreign Key Constraint: AgencyAccount
        await queryInterface.addConstraint('fare_attributes', {
            fields: ['agency_account_id'],
            type: 'foreign key',
            name: 'fk_fareAttributes_agencyAccountId',
            references: {
                table: 'agency_accounts',
                field: 'agency_account_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        // Foreign Key Constraint: FareRule (HasMany)
        // await queryInterface.addConstraint('fare_rules', {
        //   fields: ['fare_id'],
        //   type: 'foreign key',
        //   name: 'fk_fareRules_fareId',
        //   references: {
        //     table: 'fare_attributes',
        //     field: 'fare_id',
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE',
        // });

        // Foreign Key Constraint: FareRiderCategory (HasMany)
        // await queryInterface.addConstraint('fare_rider_categories', {
        //   fields: ['fare_id'],
        //   type: 'foreign key',
        //   name: 'fk_fareRiderCategories_fareId',
        //   references: {
        //     table: 'fare_attributes',
        //     field: 'fare_id',
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE',
        // });
    },

    async down(queryInterface, _Sequelize) {
        // await queryInterface.removeConstraint(
        //   "fare_rider_categories",
        //   "fk_fareRiderCategories_fareId"
        // );
        // await queryInterface.removeConstraint(
        //   "fare_rules",
        //   "fk_fareRules_fareId"
        // );
        await queryInterface.removeConstraint(
            "fare_attributes",
            "fk_fareAttributes_agencyAccountId"
        );
        await queryInterface.removeIndex('fare_attributes', 'unique_fareAttributes_fareId_agencyAccountId');
        await queryInterface.dropTable('fare_attributes');
    },
};
