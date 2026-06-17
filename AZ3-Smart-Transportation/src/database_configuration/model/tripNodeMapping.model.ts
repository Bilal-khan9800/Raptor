// import {DataTypes, Model} from "sequelize";
// import {sequelize} from "../db.config";
//
// class TripNodeMapping extends Model {
//     static associate(_models: any) {
//         // TripNodeMapping.belongsTo(models.TripNode, {
//         //     foreignKey: {
//         //         name: "tripNodeId",
//         //         allowNull: true
//         //     },
//         //     as: "systemTripNode"
//         // });
//         // TripNodeMapping.belongsTo(models.AgencyNode, {
//         //     foreignKey: {
//         //         name: "agencyNodeId",
//         //         allowNull: true
//         //     },
//         //     onDelete: "CASCADE",
//         //     as: "agencyTripNode",
//         // });
//     }
// }
//
// TripNodeMapping.init(
//     {
//         mappingId: {
//             type: DataTypes.INTEGER,
//             allowNull: false,
//             primaryKey: true,
//             autoIncrement: true
//         }
//     },
//     {
//         sequelize,
//         modelName: "TripNodeMapping",
//         tableName: "trip_node_mappings",
//         paranoid: false,
//         timestamps: false,
//         underscored: true
//     }
// );
//
// export default TripNodeMapping;
