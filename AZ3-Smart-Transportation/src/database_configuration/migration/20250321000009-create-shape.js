'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the shapes table
        await queryInterface.createTable('shapes', {
            id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true
            },
            shape_id: {
                type: Sequelize.TEXT,
                allowNull: false
            },
            agency_account_id: {
                type: Sequelize.TEXT,
                allowNull: false
            }
        });

        // Add unique index on shape_id and agency_account_id
        await queryInterface.addIndex('shapes', ['shape_id', 'agency_account_id'], {
            unique: true,
            name: 'unique_shapes_shapeId_agencyAccountId'
        });

        // Association: Shape belongs to AgencyAccount
        await queryInterface.addConstraint('shapes', {
            fields: ['agency_account_id'],
            type: 'foreign key',
            name: 'fk_shapes_agencyAccountId',
            references: {
                table: 'agency_accounts',
                field: 'agency_account_id'
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE'
        });

        // Association: Shape hasMany ShapePoints
        // await queryInterface.addConstraint('shape_points', {
        //   fields: ['shape_id'],
        //   type: 'foreign key',
        //   name: 'fk_shapePoints_shapeId',
        //   references: {
        //     table: 'shapes',
        //     field: 'shape_id'
        //   },
        //   onDelete: 'CASCADE',
        //   onUpdate: 'CASCADE'
        // });
    },

    async down(queryInterface, _Sequelize) {
        // Remove the foreign key from shape_points to shapes
        // await queryInterface.removeConstraint('shape_points', 'fk_shapePoints_shapeId');

        // Remove the foreign key from shapes to agency_accounts
        await queryInterface.removeConstraint('shapes', 'fk_shapes_agencyAccountId');

        // Remove the unique index on shape_id and agency_account_id
        await queryInterface.removeIndex('shapes', 'unique_shapes_shapeId_agencyAccountId');

        // Drop the shapes table
        await queryInterface.dropTable('shapes');
    }
};
