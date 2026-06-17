import dotenv from "dotenv";
import {Sequelize} from "sequelize";
// import KeyDB from './keyDB.config'
// import {gtfsToDbSync} from "../util/GTFS/dbGtfsSync.utility";
// import {generatePasswordHash} from "../util/helper.utility";
// import {fetchGTFSData} from "../util/Realtime/GTFSRealtime.utility"

dotenv.config({quiet: true});

class DatabaseConnection {
    private static instance: DatabaseConnection;
    public sequelize: Sequelize;

    private constructor() {
        this.sequelize = new Sequelize(
            process.env.PG_DATABASE!,
            process.env.PG_USER!,
            process.env.PG_PASSWORD,
            {
                host: process.env.PG_HOST,
                port: parseInt(process.env.PG_PORT!),
                dialect: "postgres",
                // timezone: 'UTC',
                pool: {
                    max: 47,
                    min: 0,
                    acquire: 30000,
                    idle: 10000,
                },
                dialectOptions: process.env.IS_PROD === "true" ? {
                    ssl: {
                        required: true,
                        rejectUnauthorized: false,
                    }
                } : {},
                logging: process.env.IS_PROD === "true" ? false : (message: string) => {
                    console.log(message + '\n');
                }
            }
        );
    }

    public static getInstance(): DatabaseConnection {
        if (!DatabaseConnection.instance) {
            DatabaseConnection.instance = new DatabaseConnection();
        }
        return DatabaseConnection.instance;
    }
}

export const sequelize = DatabaseConnection.getInstance().sequelize;

import Role from "./model/role.model";
import User from "./model/user.model";
import RiderTrip from "./model/riderTrip.model";
import Session from "./model/session.model";
import Route from "./model/route.model";
import TripNode from "./model/tripNode.model";
import SystemNode from "./model/systemNode.model";
import AgencyNode from "./model/agencyNode.model";
// import NodeToNode from "./model/n2n.model";
// import NodeService from "./model/nodeService.model";
// import NodeType from "./model/nodeType.model";
import TripPassenger from "./model/tripPassenger.model";
import PatronAccount from "./model/patronAccount.model";
import AgencyAccount from "./model/agencyAccount.model";
// import TripResource from "./model/tripResource.model";
// import TripTemplate from "./model/tripTemplate.model";
// import RatePlan from "./model/ratePlan.model";
import Account from "./model/account.model";
import CalendarService from "./model/calendarService.model";
import Trip from "./model/trip.model";
import Shape from "./model/shape.model";
import ShapePoint from "./model/shapePoint.model";
// import TripNodeMapping from "./model/tripNodeMapping.model";
import Zone from "./model/zone.model"
import FareRiderCategory from "./model/fareRiderCategory.model";
import FareRule from "./model/fareRule.model";
import FareAttribute from "./model/fareAttribute.model";
import CalendarServiceDate from "./model/calendarServiceDate.model";
import NodeTemplate from "./model/nodeTemplate.model";
import PatronMappingAgencyRiderCategory from "./model/patronMappingAgencyRiderCategory.model";
import UserInvitation from "./model/userInvitation.model";
import Otp from "./model/Otp.model";
import PatronVehicle from "./model/patronVehicle.model";
import SavedAddress from "./model/savedAddress.model";
import PaymentInformation from "./model/paymentInformation.model";
import RideMetadata from "./model/rideMetadata.model";

AgencyAccount.associate({
    // RatePlan,
    Account, AgencyNode, FareAttribute, NodeTemplate
    // , GTFSFileLastUpdate
});
PatronAccount.associate({
    // RatePlan,
    RiderTrip, Account, SavedAddress, PaymentInformation
});

PatronVehicle.associate({Account});

Account.associate({
    PatronAccount, AgencyAccount, User,
    // TripResource,
    Route, CalendarService, Zone, PatronVehicle
});

User.associate({Role, Session, Account, Otp});
Role.associate({User});

Session.associate({User});

// RatePlan.associate({PatronAccount});


// NodeType.associate({});
SystemNode.associate({
    AgencyNode
    // , NodeService
});
AgencyNode.associate({
    SystemNode, AgencyNode, AgencyAccount, Zone, TripNode, NodeTemplate
    // , NodeService
});

NodeTemplate.associate({
    AgencyAccount, AgencyNode
});

PatronMappingAgencyRiderCategory.associate({
    AgencyAccount
});
// NodeService.associate({AgencyNode})
// NodeToNode.associate({
//     // SystemNode,
//     AgencyNode
// });

// TripResource.associate({Account});

Shape.associate({
    Trip, ShapePoint,
    // AgencyAccount
    Account
});
ShapePoint.associate({Shape})
CalendarService.associate({Trip, CalendarServiceDate, Account});
CalendarServiceDate.associate({CalendarService})
Trip.associate({
    AgencyNode, SystemNode, CalendarService, Route, Shape,
    // TripTemplate,
    TripNode
});

// TripTemplate.associate({});
Route.associate({Account, Trip, FareRule});
TripNode.associate({
    AgencyNode, SystemNode,
    // TripResource,
    Trip, TripPassenger
    // , TripNodeMapping
});
// TripNodeMapping.associate({TripNode, AgencyNode});

RiderTrip.associate({SystemNode, PatronAccount, TripPassenger, AgencyNode, RideMetadata});
TripPassenger.associate({RiderTrip, TripNode});
Zone.associate({FareRule, AgencyNode, Account});
FareRule.associate({FareAttribute, Route, Zone});
FareRiderCategory.associate({FareAttribute});
FareAttribute.associate({AgencyAccount, FareRule, FareRiderCategory});

UserInvitation.associate({Account});
Otp.associate({User});
SavedAddress.associate({PatronAccount});
PaymentInformation.associate({PatronAccount});

// (async () => {
//     try {
//         await sequelize.sync({force: true});
//         //
//         // // Create roles
//         // await Role.create({roleType: "Admin"});
//         // await Role.create({roleType: "PatronAdmin"});
//         // await Role.create({roleType: "AgencyAdmin"});
//         // await Role.create({roleType: "Patron"});
//         // await Role.create({roleType: "Agency"});
//         //
//         // // Create admin user
//         // await User.create(
//         //     {
//         //         email: "admin@az3tech.com",
//         //         password: "$2b$10$BxE0MQNNsT8Lh2OT/fuJh.ed80N2c/4aDI.GoFZ1kT7j7Lh0gWnyW",
//         //         roleId: 1
//         //     },
//         //     {
//         //         fields: ["email", "password", "roleId"]
//         //     }
//         // );
//         //
//         // // Create an agency account with nested users
//         // await AgencyAccount.create(
//         //     {
//         //         agencyAccountId: "AZ",
//         //         agencyName: "AZ3 Smart Transportation",
//         //         timeZone: "America/Los_Angeles",
//         //         lastUpdatedDate: new Date(),
//         //         account: {
//         //             users: [
//         //                 {
//         //                     email: "az3@az3tech.com",
//         //                     password: await generatePasswordHash("AZ3@Demo"),
//         //                     roleId: 3,
//         //                 }
//         //             ]
//         //         }
//         //     },
//         //     {
//         //         include: [
//         //             {
//         //                 association: "account",
//         //                 include: [
//         //                     {
//         //                         association: "users",
//         //                     }
//         //                 ]
//         //             }
//         //         ]
//         //     }
//         // );
//
//     } catch (error: any) {
//         console.log(error);
//     }
// })();

export {
    Account,
    // TripResource,
    // TripTemplate,
    // RatePlan,
    User,
    Role,
    Session,
    SystemNode,
    AgencyNode,
    // NodeService,
    RiderTrip,
    Route,
    TripNode,
    // NodeToNode,
    // NodeType,
    TripPassenger,
    AgencyAccount,
    PatronAccount,
    Trip,
    // TripNodeMapping,
    CalendarService,
    Shape,
    ShapePoint,
    Zone,
    FareRule,
    FareAttribute,
    CalendarServiceDate,
    FareRiderCategory,
    // GTFSFileLastUpdate
    NodeTemplate,
    PatronMappingAgencyRiderCategory,
    UserInvitation,
    Otp,
    PatronVehicle,
    SavedAddress,
    PaymentInformation,
    RideMetadata
};
