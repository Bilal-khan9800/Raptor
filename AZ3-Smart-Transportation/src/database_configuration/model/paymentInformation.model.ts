import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class PaymentInformation extends Model {
    static associate(models: any) {
        PaymentInformation.belongsTo(models.PatronAccount, {
            foreignKey: {
                name: "patronAccountId",
                allowNull: false,
            },
            onDelete: "CASCADE",
            as: "patronAccount",
        });
    }
}

PaymentInformation.init(
    {
        paymentInformationId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true,
        },
        patronAccountId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            unique: true,
        },
        creditCardNumber: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        expiryDate: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        cvv: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        nameOnCard: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        billingAddress: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        createdAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
        },
        updatedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
        },
    },
    {
        sequelize,
        modelName: "PaymentInformation",
        tableName: "payment_information",
        timestamps: true,
        underscored: true,
    }
);

export default PaymentInformation;
