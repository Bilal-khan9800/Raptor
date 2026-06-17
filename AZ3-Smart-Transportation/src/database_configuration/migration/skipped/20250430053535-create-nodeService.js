// 'use strict';
//
// /** @type {import('sequelize-cli').Migration} */
// module.exports = {
//     async up(queryInterface, Sequelize) {
//         // Create the node_services table
//         await queryInterface.createTable('node_services', {
//             node_service_id: {
//                 type: Sequelize.INTEGER,
//                 allowNull: false,
//                 primaryKey: true,
//                 autoIncrement: true,
//             },
//             node_service_name: {
//                 type: Sequelize.TEXT,
//                 allowNull: false,
//             },
//             logo: {
//                 type: Sequelize.TEXT,
//                 allowNull: false,
//             },
//         });
//     },
//
//     async down(queryInterface, _Sequelize) {
//         // Drop the node_services table
//         await queryInterface.dropTable('node_services');
//     }
// };
