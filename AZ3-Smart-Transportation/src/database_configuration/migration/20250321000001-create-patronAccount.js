'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the patron_accounts table
        await queryInterface.createTable('patron_accounts', {
            patron_account_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            first_name: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            last_name: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            address: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            city: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            state_province: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            zip_postal_code: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            phone_number: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            time_zone: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
        });

        // Association 1: PatronAccount hasMany RiderTrip
        // await queryInterface.addConstraint('rider_trips', {
        //   fields: ['patron_id'],
        //   type: 'foreign key',
        //   name: 'fk_riderTrips_patronId',
        //   references: {
        //     table: 'patron_accounts',
        //     field: 'patron_account_id',
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE',
        // });

        // Association 2: PatronAccount hasOne Account
        // await queryInterface.addConstraint('accounts', {
        //   fields: ['patron_account_id'],
        //   type: 'foreign key',
        //   name: 'fk_accounts_patronAccountId',
        //   references: {
        //     table: 'patron_accounts',
        //     field: 'patron_account_id',
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE',
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Remove associations
        // await queryInterface.removeConstraint('rider_trips', 'fk_riderTrips_patronId');
        //await queryInterface.removeConstraint('accounts', 'fk_accounts_patronAccountId');

        // Drop the table
        await queryInterface.dropTable('patron_accounts');
    },
};