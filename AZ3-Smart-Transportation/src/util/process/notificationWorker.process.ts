import dotenv from "dotenv";
import * as cron from 'node-cron';
import {DateTime} from 'luxon';
import {ApnsClient, Notification} from 'apns2';
import {Op} from 'sequelize';
import {Account, PatronAccount, sequelize, Session, User} from "../../database_configuration/pg.db";
import {RiderTripRepository} from "../../database_configuration/repository/riderTrip.repository";

dotenv.config({quiet: true});


// Configure APNs client
const client = new ApnsClient({
    team: process.env.APNS_TEAM ?? "",
    keyId: process.env.APNS_KEY_ID ?? "",
    signingKey: process.env.APNS_SIGNING_KEY ?? "",
    defaultTopic: process.env.APNS_DEFAULT_TOPIC ?? "",
    host: process.env.APNS_HOST ?? "",
});

// Function to send notifications
async function sendNotifications() {
    const now = DateTime.now().setZone("America/Los_Angeles");
    const targetTime = now.plus({minutes: 5});
    const targetMinuteStart = targetTime.startOf('minute');
    const targetMinuteEnd = targetTime.endOf('minute');

    const targetMinuteStartSQL = targetMinuteStart.toFormat('yyyy-MM-dd HH:mm:ss.SSS');
    const targetMinuteEndSQL = targetMinuteEnd.toFormat('yyyy-MM-dd HH:mm:ss.SSS');

    try {
        const scheduledRides = await new RiderTripRepository().findRiderTrips({
            where: sequelize.literal(
                `"RiderTrip"."departure_time" >= '${targetMinuteStartSQL}' AND "RiderTrip"."departure_time" < '${targetMinuteEndSQL}'`
            ),
            attributes: ["riderTripId", "departureTime"],
            include: [
                {
                    model: PatronAccount,
                    as: "patronAccount",
                    required: true,
                    attributes: ["patronAccountId"],
                    include: [
                        {
                            model: Account,
                            as: "account",
                            required: true,
                            attributes: ["accountId"],
                            include: [
                                {
                                    model: User,
                                    as: "users",
                                    required: true,
                                    attributes: ["userId"],
                                    include: [
                                        {
                                            model: Session,
                                            as: "sessions",
                                            required: true,
                                            attributes: ["apnToken"],
                                            where: {
                                                apnToken: {[Op.ne]: null},
                                            },
                                        },
                                    ],
                                },
                            ],
                        },
                    ],
                },
            ],
        });

        const notifications: Promise<any>[] = [];

        for (const ride of scheduledRides) {
            const patronAccount = ride.patronAccount;
            if (patronAccount?.account?.users) {
                for (const user of patronAccount.account.users) {
                    if (user.sessions) {
                        for (const session of user.sessions) {
                            if (session.apnToken) {
                                const notification = new Notification(session.apnToken, {
                                    alert: {title: "Ride Update", body: "Your ride is starting in 5 minutes"},
                                    topic: "switch.az3tech",
                                    sound: "default",
                                    badge: 1,
                                });
                                notifications.push(client.send(notification));
                            }
                        }
                    }
                }
            }
        }

        await Promise.all(notifications);

    } catch (error) {
        console.error("[Worker] Error sending notifications:", error);
        throw error; // allow worker to crash so main can restart
    }
}

// Schedule cron job: every 1 minute
cron.schedule('* * * * *', () => {
    sendNotifications().catch(err => {
        console.error("[Worker] Cron job failed:", err);
    });
}, {
    timezone: 'America/Los_Angeles'
});