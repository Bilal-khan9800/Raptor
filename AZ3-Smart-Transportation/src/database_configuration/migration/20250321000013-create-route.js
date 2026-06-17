'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the routes table
        await queryInterface.createTable('routes', {
            id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            route_id: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            route_long_name: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            route_short_name: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            route_description: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            route_color: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            route_type: {
                type: Sequelize.ENUM(
                    "TRAM_STREETCAR_RAIL(LIGHT)",
                    "SUBWAY_METRO",
                    "RAIL(LONG)",
                    "BUS(LONG)",
                    "FERRY",
                    "TRAM",
                    "LIFT(AERIAL)",
                    "FUNICULAR",
                    "TROLLEYBUS",
                    "MONORAIL"
                ),
                allowNull: false,
            },
            category: {
                type: Sequelize.ENUM(
                    "INTERREGIONAL OR INTERCITY",
                    "REGIONAL",
                    "LOCAL",
                    "COMMUNITY",
                    "CONNECTOR"
                ),
                allowNull: true,
                defaultValue: null,
            },
            sub_category: {
                type: Sequelize.ENUM(
                    "INTERREGIONAL OR INTERCITY",
                    "REGIONAL ALL DAY",
                    "REGIONAL PEAK",
                    "REGIONAL OWL",
                    "LOCAL ALL DAY",
                    "LOCAL PEAK",
                    "LOCAL OWL",
                    "COMMUNITY ALL DAY",
                    "COMMUNITY SPECIAL",
                    "COMMUNITY ONDEMAND",
                    "FIRST LAST MILE CONNECTOR"
                ),
                allowNull: true,
                defaultValue: null,
            },
            running_way: {
                type: Sequelize.ENUM(
                    "FULLY/PRIMARILY DEDICATED",
                    "LIMITED DEDICATED: HIGHWAY/HOV",
                    "LIMITED DEDICATED: LOCAL ROADWAY",
                    "SHARED, WITH SIGNAL PRIORITY",
                    "SHARED, NO PRIORITY"
                ),
                allowNull: true,
                defaultValue: null,
            },
            dbm_tag: {
                type: Sequelize.TEXT,
                allowNull: true,
            },
            account_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
        });

        // Association 1: Route belongsTo Account
        await queryInterface.addConstraint('routes', {
            fields: ['account_id'],
            type: 'foreign key',
            name: 'fk_routes_accountId',
            references: {
                table: 'accounts',
                field: 'account_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        // Association 2: Route hasMany Trip
        // await queryInterface.addConstraint('trips', {
        //   fields: ['route_id'],
        //   type: 'foreign key',
        //   name: 'fk_trips_routeId',
        //   references: {
        //     table: 'routes',
        //     field: 'id',
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE',
        // });

        // Association 3: Route hasMany FareRule
        // await queryInterface.addConstraint('fare_rules', {
        //   fields: ['route_id'],
        //   type: 'foreign key',
        //   name: 'fk_fareRules_routeId',
        //   references: {
        //     table: 'routes',
        //     field: 'id',
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE',
        // });

        // Unique index on route_id and account_id
        await queryInterface.addIndex('routes', ['route_id', 'account_id'], {
            unique: true,
            name: 'unique_routes_routeId_accountId',
            using: 'BTREE',
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove associations and indexes
        await queryInterface.removeConstraint('routes', 'fk_routes_accountId');
        // await queryInterface.removeConstraint('trips', 'fk_trips_routeId');
        // await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_routeId');
        await queryInterface.removeIndex('routes', 'unique_routes_routeId_accountId');

        // Drop the table
        await queryInterface.dropTable('routes');
    },
};
