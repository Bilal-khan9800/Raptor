import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class SavedAddress extends Model {
    static associate(models: any) {
        SavedAddress.belongsTo(models.PatronAccount, {
            foreignKey: {
                name: "patronId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "patronAccount"
        });
    }
}

SavedAddress.init(
    {
        addressId: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },
        patronId: {
            type: DataTypes.INTEGER,
            allowNull: false,
        },
        originAddress: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        destinationAddress: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        createdAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        },
        updatedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }
    },
    {
        sequelize,
        modelName: "SavedAddress",
        tableName: "saved_addresses",
        timestamps: true,
        underscored: true,
    }
);

export default SavedAddress;
