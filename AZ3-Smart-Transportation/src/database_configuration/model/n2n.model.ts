// import {DataTypes, Model} from "sequelize";
// import {sequelize} from "../db.config";
//
// class NodeToNode extends Model {
//     static associate(models: any) {
//         // NodeToNode.belongsTo(models.SystemNode, {
//         //     foreignKey: {
//         //         name: "originNodeId",
//         //         allowNull: false
//         //     },
//         //     onDelete: "CASCADE",
//         //     as: "originNode"
//         // });
//         // NodeToNode.belongsTo(models.SystemNode, {
//         //     foreignKey: {
//         //         name: "destinationNodeId",
//         //         allowNull: false
//         //     },
//         //     onDelete: "CASCADE",
//         //     as: "destinationNode"
//         // });
//
//         NodeToNode.belongsTo(models.AgencyNode, {
//             foreignKey: {
//                 name: "originNodeId",
//                 allowNull: false
//             },
//             onDelete: "CASCADE",
//             as: "originNode"
//         });
//         NodeToNode.belongsTo(models.AgencyNode, {
//             foreignKey: {
//                 name: "destinationNodeId",
//                 allowNull: false
//             },
//             onDelete: "CASCADE",
//             as: "destinationNode"
//         });
//     }
// }
//
// NodeToNode.init(
//     {
//         n2nId: {
//             type: DataTypes.INTEGER,
//             allowNull: false,
//             primaryKey: true,
//             autoIncrement: true
//         },
//         distance: {
//             type: DataTypes.REAL,
//             allowNull: false
//         },
//         duration: {
//             type: DataTypes.REAL,
//             allowNull: false
//         }
//     },
//     {
//         sequelize,
//         modelName: "NodeToNode",
//         tableName: "n2n",
//         paranoid: false,
//         timestamps: false,
//         underscored: true,
//         indexes: [
//             {
//                 unique: true,
//                 fields: ['origin_node_id', 'destination_node_id'],
//                 name: 'unique_n2n_originNodeId_destinationNodeId',
//                 using: "BTREE"
//             }
//         ]
//     }
// );
//
// NodeToNode.beforeDestroy(async (_instance, _options) => {
//     throw new Error('Cannot delete n2n directly');
// });
//
// export default NodeToNode;
