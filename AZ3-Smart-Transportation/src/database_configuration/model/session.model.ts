import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class Session extends Model {
    static associate(models: any) {
        Session.belongsTo(models.User, {
            targetKey: "userId",
            foreignKey: {
                name: "userId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "user"
        });
    }
}

Session.init(
    {
        sessionId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        sessionToken: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        sessionExpireTimestamp: {
            type: DataTypes.DATE,
            allowNull: false,
        },
        apnToken: {
            type: DataTypes.STRING,
            allowNull: true,
        }
    },
    {
        sequelize,
        modelName: "Session",
        tableName: "sessions",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["session_token"],
                name: 'idx_sessions_sessionToken',
                using: "BTREE"
            },
            {
                fields: ["user_id"],
                name: 'idx_sessions_userId',
                using: "BTREE"
            },
            {
                fields: ["session_expire_timestamp"],
                name: 'idx_sessions_expireTimestamp',
                using: "BTREE"
            }
        ]
    }
);

export default Session;
