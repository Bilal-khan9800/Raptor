"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the patron_vehicles table
        await queryInterface.createTable("patron_vehicles", {
            id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            vehicle_description: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            capacity: {
                type: Sequelize.SMALLINT,
                allowNull: false,
                defaultValue: 1,
            },
            is_active: {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            },
            account_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
        });

        // Indexes
        await queryInterface.addIndex("patron_vehicles", ["account_id"], {
            name: "idx_patronVehicles_accountId",
            using: "BTREE",
        });

        await queryInterface.addIndex("patron_vehicles", {
            fields: ["is_active"],
            name: "idx_patronVehicles_isActive",
            using: "BTREE",
            where: {
                is_active: true,
            },
        });

        // Foreign key constraint to accounts table
        await queryInterface.addConstraint("patron_vehicles", {
            fields: ["account_id"],
            type: "foreign key",
            name: "fk_patronVehicles_accountId",
            references: {
                table: "accounts",
                field: "account_id",
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE",
        });
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeConstraint(
            "patron_vehicles",
            "fk_patronVehicles_accountId"
        );
        await queryInterface.removeIndex(
            "patron_vehicles",
            "idx_patronVehicles_accountId"
        );
        await queryInterface.removeIndex(
            "patron_vehicles",
            "idx_patronVehicles_isActive"
        );
        await queryInterface.dropTable("patron_vehicles");
    },
};
