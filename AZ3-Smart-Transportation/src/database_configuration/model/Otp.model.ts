import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class Otp extends Model {
    static associate(models: any) {
        Otp.belongsTo(models.User, {
            foreignKey: {
                name: "userId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "user"
        });
    }
}

Otp.init(
    {
        otpId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true,
            unique: true
        },
        otpType: {
            type: DataTypes.ENUM("MOBILE", "EMAIL"),
            allowNull: false,
            defaultValue: "MOBILE",
        },
        sentAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            get() {
                return this.getDataValue("sentAt") ? this.getDataValue("sentAt").toISOString() : null;
            }
        },
        userId: {
            type: DataTypes.INTEGER,
            allowNull: false,
        }
    },
    {
        sequelize,
        modelName: "Otp",
        tableName: "otps",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                fields: ['user_id'],
                name: 'unique_otp_userId',
                using: "BTREE"
            }
        ]
    }
);

export default Otp;
