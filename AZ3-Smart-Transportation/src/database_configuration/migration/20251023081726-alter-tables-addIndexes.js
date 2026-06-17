'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, _Sequelize) {
        // Add indexes to sessions table
        await queryInterface.addIndex("sessions", {
            fields: ["session_token"],
            name: "idx_sessions_sessionToken",
            using: "BTREE",
        });
        await queryInterface.addIndex("sessions", {
            fields: ["user_id"],
            name: "idx_sessions_userId",
            using: "BTREE",
        });
        await queryInterface.addIndex("sessions", {
            fields: ["session_expire_timestamp"],
            name: "idx_sessions_expireTimestamp",
            using: "BTREE",
        });

        // Add indexes to trips table
        await queryInterface.addIndex("trips", {
            fields: ["service_id", "departure_time"],
            name: "idx_trips_serviceId_departureTime",
            using: "BTREE",
        });
        await queryInterface.addIndex("trips", {
            fields: ["route_id", "status"],
            name: "idx_trips_routeId_status",
            using: "BTREE",
        });
        await queryInterface.addIndex("trips", {
            fields: ["origin_node_id", "destination_node_id"],
            name: "idx_trips_originDestination",
            using: "BTREE",
        });

        // Add indexes to agency_nodes table
        await queryInterface.addIndex("agency_nodes", {
            fields: ["is_out_of_service"],
            name: "idx_agencyNodes_isOutOfService",
            using: "BTREE",
        });
        await queryInterface.addIndex("agency_nodes", {
            fields: ["agency_account_id", "is_out_of_service"],
            name: "idx_agencyNodes_agencyAccountId_isOutOfService",
            using: "BTREE",
        });
        await queryInterface.addIndex("agency_nodes", {
            fields: ["agency_node_type"],
            name: "idx_agencyNodes_agencyNodeType",
            using: "BTREE",
        });
        await queryInterface.addIndex("agency_nodes", {
            fields: ["latitude", "longitude", "is_out_of_service"],
            name: "idx_agencyNodes_lat_lng_service",
            using: "BTREE",
        });
        await queryInterface.addIndex("agency_nodes", {
            fields: ["system_parent_node_id"],
            name: "idx_agencyNodes_systemParentNodeId",
            using: "BTREE",
        });

        // Add indexes to routes table
        // Note: idx_routes_isOutOfService already exists from previous migration
        await queryInterface.addIndex("routes", {
            fields: ["account_id", "is_out_of_service"],
            name: "idx_routes_accountId_isOutOfService",
            using: "BTREE",
        });

        // Add indexes to trip_nodes table
        await queryInterface.addIndex("trip_nodes", {
            fields: ["trip_id", "departure_time"],
            name: "idx_tripNodes_tripId_departureTime",
            using: "BTREE",
        });
        await queryInterface.addIndex("trip_nodes", {
            fields: ["trip_id", "arrival_time"],
            name: "idx_tripNodes_tripId_arrivalTime",
            using: "BTREE",
        });
        await queryInterface.addIndex("trip_nodes", {
            fields: ["agency_node_id", "status"],
            name: "idx_tripNodes_agencyNodeId_status",
            using: "BTREE",
        });

        // Add indexes to calendar_service_dates table
        await queryInterface.addIndex("calendar_service_dates", {
            fields: ["service_date"],
            name: "idx_calendarServiceDates_serviceDate",
            using: "BTREE",
        });

        // Add indexes to accounts table
        await queryInterface.addIndex("accounts", {
            fields: ["agency_account_id"],
            name: "idx_accounts_agencyAccountId",
            using: "BTREE",
        });
        await queryInterface.addIndex("accounts", {
            fields: ["patron_account_id"],
            name: "idx_accounts_patronAccountId",
            using: "BTREE",
        });

        // Add indexes to users table
        await queryInterface.addIndex("users", {
            fields: ["email"],
            name: "idx_users_email",
            using: "BTREE",
        });
        // Note: phone_number column does not exist in users table

        // Add indexes to system_nodes table
        await queryInterface.addIndex("system_nodes", {
            fields: ["service_cut_off_start"],
            name: "idx_systemNodes_serviceCutOffStart",
            using: "BTREE",
        });
        await queryInterface.addIndex("system_nodes", {
            fields: ["service_cut_off_end"],
            name: "idx_systemNodes_serviceCutOffEnd",
            using: "BTREE",
        });
        await queryInterface.addIndex("system_nodes", {
            fields: ["service_cut_off_start", "service_cut_off_end"],
            name: "idx_systemNodes_serviceCutOffRange",
            using: "BTREE",
        });

        // Add indexes to node_templates table
        await queryInterface.addIndex("node_templates", {
            fields: ["priority"],
            name: "idx_nodeTemplates_priority",
            using: "BTREE",
        });

        // Add indexes to fare_attributes table
        await queryInterface.addIndex("fare_attributes", {
            fields: ["agency_account_id"],
            name: "idx_fareAttributes_agencyAccountId",
            using: "BTREE",
        });

        // Add indexes to fare_rider_categories table
        await queryInterface.addIndex("fare_rider_categories", {
            fields: ["fare_id"],
            name: "idx_fareRiderCategories_fareId",
            using: "BTREE",
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove indexes from fare_rider_categories table
        await queryInterface.removeIndex("fare_rider_categories", "idx_fareRiderCategories_fareId");

        // Remove indexes from fare_attributes table
        await queryInterface.removeIndex("fare_attributes", "idx_fareAttributes_agencyAccountId");

        // Remove indexes from node_templates table
        await queryInterface.removeIndex("node_templates", "idx_nodeTemplates_priority");

        // Remove indexes from system_nodes table
        await queryInterface.removeIndex("system_nodes", "idx_systemNodes_serviceCutOffRange");
        await queryInterface.removeIndex("system_nodes", "idx_systemNodes_serviceCutOffEnd");
        await queryInterface.removeIndex("system_nodes", "idx_systemNodes_serviceCutOffStart");

        // Remove indexes from users table
        await queryInterface.removeIndex("users", "idx_users_email");

        // Remove indexes from accounts table
        await queryInterface.removeIndex("accounts", "idx_accounts_patronAccountId");
        await queryInterface.removeIndex("accounts", "idx_accounts_agencyAccountId");

        // Remove indexes from calendar_service_dates table
        await queryInterface.removeIndex("calendar_service_dates", "idx_calendarServiceDates_serviceDate");

        // Remove indexes from trip_nodes table
        await queryInterface.removeIndex("trip_nodes", "idx_tripNodes_agencyNodeId_status");
        await queryInterface.removeIndex("trip_nodes", "idx_tripNodes_tripId_arrivalTime");
        await queryInterface.removeIndex("trip_nodes", "idx_tripNodes_tripId_departureTime");

        // Remove indexes from routes table
        await queryInterface.removeIndex("routes", "idx_routes_accountId_isOutOfService");
        // Note: idx_routes_isOutOfService was created in previous migration, not removing it

        // Remove indexes from agency_nodes table
        await queryInterface.removeIndex("agency_nodes", "idx_agencyNodes_systemParentNodeId");
        await queryInterface.removeIndex("agency_nodes", "idx_agencyNodes_lat_lng_service");
        await queryInterface.removeIndex("agency_nodes", "idx_agencyNodes_agencyNodeType");
        await queryInterface.removeIndex("agency_nodes", "idx_agencyNodes_agencyAccountId_isOutOfService");
        await queryInterface.removeIndex("agency_nodes", "idx_agencyNodes_isOutOfService");

        // Remove indexes from trips table
        await queryInterface.removeIndex("trips", "idx_trips_originDestination");
        await queryInterface.removeIndex("trips", "idx_trips_routeId_status");
        await queryInterface.removeIndex("trips", "idx_trips_serviceId_departureTime");

        // Remove indexes from sessions table
        await queryInterface.removeIndex("sessions", "idx_sessions_expireTimestamp");
        await queryInterface.removeIndex("sessions", "idx_sessions_userId");
        await queryInterface.removeIndex("sessions", "idx_sessions_sessionToken");
    }
};
