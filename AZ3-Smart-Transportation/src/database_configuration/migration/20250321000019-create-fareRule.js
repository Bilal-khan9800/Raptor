'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the fare_rules table
        await queryInterface.createTable('fare_rules', {
            fare_rule_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
            },
            fare_id: {
                type: Sequelize.STRING,
                allowNull: false,
            },
            route_id: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: null,
            },
            origin_zone_id: {
                type: Sequelize.STRING,
                allowNull: true,
                defaultValue: null,
            },
            contains_id: {
                type: Sequelize.STRING,
                allowNull: true,
                defaultValue: null,
            },
            destination_zone_id: {
                type: Sequelize.STRING,
                allowNull: true,
                defaultValue: null,
            },
        });

        // Associations (Foreign Keys) with Constraints
        await queryInterface.addConstraint('fare_rules', {
            fields: ['fare_id'],
            type: 'foreign key',
            name: 'fk_fareRules_fareId',
            references: {
                table: 'fare_attributes',
                field: 'fare_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        await queryInterface.addConstraint('fare_rules', {
            fields: ['route_id'],
            type: 'foreign key',
            name: 'fk_fareRules_routeId',
            references: {
                table: 'routes',
                field: 'id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        await queryInterface.addConstraint('fare_rules', {
            fields: ['origin_zone_id'],
            type: 'foreign key',
            name: 'fk_fareRules_originZoneId',
            references: {
                table: 'zones',
                field: 'zone_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        await queryInterface.addConstraint('fare_rules', {
            fields: ['contains_id'],
            type: 'foreign key',
            name: 'fk_fareRules_containsZoneId',
            references: {
                table: 'zones',
                field: 'zone_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        await queryInterface.addConstraint('fare_rules', {
            fields: ['destination_zone_id'],
            type: 'foreign key',
            name: 'fk_fareRules_destinationZoneId',
            references: {
                table: 'zones',
                field: 'zone_id',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
        });

        // Indexes for optimization
        await queryInterface.addIndex('fare_rules', {
            fields: ['fare_id'],
            name: 'fki_fareRules_fareId',
            using: 'BTREE',
        });

        await queryInterface.addIndex('fare_rules', {
            fields: ['route_id'],
            name: 'fki_fareRules_routeId',
            using: 'BTREE',
        });

        await queryInterface.addIndex('fare_rules', {
            fields: ['origin_zone_id'],
            name: 'fki_fareRules_originZoneId',
            using: 'BTREE',
        });

        await queryInterface.addIndex('fare_rules', {
            fields: ['contains_id'],
            name: 'fki_fareRules_containsZoneId',
            using: 'BTREE',
        });

        await queryInterface.addIndex('fare_rules', {
            fields: ['destination_zone_id'],
            name: 'fki_fareRules_destinationZoneId',
            using: 'BTREE',
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove all constraints and indexes before dropping the table
        await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_fareId');
        await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_routeId');
        await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_originZoneId');
        await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_containsZoneId');
        await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_destinationZoneId');

        await queryInterface.removeIndex('fare_rules', 'fki_fareRules_fareId');
        await queryInterface.removeIndex('fare_rules', 'fki_fareRules_routeId');
        await queryInterface.removeIndex('fare_rules', 'fki_fareRules_originZoneId');
        await queryInterface.removeIndex('fare_rules', 'fki_fareRules_containsZoneId');
        await queryInterface.removeIndex('fare_rules', 'fki_fareRules_destinationZoneId');

        // Drop the table
        await queryInterface.dropTable('fare_rules');
    },
};
