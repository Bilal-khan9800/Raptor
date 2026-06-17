import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";
import {v7} from 'uuid';

class SystemNode extends Model {
    static associate(models: any) {
        SystemNode.hasMany(models.AgencyNode, {
            foreignKey: {
                name: "systemParentNodeId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "SET NULL",
            as: "childAgencyNodes"
        });
        // SystemNode.belongsToMany(models.NodeService, {
        //     through: "systemNodes_nodeServices",
        //     foreignKey: "systemNodeSystemNodeId",
        //     otherKey: "nodeServiceNodeServiceId",
        //     sourceKey: "systemNodeId",
        //     targetKey: "nodeServiceId",
        //     timestamps: false,
        //     onDelete: "CASCADE",
        //     as: "nodeServices"
        // });
    }
}

SystemNode.init(
    {
        systemNodeId: {
            type: DataTypes.UUID,
            allowNull: false,
            defaultValue: () => v7(),
            primaryKey: true,
            unique: true
        },
        // location: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        // description: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        // address: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        // city: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        // stateProvince: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        // zipPostalCode: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        latitude: {
            type: DataTypes.FLOAT,
            allowNull: true,
            validate: {
                min: -90,
                max: 90
            },
            defaultValue: null
        },
        longitude: {
            type: DataTypes.FLOAT,
            allowNull: true,
            validate: {
                min: -180,
                max: 180
            },
            defaultValue: null
        },
        // riderTransitTime: {
        //     type: DataTypes.SMALLINT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        // driverTransitTime: {
        //     type: DataTypes.SMALLINT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        serviceCutOffStart: {
            type: DataTypes.DATEONLY,
            allowNull: true,
            defaultValue: null
        },
        serviceCutOffEnd: {
            type: DataTypes.DATEONLY,
            allowNull: true,
            defaultValue: null
        },
        n2nCalculated: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        geom: {
            type: DataTypes.GEOMETRY('POINT', 4326),
            allowNull: true,
        },
    },
    {
        sequelize,
        modelName: "SystemNode",
        tableName: "system_nodes",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["system_node_id"],
                name: 'idx_systemNodes_systemNodeId',
                using: "BTREE"
            },
            {
                fields: ["latitude"],
                name: 'idx_systemNodes_latitude',
                using: "BTREE"
            },
            {
                fields: ["longitude"],
                name: 'idx_systemNodes_longitude',
                using: "BTREE"
            }, {
                fields: ['geom'],
                name: 'idx_systemNodes_geom',
                using: 'GIST',
            },
            {
                fields: ["service_cut_off_start"],
                name: 'idx_systemNodes_serviceCutOffStart',
                using: "BTREE"
            },
            {
                fields: ["service_cut_off_end"],
                name: 'idx_systemNodes_serviceCutOffEnd',
                using: "BTREE"
            },
            {
                fields: ['service_cut_off_start', 'service_cut_off_end'],
                name: 'idx_systemNodes_serviceCutOffRange',
                using: "BTREE"
            }
        ]
    }
);
export default SystemNode;
