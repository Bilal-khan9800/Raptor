import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class Trip extends Model {
    static associate(models: any) {
        Trip.belongsTo(models.Shape, {
            foreignKey: {
                name: "shapeId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "RESTRICT",
            as: "shape"
        });
        Trip.belongsTo(models.CalendarService, {
            foreignKey: {
                name: "serviceId",
                allowNull: false
            },
            onDelete: "RESTRICT",
            as: "calendarService"
        });
        Trip.belongsTo(models.Route, {
            foreignKey: {
                name: "routeId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "route"
        });
        // Trip.belongsTo(models.TripTemplate, {
        //     foreignKey: {
        //         name: "tripTemplateId",
        //         allowNull: true,
        //         defaultValue: null
        //     },
        //     onDelete: "RESTRICT",
        //     as: "tripTemplate"
        // });
        Trip.hasMany(models.TripNode, {
            foreignKey: {
                name: "tripId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "tripNodes"
        });
        Trip.belongsTo(models.AgencyNode, {
            foreignKey: {
                name: "originNodeId",
                allowNull: false,
            },
            onDelete: "RESTRICT",
            as: "originNode",
        });
        Trip.belongsTo(models.AgencyNode, {
            foreignKey: {
                name: "destinationNodeId",
                allowNull: false,
            },
            onDelete: "RESTRICT",
            as: "destinationNode",
        });
    }
}

Trip.init(
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true,
        },
        tripId: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        tripName: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null
        },
        departureTime: {
            type: DataTypes.TIME,
            allowNull: true,
            defaultValue: null
        },
        capacity: {
            type: DataTypes.SMALLINT,
            allowNull: true,
            defaultValue: null
        },
        maxWait: {
            type: DataTypes.SMALLINT,
            allowNull: true,
            defaultValue: null
        },
        status: {
            type: DataTypes.ENUM("NEW", "OPEN", "CLOSED", "UNDERWAY"),
            allowNull: false,
            defaultValue: "NEW"
        },
        fixedTrip: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true
        },
        departureFlexibility: {
            type: DataTypes.SMALLINT,
            allowNull: false,
            defaultValue: 0
        },
        headSign: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null
        },
        direction: {
            type: DataTypes.ENUM("NORTH", "SOUTH", "EAST", "WEST", "NORTHEAST", "NORTHWEST", "SOUTHEAST", "SOUTHWEST", "CLOCKWISE", "COUNTERCLOCKWISE", "INBOUND", "OUTBOUND", "LOOP", "A LOOP", "B LOOP"),
            allowNull: true,
            defaultValue: null
        }
    },
    {
        sequelize,
        modelName: "Trip",
        tableName: "trips",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["status"],
                name: 'idx_trips_status',
                using: "BTREE"
            },
            {
                fields: ["origin_node_id"],
                name: 'idx_trips_originNodeId',
                using: "BTREE"
            },
            {
                fields: ["destination_node_id"],
                name: 'idx_trips_destinationNodeId',
                using: "BTREE"
            },
            {
                unique: true,
                fields: ['trip_id', 'route_id'],
                name: 'unique_trips_routeId_tripId',
                using: "BTREE"
            },
            {
                fields: ['service_id', 'departure_time'],
                name: 'idx_trips_serviceId_departureTime',
                using: "BTREE"
            },
            {
                fields: ['route_id', 'status'],
                name: 'idx_trips_routeId_status',
                using: "BTREE"
            },
            {
                fields: ['origin_node_id', 'destination_node_id'],
                name: 'idx_trips_originDestination',
                using: "BTREE"
            }
        ]
    }
);


export default Trip;