// import {DataTypes, Model} from "sequelize";
// import {sequelize} from "../db.config";
//
//
// class GTFSFileLastUpdate extends Model {
//     static associate(_models: any) {
//         // GTFSFileLastUpdate.belongsTo(models.AgencyAccount, {
//         //     foreignKey: {
//         //         name: "agencyAccountId",
//         //         allowNull: true,
//         //         defaultValue: null
//         //     },
//         //     onDelete: "RESTRICT",
//         //     as: "agencyAccount"
//         // });
//     }
// }
//
// GTFSFileLastUpdate.init(
//     {
//         id: {
//             type: DataTypes.INTEGER,
//             allowNull: false,
//             primaryKey: true,
//             autoIncrement: true
//         },
//         // agencyId: {
//         //     type: DataTypes.TEXT,
//         //     allowNull: false
//         // },
//         lastUpdatedDate: {
//             type: DataTypes.DATE,
//             allowNull: false,
//         },
//         fileName: {
//             type: DataTypes.TEXT,
//             allowNull: false
//         }
//     },
//     {
//         sequelize,
//         modelName: "GTFSFileLastUpdate",
//         tableName: "last_updated_date_gtfs_files",
//         paranoid: false,
//         timestamps: false,
//         underscored: true,
//     }
// );
// export default GTFSFileLastUpdate;
