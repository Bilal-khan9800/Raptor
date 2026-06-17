'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create the shape_points table
        await queryInterface.createTable('shape_points', {
            shape_point_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true
            },
            shape_id: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            latitude: {
                type: Sequelize.FLOAT,
                allowNull: false
            },
            longitude: {
                type: Sequelize.FLOAT,
                allowNull: false
            },
            distance_travelled: {
                type: Sequelize.FLOAT,
                allowNull: true,
                defaultValue: null
            },
            sequence: {
                type: Sequelize.INTEGER,
                allowNull: false
            }
        });

        // Association: ShapePoint belongs to Shape
        await queryInterface.addConstraint('shape_points', {
            fields: ['shape_id'],
            type: 'foreign key',
            name: 'fk_shapePoints_shapeId',
            references: {
                table: 'shapes',
                field: 'id'
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE'
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove the foreign key constraint
        await queryInterface.removeConstraint('shape_points', 'fk_shapePoints_shapeId');

        // Drop the shape_points table
        await queryInterface.dropTable('shape_points');
    }
};
