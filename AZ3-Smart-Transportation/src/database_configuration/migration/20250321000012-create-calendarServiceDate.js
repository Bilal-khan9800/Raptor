'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('calendar_service_dates', {
            calendar_service_date_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            service_date: {
                type: Sequelize.DATEONLY,
                allowNull: false,
            },
            service_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                // references: {
                //   model: 'calendar_services', // Reference to the calendar_services table
                //   key: 'calendar_service_id',
                // },
                // onDelete: 'CASCADE',
                // onUpdate: 'CASCADE',
            },
        });

        // Index for uniqueness on (calendar_service_id, service_date)
        await queryInterface.addIndex('calendar_service_dates', {
            unique: true,
            fields: ['service_id', 'service_date'],
            name: 'unique_calendarServiceDates_serviceId_serviceDate',
            using: 'BTREE',
        });

        // Foreign Key Constraint for Association with CalendarService
        await queryInterface.addConstraint('calendar_service_dates', {
            fields: ['service_id'],
            type: 'foreign key',
            name: 'fk_calendarServiceDates_serviceId',
            references: {
                table: 'calendar_services',
                field: 'service_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeConstraint('calendar_service_dates', 'fk_calendarServiceDates_serviceId');
        await queryInterface.removeIndex('calendar_service_dates', 'unique_calendarServiceDates_serviceId_serviceDate');
        await queryInterface.dropTable('calendar_service_dates');
    },
};
