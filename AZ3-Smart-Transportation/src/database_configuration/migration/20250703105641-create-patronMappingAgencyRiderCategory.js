"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the patron_to_agency_fare_category_map table
        await queryInterface.createTable("patron_to_agency_fare_category_map", {
            patron_mapping_category_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            patron_fare_category: {
                type: Sequelize.ENUM("Adult", "Child", "Youth/Student", "Senior", "Disabled"),
                allowNull: false,
            },
            rider_category_id: {
                type: Sequelize.ENUM("2", "3", "4", "5", "6", "7", "11", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24", "25"),
                allowNull: false,
            },
            agency_account_id: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
        });

        // Adding Foreign Key for agency_account_id
        await queryInterface.addConstraint("patron_to_agency_fare_category_map", {
            fields: ["agency_account_id"],
            type: "foreign key",
            name: "fk_patron_mapping_agency_account_id",
            references: {
                table: "agency_accounts",
                field: "agency_account_id",
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE",
        });

        // Adding Unique Index for agency_account_id, rider_category_id, patron_fare_category
        await queryInterface.addIndex("patron_to_agency_fare_category_map", {
            unique: true,
            fields: ["agency_account_id", "rider_category_id", "patron_fare_category"],
            name: "unique_patron_mapping_agency_rider_fare",
            using: "BTREE",
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove Foreign Key
        await queryInterface.removeConstraint(
            "patron_to_agency_fare_category_map",
            "fk_patron_mapping_agency_account_id"
        );

        // Remove Indexes
        await queryInterface.removeIndex("patron_to_agency_fare_category_map", "unique_patron_mapping_agency_rider_fare");

        // Drop the patron_to_agency_fare_category_map table
        await queryInterface.dropTable("patron_to_agency_fare_category_map");
    },
};