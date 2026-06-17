// 'use strict';
//
// /** @type {import('sequelize-cli').Migration} */
// module.exports = {
//     async up(queryInterface, Sequelize) {
//         // Create the agencyNodes_nodeServices intermediate table
//         await queryInterface.createTable('agencyNodes_nodeServices', {
//             agency_node_agency_node_id: {
//                 type: Sequelize.INTEGER,
//                 allowNull: false,
//                 primaryKey: true,
//             },
//             node_service_node_service_id: {
//                 type: Sequelize.INTEGER,
//                 allowNull: false,
//                 primaryKey: true,
//             },
//         });
//         // Associations (Foreign Keys) with Constraints for agencyNodes_nodeServices
//         await queryInterface.addConstraint('agencyNodes_nodeServices', {
//             fields: ['agency_node_agency_node_id'],
//             type: 'foreign key',
//             name: 'fk_agencyNodes_nodeServices_agencyNodeId',
//             references: {
//                 table: 'agency_nodes',
//                 field: 'id',
//             },
//             onDelete: 'CASCADE',
//             onUpdate: 'CASCADE',
//         });
//
//         await queryInterface.addConstraint('agencyNodes_nodeServices', {
//             fields: ['node_service_node_service_id'],
//             type: 'foreign key',
//             name: 'fk_agencyNodes_nodeServices_nodeServiceId',
//             references: {
//                 table: 'node_services',
//                 field: 'node_service_id',
//             },
//             onDelete: 'CASCADE',
//             onUpdate: 'CASCADE',
//         });
//
//         // Indexes for optimization
//         await queryInterface.addIndex('agencyNodes_nodeServices', {
//             fields: ['agency_node_agency_node_id'],
//             name: 'fki_agencyNodes_nodeServices_agencyNodeId',
//             using: 'BTREE',
//         });
//
//         await queryInterface.addIndex('agencyNodes_nodeServices', {
//             fields: ['node_service_node_service_id'],
//             name: 'fki_agencyNodes_nodeServices_nodeServiceId',
//             using: 'BTREE',
//         });
//     },
//
//     async down(queryInterface, _Sequelize) {
//         // Remove constraints and indexes for agencyNodes_nodeServices
//         await queryInterface.removeConstraint('agencyNodes_nodeServices', 'fk_agencyNodes_nodeServices_agencyNodeId');
//         await queryInterface.removeConstraint('agencyNodes_nodeServices', 'fk_agencyNodes_nodeServices_nodeServiceId');
//
//         await queryInterface.removeIndex('agencyNodes_nodeServices', 'fki_agencyNodes_nodeServices_agencyNodeId');
//         await queryInterface.removeIndex('agencyNodes_nodeServices', 'fki_agencyNodes_nodeServices_nodeServiceId');
//
//         // Drop the agencyNodes_nodeServices table
//         await queryInterface.dropTable('agencyNodes_nodeServices');
//     }
// };
