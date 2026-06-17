'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('calendar_services', {
            service_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true
            },
            calendar_service_id: {
                type: Sequelize.STRING,
                allowNull: false,
            },
            service_description: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            account_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                // references: {
                //   model: 'accounts', // Referencing the accounts table
                //   key: 'account_id',
                // },
                // onDelete: 'CASCADE',
                // onUpdate: 'CASCADE',
            },
        });

        // Indexes
        await queryInterface.addIndex('calendar_services', {
            unique: true,
            fields: ['calendar_service_id', 'account_id'],
            name: 'unique_calendarServices_calendarServiceId_accountId',
            using: 'BTREE',
        });

        // Foreign Key Constraints
        // Association with Account
        await queryInterface.addConstraint('calendar_services', {
            fields: ['account_id'],
            type: 'foreign key',
            name: 'fk_calendarServices_accountId',
            references: {
                table: 'accounts',
                field: 'account_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        // Association with CalendarServiceDate
        // await queryInterface.addConstraint('calendar_service_dates', {
        //   fields: ['calendar_service_id'],
        //   type: 'foreign key',
        //   name: 'fk_calendarServiceDates_calendarServiceId',
        //   references: {
        //     table: 'calendar_services',
        //     field: 'calendar_service_id',
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE',
        // });
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeConstraint('calendar_services', 'fk_calendarServices_accountId');
        await queryInterface.removeIndex('calendar_services', 'unique_calendarServices_calendarServiceId_accountId');
        await queryInterface.dropTable('calendar_services');
    },
};
