import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class User extends Model {
    static associate(models: any) {
        User.belongsTo(models.Role, {
            foreignKey: {
                name: "roleId",
                allowNull: false
            },
            onDelete: "RESTRICT",
            as: "role"
        });
        User.hasMany(models.Session, {
            sourceKey: "userId",
            foreignKey: {
                name: "userId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "sessions"
        });
        User.hasOne(models.Otp, {
            sourceKey: "userId",
            foreignKey: {
                name: "userId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "userOtp"
        });
        User.belongsTo(models.Account, {
            foreignKey: {
                name: "accountId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "CASCADE",
            as: "account"
        });
    }
}

User.init(
    {
        // email: {
        //     type: DataTypes.TEXT,
        //     allowNull: false,
        //     primaryKey: true
        // },
        // phoneNumber: {
        //     type: DataTypes.TEXT,
        //     allowNull: false,
        //     defaultValue: null
        //     // unique: true
        // },
        email: {
            type: DataTypes.TEXT,
            allowNull: false,
            unique: true
        },
        password: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        userId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            autoIncrement: true,
            primaryKey: true
            // unique: true
        },
        // profilePicture: {
        //     type: DataTypes.TEXT,
        //     allowNull: true,
        //     defaultValue: null
        // },
        emailVerified: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        phoneNumberVerified: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        isLockedBySystem: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        }
    },
    {
        sequelize,
        modelName: "User",
        tableName: "users",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                fields: ["email"],
                name: 'idx_users_email',
                using: "BTREE"
            }
            // Note: phone_number column does not exist in users table
        ]
    }
);

export default User;
