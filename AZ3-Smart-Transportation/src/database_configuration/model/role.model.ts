import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class Role extends Model {
    static associate(_models: any) {
    }
}

Role.init(
    {
        roleId: {
            type: DataTypes.SMALLINT,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        roleType: {
            type: DataTypes.TEXT,
            allowNull: false
        },
    },
    {
        sequelize,
        modelName: "Role",
        tableName: "roles",
        paranoid: false,
        timestamps: false,
        underscored: true
    }
);

export default Role;
