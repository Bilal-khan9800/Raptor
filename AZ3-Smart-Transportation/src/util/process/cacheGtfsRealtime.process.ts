import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import KeyDB from "../../database_configuration/redis.db";
import dotenv from "dotenv";
import {getAgencyMeta} from "../helper.utility";

dotenv.config({quiet: true});

export const fetchGTFSData = async (retryCount = 0): Promise<number> => {
    try {
        const response = await fetch(
            `https://api.511.org/transit/tripupdates?api_key=${process.env.GTFS_511_API_KEY}&agency=RG`
        );

        if (response.status === 429) {
            const waitTime = Math.min(5000 * Math.pow(2, retryCount), 60000);
            await new Promise(resolve => setTimeout(resolve, waitTime));
            return fetchGTFSData(retryCount + 1);
        }

        if (!response.ok) {
            throw new Error("Network response was not ok");
        }

        const buffer = await response.arrayBuffer();
        const gtfsRealTimeFeed =
            GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(
                new Uint8Array(buffer)
            );

        // Create a Set for fast agency lookup (filtering out "AZ")
        const agencySet = new Set(
            (await getAgencyMeta()).filter((id: string) => id !== "AZ")
        );

        const agencyRealTimeData: Record<
            string,
            Record<string, Record<string, Record<string, any>>>
        > = {};

        for (const entity of gtfsRealTimeFeed.entity) {
            const tripUpdate = entity.tripUpdate;
            if (!tripUpdate) continue;

            const {trip, stopTimeUpdate} = tripUpdate;
            if (!trip || !trip.tripId || !trip.routeId) continue;

            // Split routeId and tripId only once
            const routeParts = trip.routeId.split(":");
            if (routeParts.length < 2) continue;
            const agency = routeParts[0];
            const routeId = routeParts[1];

            // Check agency quickly with the Set
            if (!agencySet.has(agency)) continue;

            const tripParts = trip.tripId.split(":");
            if (tripParts.length < 2) continue;
            const tripId = tripParts[1];

            // Initialize nested structure if needed
            agencyRealTimeData[agency] ??= {};
            agencyRealTimeData[agency][routeId] ??= {};
            agencyRealTimeData[agency][routeId][tripId] ??= {};

            if (stopTimeUpdate) {
                for (const stop of stopTimeUpdate) {
                    if (!stop.stopSequence && !stop.stopId) continue;

                    const departureTime = stop.departure?.time || null;
                    const arrivalTime = stop.arrival?.time || null;
                    if (!departureTime && !arrivalTime) continue;

                    // Use stopSequence if available, otherwise fallback to stopId
                    const stopOrSequence: string = stop.stopSequence ? stop.stopSequence!.toString() : stop.stopId!;

                    agencyRealTimeData[agency][routeId][tripId]["hasSequence"] = !!stop.stopSequence

                    // Build stop data directly
                    const stopData: any = {};
                    // Add stopId if both properties exist (adjust logic as needed)
                    if (stop.stopId && stop.stopSequence) {
                        stopData.stopId = stop.stopId;
                    }
                    if (departureTime) {
                        stopData.departure = {
                            time: departureTime,
                            delay: stop.departure?.delay,
                            uncertainty: stop.departure?.uncertainty,
                        };
                    }
                    if (arrivalTime) {
                        stopData.arrival = {
                            time: arrivalTime,
                            delay: stop.arrival?.delay,
                            uncertainty: stop.arrival?.uncertainty,
                        };
                    }

                    agencyRealTimeData[agency][routeId][tripId][stopOrSequence] = stopData;
                }
            }
        }

        return await updateKeyDB(agencyRealTimeData);
    } catch (error) {
        console.log(error);
        return Math.floor(Date.now() / 1000) + 120;
    }
};

const updateKeyDB = async (
    realTimeData: Record<string, Record<string, Record<string, Record<number, any>>>>,
) => {

    // await KeyDB.flush();

    const ttl = Math.floor(Date.now() / 1000) + 120;
    const promises: Promise<any>[] = [];

    for (const agency in realTimeData) {
        const agencyData = realTimeData[agency];

        for (const routeId in agencyData) {
            const routeData = agencyData[routeId];

            for (const tripId in routeData) {
                const newTripData = routeData[tripId];

                if (!newTripData || !Object.keys(newTripData).length) continue;

                const tripKey = `${agency}:${routeId}:${tripId}`;
                promises.push(KeyDB.set(tripKey, JSON.stringify(newTripData), ttl));
            }
        }
    }

    await Promise.all(promises); // Execute all database updates in parallel

    return ttl;
};


async function scheduleTask(): Promise<void> {
    try {
        // Check if the "fetchRealTimes" key exists in KeyDB
        // const bitExists = await KeyDB.get("fetchRealTimes");
        // if (bitExists) {
        // Fetch the GTFS data (you can call it once if you're using its return value)
        // const t = await fetchGTFSData();
        await fetchGTFSData();
        // console.log("TTL returned from fetchGTFSData:", t);
        // Calculate delay based on the TTL (t) minus current timestamp
        // const currentTime = Math.floor(Date.now() / 1000);
        // const delay = ((t - currentTime) * 1000) - 5000;
        const delay = (120000 - 7000);

        // Schedule the next task after the calculated delay
        setTimeout(scheduleTask, delay);
        // } else {
        //     If the key doesn't exist, try again after 10 seconds
        // setTimeout(scheduleTask, 10000);
        // }
    } catch (error) {
        // console.log("Error in scheduleTask:", error);
        // In case of error, retry after 2 minutes
        setTimeout(scheduleTask, 120000);
    }
}

(async () => {
    try {
        await scheduleTask();
    } catch (error: any) {
        // console.log("Error in main execution:", error);
        throw new Error(error);
    }
})();



