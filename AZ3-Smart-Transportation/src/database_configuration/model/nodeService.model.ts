import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class NodeService extends Model {
    static associate(_models: any) {
        // NodeService.belongsToMany(models.AgencyNode, {
        //     through: "agencyNodes_nodeServices",
        //     foreignKey: "nodeServiceNodeServiceId",
        //     otherKey: "agencyNodeAgencyNodeId",
        //     sourceKey: "nodeServiceId",
        //     targetKey: "id",
        //     timestamps: false,
        //     onDelete: "CASCADE",
        //     as: "agencyNodes"
        // });
    }
}

NodeService.init(
    {
        nodeServiceId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        nodeServiceName: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        logo: {
            type: DataTypes.TEXT,
            allowNull: false
        },
    },
    {
        sequelize,
        modelName: "NodeService",
        tableName: "node_services",
        paranoid: false,
        timestamps: false,
        underscored: true
    }
);


export default NodeService;
