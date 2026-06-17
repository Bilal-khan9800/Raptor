// import {DataTypes, Model} from "sequelize";
// import {sequelize} from "../db.config";
//
// class RatePlan extends Model {
//     static associate(_models: any) {
//     }
// }
//
// RatePlan.init(
//     {
//         ratePlanId: {
//             type: DataTypes.SMALLINT,
//             allowNull: false,
//             primaryKey: true,
//             autoIncrement: true
//         },
//         ratePlanName: {
//             type: DataTypes.TEXT,
//             allowNull: false
//         },
//         rideCostPerMile: {
//             type: DataTypes.DECIMAL(2, 2),
//             allowNull: false,
//             get() {
//                 return parseFloat(this.getDataValue('rideCostPerMile') as string) as number;
//             }
//         },
//         rideCostPerMinute: {
//             type: DataTypes.DECIMAL(2, 2),
//             allowNull: false,
//             get() {
//                 return parseFloat(this.getDataValue('rideCostPerMinute') as string) as number;
//             }
//         },
//         driveCostPerMile: {
//             type: DataTypes.DECIMAL(2, 2),
//             allowNull: false,
//             get() {
//                 return parseFloat(this.getDataValue('driveCostPerMile') as string) as number;
//             }
//         },
//         driveCostPerMinute: {
//             type: DataTypes.DECIMAL(2, 2),
//             allowNull: false,
//             get() {
//                 return parseFloat(this.getDataValue('driveCostPerMinute') as string) as number;
//             }
//         }
//     },
//     {
//         sequelize,
//         modelName: "RatePlan",
//         tableName: "rate_plans",
//         paranoid: false,
//         timestamps: false,
//         underscored: true,
//     }
// );
//
//
// export default RatePlan;
