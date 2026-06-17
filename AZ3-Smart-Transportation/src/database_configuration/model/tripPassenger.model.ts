import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class TripPassenger extends Model {
    static associate(models: any) {
        TripPassenger.belongsTo(models.RiderTrip, {
            foreignKey: {
                name: "riderTripId",
                allowNull: false
            },
            onDelete: "RESTRICT",
            as: "passengerTrip"
        });
        TripPassenger.belongsTo(models.TripNode, {
            foreignKey: {
                name: "tripNodeId",
                allowNull: false
            },
            onDelete: "RESTRICT",
            as: "passengerNode"
        });
    }
}

TripPassenger.init(
    {
        tripPassengerId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        tripRank: {
            type: DataTypes.SMALLINT,
            allowNull: false,
        }
    },
    {
        sequelize,
        modelName: "TripPassenger",
        tableName: "trip_passengers",
        paranoid: false,
        timestamps: false,
        underscored: true,
        // indexes: [
        //     {
        //         unique: true,
        //         fields: ["riderTripId", "tripNodeId", "tripRank"],
        //         name: "riderTripId_tripNodeId_tripRank",
        //     },
        // ]
    }
);

export default TripPassenger;
