import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class AgencyNode extends Model {
    static associate(models: any) {
        // AgencyNode.belongsTo(models.NodeType, {
        //     foreignKey: {
        //         name: "nodeTypeId",
        //         allowNull: false
        //     },
        //     onDelete: "RESTRICT",
        //     as: "nodeType"
        // });
        // AgencyNode.belongsToMany(models.NodeService, {
        //     through: "agencyNodes_nodeServices",
        //     foreignKey: "agencyNodeAgencyNodeId",
        //     otherKey: "nodeServiceNodeServiceId",
        //     sourceKey: "id",
        //     targetKey: "nodeServiceId",
        //     timestamps: false,
        //     onDelete: "CASCADE",
        //     as: "nodeServices"
        // });
        AgencyNode.hasMany(models.TripNode, {
            sourceKey: "id",
            foreignKey: {
                name: "agencyNodeId",
                allowNull: false
            },
            onDelete: "RESTRICT",
            as: "agencyNodeTripNodes"
        });
        AgencyNode.belongsTo(models.AgencyAccount, {
            foreignKey: {
                name: "agencyAccountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "agencyAccount"
        });
        AgencyNode.belongsTo(models.NodeTemplate, {
            foreignKey: {
                name: "nodeTemplateId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "SET NULL",
            onUpdate: "CASCADE",
            as: "nodeTemplate"
        });
        AgencyNode.belongsTo(models.AgencyNode, {
            foreignKey: {
                name: "agencyParentNodeId",
                allowNull: true,
                defaultValue: null
            },
            as: "parentAgencyNode",
            onDelete: "CASCADE",
        });
        AgencyNode.hasMany(models.AgencyNode, {
            foreignKey: {
                name: "agencyParentNodeId",
                allowNull: true,
                defaultValue: null
            },
            as: "childAgencyNodes",
            onDelete: "CASCADE",
        });
        AgencyNode.belongsTo(models.SystemNode, {
            foreignKey: {
                name: "systemParentNodeId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "SET NULL",
            as: "parentSystemNode"
        });
        AgencyNode.belongsTo(models.Zone, {
            foreignKey: {
                name: "zoneId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "RESTRICT",
            as: "zone"
        });
    }
}

AgencyNode.init(
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        agencyNodeId: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        agencyNodeName: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        description: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        latitude: {
            type: DataTypes.FLOAT,
            allowNull: true,
            validate: {
                min: -90,
                max: 90
            }
        },
        longitude: {
            type: DataTypes.FLOAT,
            allowNull: true,
            validate: {
                min: -180,
                max: 180
            }
        },
        geom: {
            type: DataTypes.GEOMETRY('POINT', 4326),
            allowNull: true,
        },
        // agencyNodeLevel: {
        //     type: DataTypes.ENUM("L-0", "L-1", "L-2/STOP", "L-2/PLATFORM", "L-3/GENERIC", "L-3/BOARDING_AREA"),
        //     allowNull: false
        // },
        agencyNodeType: {
            type: DataTypes.ENUM("STOP(AZ3)", "STOP(AGENCY)", "PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC", "BOARDING_AREA"),
            allowNull: false
        },
        isOutOfService: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
            allowNull: false
        }
    },
    {
        sequelize,
        modelName: "AgencyNode",
        tableName: "agency_nodes",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["latitude"],
                name: 'idx_agencyNodes_latitude',
                using: "BTREE"
            },
            {
                fields: ["node_template_id"],
                name: 'idx_agencyNodes_nodeTemplateId',
                using: "BTREE"
            },
            {
                fields: ["longitude"],
                name: 'idx_agencyNodes_longitude',
                using: "BTREE"
            },
            {
                unique: true,
                fields: ['agency_node_id', 'agency_account_id'],
                name: 'unique_agencyNodes_agencyNodeId_agencyAccountId',
                using: "BTREE"
            },
            {
                fields: ['geom'],
                name: 'idx_agencyNodes_geom',
                using: 'GIST',
            },
            {
                fields: ["is_out_of_service"],
                name: 'idx_agencyNodes_isOutOfService',
                using: "BTREE"
            },
            {
                fields: ['agency_account_id', 'is_out_of_service'],
                name: 'idx_agencyNodes_agencyAccountId_isOutOfService',
                using: "BTREE"
            },
            {
                fields: ["agency_node_type"],
                name: 'idx_agencyNodes_agencyNodeType',
                using: "BTREE"
            },
            {
                fields: ['latitude', 'longitude', 'is_out_of_service'],
                name: 'idx_agencyNodes_lat_lng_service',
                using: "BTREE"
            },
            {
                fields: ["system_parent_node_id"],
                name: 'idx_agencyNodes_systemParentNodeId',
                using: "BTREE"
            }
        ]
    }
);
export default AgencyNode;