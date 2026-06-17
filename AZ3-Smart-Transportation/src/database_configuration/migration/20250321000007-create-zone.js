'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the zones table
        await queryInterface.createTable('zones', {
            zone_id: {
                type: Sequelize.STRING,
                allowNull: false,
                primaryKey: true
            },
            zone_name: {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null
            },
            account_id: {
                type: Sequelize.INTEGER,
                allowNull: false
            }
        });

        // Create unique index on zone_id and account_id
        await queryInterface.addIndex('zones', ['zone_id', 'account_id'], {
            unique: true,
            name: 'unique_zones_zoneId_accountId'
        });

        // Association: Zone belongs to Account
        await queryInterface.addConstraint('zones', {
            fields: ['account_id'],
            type: 'foreign key',
            name: 'fk_zones_accountId',
            references: {
                table: 'accounts',
                field: 'account_id'
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE'
        });

        // Association: Zone hasMany FareRules (originZoneId)
        // await queryInterface.addConstraint('fare_rules', {
        //   fields: ['origin_zone_id'],
        //   type: 'foreign key',
        //   name: 'fk_fareRules_originZoneId',
        //   references: {
        //     table: 'zones',
        //     field: 'zone_id'
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE'
        // });

        // // Association: Zone hasMany FareRules (destinationZoneId)
        // await queryInterface.addConstraint('fare_rules', {
        //   fields: ['destination_zone_id'],
        //   type: 'foreign key',
        //   name: 'fk_fareRules_destinationZoneId',
        //   references: {
        //     table: 'zones',
        //     field: 'zone_id'
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE'
        // });

        // Association: Zone hasMany FareRules (containsId)
        // await queryInterface.addConstraint('fare_rules', {
        //   fields: ['contains_id'],
        //   type: 'foreign key',
        //   name: 'fk_fareRules_containsId',
        //   references: {
        //     table: 'zones',
        //     field: 'zone_id'
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE'
        // });

        // Association: Zone hasMany AgencyNodes
        // await queryInterface.addConstraint('agency_nodes', {
        //   fields: ['zone_id'],
        //   type: 'foreign key',
        //   name: 'fk_agencyNodes_zoneId',
        //   references: {
        //     table: 'zones',
        //     field: 'zone_id'
        //   },
        //   onDelete: 'RESTRICT',
        //   onUpdate: 'CASCADE'
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Remove foreign keys and unique index
        await queryInterface.removeConstraint('zones', 'fk_zones_accountId');
        // await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_originZoneId');
        // await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_destinationZoneId');
        // await queryInterface.removeConstraint('fare_rules', 'fk_fareRules_containsId');
        // await queryInterface.removeConstraint('agency_nodes', 'fk_agencyNodes_zoneId');
        await queryInterface.removeIndex('zones', 'unique_zones_zoneId_accountId');

        // Drop the zones table
        await queryInterface.dropTable('zones');
    }
};
