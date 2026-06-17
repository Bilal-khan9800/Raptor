import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class TripNode extends Model {
    static associate(models: any) {
        TripNode.belongsTo(models.AgencyNode, {
            foreignKey: {
                name: "agencyNodeId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "RESTRICT",
            as: "agencyNode",
        });
        TripNode.belongsTo(models.Trip, {
            foreignKey: {
                name: "tripId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "trip"
        });
        // TripNode.belongsTo(models.TripResource, {
        //     foreignKey: {
        //         name: "outbResourceId",
        //         allowNull: true,
        //         defaultValue: null
        //     },
        //     onDelete: "RESTRICT",
        //     as: "tripResource"
        // });
        TripNode.hasMany(models.TripPassenger, {
            sourceKey: "tripNodeId",
            foreignKey: {
                name: "tripNodeId",
                allowNull: false
            },
            onDelete: "RESTRICT",
            as: "tripNodePassengers"
        });
    }
}

TripNode.init(
    {
        tripNodeId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        permutationId: {
            type: DataTypes.SMALLINT,
            allowNull: true,
            defaultValue: null
        },
        arrivalTime: {
            type: DataTypes.TIME,
            allowNull: true,
            defaultValue: null
        },
        departureTime: {
            type: DataTypes.TIME,
            allowNull: true,
            defaultValue: null
        },
        maxWait: {
            type: DataTypes.SMALLINT,
            allowNull: true,
            defaultValue: null
        },
        rank: {
            type: DataTypes.SMALLINT,
            allowNull: false,
        },
        capacity: {
            type: DataTypes.SMALLINT,
            allowNull: true,
            defaultValue: null
        },
        capacityUsed: {
            type: DataTypes.SMALLINT,
            allowNull: true,
            defaultValue: null
        },
        cumDistance: {
            type: DataTypes.DOUBLE,
            allowNull: true,
            defaultValue: null
        },
        cumTime: {
            type: DataTypes.DOUBLE,
            allowNull: true,
            defaultValue: null
        },
        timeToDestination: {
            type: DataTypes.DOUBLE,
            allowNull: true,
            defaultValue: null
        },
        stopPenalty: {
            type: DataTypes.DOUBLE,
            allowNull: true,
            defaultValue: null
        },
        status: {
            type: DataTypes.ENUM("ORIGIN", "DESTINATION", "POTENTIAL", "SCHEDULED", "LOCKED"),
            allowNull: false,
        },
        arrivalDay: {
            type: DataTypes.SMALLINT,
            allowNull: true,
            defaultValue: null
        },
        departureDay: {
            type: DataTypes.SMALLINT,
            allowNull: true,
            defaultValue: null
        }
    },
    {
        sequelize,
        modelName: "TripNode",
        tableName: "trip_nodes",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["status"],
                name: 'idx_tripNodes_status',
                using: "BTREE"
            },
            {
                fields: ["agency_node_id"],
                name: 'idx_tripNodes_agencyNodeId',
                using: "BTREE"
            },
            {
                fields: ["departure_time"],
                name: 'idx_tripNodes_departureTime',
                using: "BTREE"
            },
            {
                fields: ["arrival_time"],
                name: 'idx_tripNodes_arrivalTime',
                using: "BTREE"
            },
            {
                unique: true,
                fields: ['trip_id', 'rank'],
                name: "unique_tripNodes_tripId_rank",
                using: "BTREE"
            },
            {
                fields: ['trip_id', 'departure_time'],
                name: 'idx_tripNodes_tripId_departureTime',
                using: "BTREE"
            },
            {
                fields: ['trip_id', 'arrival_time'],
                name: 'idx_tripNodes_tripId_arrivalTime',
                using: "BTREE"
            },
            {
                fields: ['agency_node_id', 'status'],
                name: 'idx_tripNodes_agencyNodeId_status',
                using: "BTREE"
            }
        ]
    }
);

export default TripNode;
