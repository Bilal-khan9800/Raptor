import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";
import {v7} from "uuid";

class NodeTemplate extends Model {
    static associate(models: any) {
        // NodeTemplate.belongsTo(models.AgencyAccount, {
        //     foreignKey: {
        //         name: "agencyAccountId",
        //         allowNull: false
        //     },
        //     onDelete: "CASCADE",
        //     as: "agencyAccount"
        // });
        NodeTemplate.hasMany(models.AgencyNode, {
            sourceKey: "nodeTemplateId",
            foreignKey: {
                name: "nodeTemplateId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "SET NULL",
            onUpdate: "CASCADE",
            as: "agencyNodes"
        });
    }
}

NodeTemplate.init(
    {
        // nodeTemplateId: {
        //     type: DataTypes.INTEGER,
        //     allowNull: false,
        //     primaryKey: true,
        //     autoIncrement: true
        // },
        nodeTemplateId: {
            type: DataTypes.UUID,
            allowNull: false,
            defaultValue: () => v7(),
            primaryKey: true,
        },
        // agencyNodeType: {
        //     type: DataTypes.ENUM("STOP(AZ3)", "STOP(AGENCY)", "PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC", "BOARDING_AREA"),
        //     allowNull: false
        // },
        description: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null
        },
        riderTransitTime: {
            type: DataTypes.SMALLINT,
            allowNull: true,
        },
        driverTransitTime: {
            type: DataTypes.SMALLINT,
            allowNull: true,
        },
        priority: {
            type: DataTypes.SMALLINT,
            allowNull: true,
        }
    },
    {
        sequelize,
        modelName: "NodeTemplate",
        tableName: "node_templates",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["priority"],
                name: 'idx_nodeTemplates_priority',
                using: "BTREE"
            }
        ]
    }
);


export default NodeTemplate;
