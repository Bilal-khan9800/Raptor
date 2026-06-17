import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";
import {v7} from "uuid";

class UserInvitation extends Model {
    static associate(models: any) {
        UserInvitation.belongsTo(models.Account, {
            foreignKey: {
                name: "accountId",
                allowNull: true,
                defaultValue: null
            },
            onDelete: "SET NULL",
            as: "createdAccount"
        });
    }
}

UserInvitation.init(
    {
        invitationId: {
            type: DataTypes.UUID,
            primaryKey: true,
            defaultValue: () => v7()
        },
        inviteePhone: {
            type: DataTypes.TEXT,
            allowNull: false,
            unique: true
        },
        inviteeEmail: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null,
            unique: true
        },
        // token: {
        //     type: DataTypes.TEXT,
        //     allowNull: false,
        //     unique: true
        // },
        status: {
            type: DataTypes.ENUM("PENDING", "SENT", "SENT_FAILED", "SENT_DELIVERED", "ACCEPTED"),
            allowNull: false,
            defaultValue: "PENDING"
        },
        smsSid: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null,
            unique: true
        }
        // expiresAt: {
        //     type: DataTypes.DATE,
        //     allowNull: false
        // }
    },
    {
        sequelize,
        modelName: "UserInvitation",
        tableName: "user_invitations",
        timestamps: false,
        underscored: true
        // indexes: [
        //     {
        //         unique: true,
        //         fields: ["invitee_email", "invitee_phone"],
        //         name: "unique_trips_routeId_tripId",
        //         using: "BTREE"
        //     }
        // ]
    }
);

export default UserInvitation;
