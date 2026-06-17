"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable("accounts", {
            account_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
                unique: true,
            },
            agency_account_id: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
                // references: {
                //   model: "agency_accounts",
                //   key: "agency_account_id",
                // },
                // onDelete: "CASCADE",
            },
            patron_account_id: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null,
                // references: {
                //   model: "patron_accounts",
                //   key: "id",
                // },
                // onDelete: "CASCADE",
            },
        });
        // Association 1: Account belongsTo AgencyAccount
        await queryInterface.addConstraint("accounts", {
            fields: ["agency_account_id"],
            type: "foreign key",
            name: "fk_accounts_agencyAccountId",
            references: {
                table: "agency_accounts",
                field: "agency_account_id",
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE",
        });

        // Association 2: Account belongsTo PatronAccount
        await queryInterface.addConstraint("accounts", {
            fields: ["patron_account_id"],
            type: "foreign key",
            name: "fk_accounts_patronAccountId",
            references: {
                table: "patron_accounts",
                field: "patron_account_id",
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE",
        });

        // Association 3: Account hasMany User
        // await queryInterface.addConstraint("users", {
        //   fields: ["account_id"],
        //   type: "foreign key",
        //   name: "fk_users_accountId",
        //   references: {
        //     table: "accounts",
        //     field: "account_id",
        //   },
        //   onDelete: "CASCADE",
        //   onUpdate: "CASCADE",
        // });

        // Association 4: Account hasMany Route
        // await queryInterface.addConstraint("routes", {
        //   fields: ["account_id"],
        //   type: "foreign key",
        //   name: "fk_routes_accountId",
        //   references: {
        //     table: "accounts",
        //     field: "account_id",
        //   },
        //   onDelete: "CASCADE",
        //   onUpdate: "CASCADE",
        // });

        // Association 5: Account hasMany CalendarService
        // await queryInterface.addConstraint("calendar_services", {
        //   fields: ["account_id"],
        //   type: "foreign key",
        //   name: "fk_calendarServices_accountId",
        //   references: {
        //     table: "accounts",
        //     field: "account_id",
        //   },
        //   onDelete: "CASCADE",
        //   onUpdate: "CASCADE",
        // });

        // Association 6: Account hasMany Zone
        // await queryInterface.addConstraint("zones", {
        //   fields: ["account_id"],
        //   type: "foreign key",
        //   name: "fk_zones_accountId",
        //   references: {
        //     table: "accounts",
        //     field: "account_id",
        //   },
        //   onDelete: "CASCADE",
        //   onUpdate: "CASCADE",
        //   });
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.removeConstraint(
            "accounts",
            "fk_accounts_agencyAccountId"
        );
        await queryInterface.removeConstraint(
            "accounts",
            "fk_accounts_patronAccountId"
        );
        // await queryInterface.removeConstraint("users", "fk_users_accountId");
        // await queryInterface.removeConstraint("routes", "fk_routes_accountId");
        // await queryInterface.removeConstraint(
        //   "calendar_services",
        //   "fk_calendarServices_accountId"
        // );
        // await queryInterface.removeConstraint("zones", "fk_zones_accountId");

        await queryInterface.dropTable("accounts");
    },
};
