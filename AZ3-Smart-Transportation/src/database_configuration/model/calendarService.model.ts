import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class CalendarService extends Model {
    static associate(models: any) {
        CalendarService.hasMany(models.CalendarServiceDate, {
            foreignKey: {
                name: "serviceId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "calendarServiceDates"
        });
        CalendarService.belongsTo(models.Account, {
            foreignKey: {
                name: "accountId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "calendarServiceAccount"
        });
    }
}

CalendarService.init(
    {
        serviceId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        calendarServiceId: {
            type: DataTypes.STRING,
            allowNull: false,
        },
        serviceDescription: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: null
        }
    },
    {
        sequelize,
        modelName: "CalendarService",
        tableName: "calendar_services",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                fields: ['calendar_service_id', 'account_id'],
                name: 'unique_calendarServices_calendarServiceId_accountId',
                using: "BTREE"
            }
        ]
    }
);

export default CalendarService;
