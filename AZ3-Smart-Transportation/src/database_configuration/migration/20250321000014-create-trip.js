"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the trips table
        await queryInterface.createTable("trips", {
            id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            trip_id: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            trip_name: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            departure_time: {
                type: Sequelize.TIME,
                allowNull: true,
                defaultValue: null,
            },
            capacity: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null,
            },
            max_wait: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null,
            },
            status: {
                type: Sequelize.ENUM("NEW", "OPEN", "CLOSED", "UNDERWAY"),
                allowNull: false,
                defaultValue: "NEW",
            },
            fixed_trip: {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: true,
            },
            departure_flexibility: {
                type: Sequelize.SMALLINT,
                allowNull: true,
                defaultValue: null,
            },
            head_sign: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            },
            direction: {
                type: Sequelize.ENUM(
                    "NORTH",
                    "SOUTH",
                    "EAST",
                    "WEST",
                    "NORTHEAST",
                    "NORTHWEST",
                    "SOUTHEAST",
                    "SOUTHWEST",
                    "CLOCKWISE",
                    "COUNTERCLOCKWISE",
                    "INBOUND",
                    "OUTBOUND",
                    "LOOP",
                    "A LOOP",
                    "B LOOP"
                ),
                allowNull: true,
                defaultValue: null,
            },
            shape_id: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null,
            },
            service_id: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null,
            },
            route_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
            origin_node_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
            destination_node_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
            },
        });

        // Adding Foreign Keys using addConstraint
        await queryInterface.addConstraint("trips", {
            fields: ["shape_id"],
            type: "foreign key",
            name: "fk_trips_shapeId",
            references: {
                table: "shapes",
                field: "id",
            },
            onDelete: "RESTRICT",
            onUpdate: "CASCADE",
        });

        await queryInterface.addConstraint("trips", {
            fields: ["service_id"],
            type: "foreign key",
            name: "fk_trips_serviceId",
            references: {
                table: "calendar_services",
                field: "service_id",
            },
            onDelete: "RESTRICT",
            onUpdate: "CASCADE",
        });

        await queryInterface.addConstraint("trips", {
            fields: ["route_id"],
            type: "foreign key",
            name: "fk_trips_routeId",
            references: {
                table: "routes",
                field: "id",
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE",
        });

        // Uncomment if needed for trip_template_id
        // await queryInterface.addConstraint('trips', {
        //   fields: ['trip_template_id'],
        //   type: 'foreign key',
        //   name: 'fk_trips_trip_template_id',
        //   references: {
        //     table: 'trip_templates',
        //     field: 'id'
        //   },
        //   onDelete: 'RESTRICT',
        //   onUpdate: 'CASCADE'
        // });

        await queryInterface.addConstraint("trips", {
            fields: ["origin_node_id"],
            type: "foreign key",
            name: "fk_trips_originNodeId",
            references: {
                table: "agency_nodes",
                field: "id",
            },
            onDelete: "RESTRICT",
            onUpdate: "CASCADE",
        });

        await queryInterface.addConstraint("trips", {
            fields: ["destination_node_id"],
            type: "foreign key",
            name: "fk_trips_destinationNodeId",
            references: {
                table: "agency_nodes",
                field: "id",
            },
            onDelete: "RESTRICT",
            onUpdate: "CASCADE",
        });

        // Adding Indexes
        await queryInterface.addIndex("trips", {
            fields: ["status"],
            name: "idx_trips_status",
            using: "BTREE",
        });

        await queryInterface.addIndex("trips", {
            fields: ["origin_node_id"],
            name: "idx_trips_originNodeId",
            using: "BTREE",
        });

        await queryInterface.addIndex("trips", {
            fields: ["destination_node_id"],
            name: "idx_trips_destinationNodeId",
            using: "BTREE",
        });

        await queryInterface.addIndex("trips", {
            unique: true,
            fields: ["trip_id", "route_id"],
            name: "unique_trips_routeId_tripId",
            using: "BTREE",
        });

        // await queryInterface.addIndex('trips', {
        //   fields: ['calendar_service_id', 'id'],
        //   name: 'idx_trips_id_calendarServiceId',
        //   using: 'BTREE'
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Remove Foreign Keys
        await queryInterface.removeConstraint("trips", "fk_trips_shapeId");
        await queryInterface.removeConstraint("trips", "fk_trips_serviceId");
        await queryInterface.removeConstraint("trips", "fk_trips_routeId");
        //await queryInterface.removeConstraint('trips', 'trip_template_id');
        await queryInterface.removeConstraint("trips", "fk_trips_originNodeId");
        await queryInterface.removeConstraint("trips", "fk_trips_destinationNodeId");

        // Remove Indexes
        await queryInterface.removeIndex("trips", "idx_trips_status");
        await queryInterface.removeIndex("trips", "idx_trips_originNodeId");
        await queryInterface.removeIndex("trips", "idx_trips_destinationNodeId");
        await queryInterface.removeIndex("trips", "unique_trips_routeId_tripId");
        // await queryInterface.removeIndex('trips', 'idx_trips_id_calendarServiceId');

        // Drop the trips table
        await queryInterface.dropTable("trips");
    },
};
