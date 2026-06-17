import {DataTypes, Model} from "sequelize";
import {sequelize} from "../pg.db";

class CalendarServiceDate extends Model {
    static associate(models: any) {
        CalendarServiceDate.belongsTo(models.CalendarService, {
            foreignKey: {
                name: "serviceId",
                allowNull: false
            },
            onDelete: "CASCADE",
            as: "parentCalendarService"
        });
    }
}

CalendarServiceDate.init(
    {
        calendarServiceDateId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true
        },
        serviceDate: {
            type: DataTypes.DATEONLY,
            allowNull: false
        }
    },
    {
        sequelize,
        modelName: "CalendarServiceDate",
        tableName: "calendar_service_dates",
        paranoid: false,
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                fields: ['service_id', 'service_date'],
                name: 'unique_calendarServiceDates_serviceId_serviceDate',
                using: "BTREE"
            },
            {
                fields: ["service_date"],
                name: 'idx_calendarServiceDates_serviceDate',
                using: "BTREE"
            }
        ]
    }
);

export default CalendarServiceDate;
