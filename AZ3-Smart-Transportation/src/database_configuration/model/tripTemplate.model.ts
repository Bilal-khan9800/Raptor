// import {DataTypes, Model} from "sequelize";
// import {sequelize} from "../db.config";
//
// class TripTemplate extends Model {
//     static associate(_models: any) {
//     }
// }
//
// TripTemplate.init(
//     {
//         tripTemplateId: {
//             type: DataTypes.INTEGER,
//             allowNull: false,
//             primaryKey: true,
//             autoIncrement: true
//         },
//         description: {
//             type: DataTypes.TEXT,
//             allowNull: true,
//         },
//         fixedTrip: {
//             type: DataTypes.BOOLEAN,
//             allowNull: true,
//         },
//         defCapacity: {
//             type: DataTypes.SMALLINT,
//             allowNull: true,
//         },
//         defMaxWait: {
//             type: DataTypes.SMALLINT,
//             allowNull: true,
//         },
//         gisRenderUsingRoad: {
//             type: DataTypes.BOOLEAN,
//             defaultValue: true
//         },
//         logo: {
//             type: DataTypes.TEXT,
//             allowNull: true
//         }
//     },
//     {
//         sequelize,
//         modelName: "TripTemplate",
//         tableName: "trip_templates",
//         paranoid: false,
//         timestamps: false,
//         underscored: true,
//     }
// );
//
//
// export default TripTemplate;
