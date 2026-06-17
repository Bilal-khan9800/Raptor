'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Table Creation: fare_rider_categories
        await queryInterface.createTable('fare_rider_categories', {
            fare_category_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            fare_id: {
                type: Sequelize.STRING,
                allowNull: false,
                // references: {
                //   model: 'fare_attributes',  // Reference to the FareAttribute table
                //   key: 'fare_id',
                // },
                // onDelete: 'CASCADE',
                // onUpdate: 'CASCADE',
            },
            rider_category_id: {
                type: Sequelize.ENUM("2", "3", "4", "5", "6", "7", "11", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24", "25"),
                allowNull: false,
            },
            rider_category_description: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            price: {
                type: Sequelize.FLOAT,
                allowNull: false,
            },
        });

        // Foreign Key Constraint: FareAttribute (BelongsTo)
        await queryInterface.addConstraint('fare_rider_categories', {
            fields: ['fare_id'],
            type: 'foreign key',
            name: 'fk_fareRiderCategories_fareId',
            references: {
                table: 'fare_attributes',
                field: 'fare_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeConstraint(
            "fare_rider_categories",
            "fk_fareRiderCategories_fareId"
        );
        await queryInterface.dropTable('fare_rider_categories');
    },
};
