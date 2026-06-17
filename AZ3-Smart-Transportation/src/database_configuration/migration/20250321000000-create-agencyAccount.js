"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable("agency_accounts", {
            agency_account_id: {
                type: Sequelize.TEXT,
                allowNull: false,
                primaryKey: true,
            },
            agency_name: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            clipper_code: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            time_zone: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            phone_number: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            last_updated_date: {
                type: Sequelize.DATE,
                allowNull: false,
            },
        });

        // Association 1: AgencyAccount hasOne Account
        // await queryInterface.addConstraint("accounts", {
        //   fields: ["agency_account_id"],
        //   type: "foreign key",
        //   name: "fk_accounts_agencyAccountId",
        //   references: {
        //     table: "agency_accounts",
        //     field: "agency_account_id",
        //   },
        //   onDelete: "CASCADE",
        //   onUpdate: "CASCADE",
        // });

        // Association 2: AgencyAccount hasMany AgencyNode
        // await queryInterface.addConstraint("agency_nodes", {
        //   fields: ["agency_account_id"],
        //   type: "foreign key",
        //   name: "fk_agencyNodes_agencyAccountId",
        //   references: {
        //     table: "agency_accounts",
        //     field: "agency_account_id",
        //   },
        //   onDelete: "CASCADE",
        //   onUpdate: "CASCADE",
        // });

        // Association 3: AgencyAccount hasMany FareAttribute
        // await queryInterface.addConstraint("fare_attributes", {
        //   fields: ["agency_account_id"],
        //   type: "foreign key",
        //   name: "fk_fareAttributes_agencyAccountId",
        //   references: {
        //     table: "agency_accounts",
        //     field: "agency_account_id",
        //   },
        //   onDelete: "CASCADE",
        //   onUpdate: "CASCADE",
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Remove associations
        // await queryInterface.removeConstraint(
        //   "accounts",
        //   "fk_accounts_agencyAccountId"
        // );
        // await queryInterface.removeConstraint(
        //   "agency_nodes",
        //   "fk_agencyNodes_agencyAccountId"
        // );
        // await queryInterface.removeConstraint(
        //   "fare_attributes",
        //   "fk_fareAttributes_agencyAccountId"
        // );

        // Drop the agency_accounts table
        await queryInterface.dropTable("agency_accounts");
    },
};
