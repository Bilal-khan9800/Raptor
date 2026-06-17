import App from "./app";
import dotenv from "dotenv";
// import crypto from "crypto";
// import {sequelize} from "./database_configuration/pg.db";

dotenv.config({quiet: true});

const app: App = new App();
app.start();


// /**
//  * Represents a system node stop in a pattern with its rank.
//  */
// type PatternSystemNode = {
//     systemNodeId: string;
//     agencyNodeId: number;
//     rank: number;
// };
//
// /**
//  * Represents a distinct trip pattern.
//  */
// type Pattern = {
//     /** MD5 hash of the ordered node list - used as unique identifier */
//     patternId: string;
//     /** Ordered list of agency node IDs */
//     patternNodeList: number[];
//     /** String representation of the pattern (e.g., "1-2-3-4") */
//     patternKey: string;
//     /** List of system nodes with their ranks */
//     patternSystemNodes: PatternSystemNode[];
//     /** List of trip IDs that follow this pattern */
//     patternTrips: number[];
// };
//
// /**
//  * Fetches all trips for the current day and extracts distinct patterns.
//  */
// async function extractTripPatterns(): Promise<Pattern[]> {
//     console.log("Fetching trip patterns for current day...");
//
//     // Query to get all trips for current day with their trip_nodes ordered by rank
//     // Also joins agency_nodes to get system_parent_node_id
//     const [results] = await sequelize.query(
//         `WITH current_day_trips AS (SELECT DISTINCT t.id AS trip_id,
//                                                     t.route_id
//                                     FROM trips AS t
//                                     WHERE EXISTS (SELECT 1
//                                                   FROM calendar_services AS cs
//                                                            INNER JOIN calendar_service_dates AS csd
//                                                                       ON cs.service_id = csd.service_id
//                                                   WHERE cs.service_id = t.service_id
//                                                     AND csd.service_date::DATE = (NOW() AT TIME ZONE 'America/Los_Angeles')::DATE)
//                                       AND t.departure_time BETWEEN '00:00:00' AND '23:59:59')
//          SELECT cdt.trip_id,
//                 cdt.route_id,
//                 tn.agency_node_id,
//                 an.system_parent_node_id::TEXT AS system_node_id, tn."rank"
//          FROM current_day_trips cdt
//                   INNER JOIN trip_nodes tn ON cdt.trip_id = tn.trip_id
//                   INNER JOIN agency_nodes an ON tn.agency_node_id = an.id
//          ORDER BY cdt.trip_id, tn."rank"`
//     );
//
//     // Group results by trip_id
//     type TripData = {
//         tripId: number;
//         nodes: Array<{
//             agencyNodeId: number;
//             systemNodeId: string;
//             rank: number;
//         }>;
//     };
//
//     const tripMap = new Map<number, TripData>();
//
//     for (const row of results as any[]) {
//         const tripId: number = row.trip_id;
//         const agencyNodeId: number = row.agency_node_id;
//         const systemNodeId: string = row.system_node_id;
//         const rank: number = row.rank;
//
//         if (!tripMap.has(tripId)) {
//             tripMap.set(tripId, {tripId, nodes: []});
//         }
//
//         tripMap.get(tripId)!.nodes.push({
//             agencyNodeId,
//             systemNodeId,
//             rank
//         });
//     }
//
//     console.log(`Found ${tripMap.size} trips for current day`);
//
//     // Validation: Check if distinct rank count matches node list length for each trip
//     console.log("\n--- Validating trips: distinct ranks vs node count ---");
//     let mismatchCount = 0;
//     for (const [tripId, tripData] of tripMap.entries()) {
//         const distinctRanks = new Set(tripData.nodes.map(n => n.rank));
//         const nodeCount = tripData.nodes.length;
//
//         if (distinctRanks.size !== nodeCount) {
//             mismatchCount++;
//             console.log(`\n[MISMATCH] Trip ID: ${tripId}`);
//             console.log(`  Distinct ranks: ${distinctRanks.size}, Node count: ${nodeCount}`);
//             console.log(`  Ranks: [${Array.from(distinctRanks).sort((a, b) => a - b).join(", ")}]`);
//             console.log(`  Nodes:`);
//             tripData.nodes.forEach(n => {
//                 console.log(`    - Rank ${n.rank}: agency_node_id=${n.agencyNodeId}, system_node_id=${n.systemNodeId}`);
//             });
//         }
//     }
//
//     if (mismatchCount === 0) {
//         console.log("All trips OK: distinct rank count matches node count for all trips.");
//     } else {
//         console.log(`\nTotal trips with mismatches: ${mismatchCount}`);
//     }
//     console.log("--- End validation ---\n");
//
//     // Group trips by their pattern (node sequence)
//     const patternMap = new Map<string, {
//         patternNodeList: number[];
//         patternSystemNodes: PatternSystemNode[];
//         tripIds: number[];
//     }>();
//
//     for (const [tripId, tripData] of tripMap.entries()) {
//         // Nodes are already in rank order from the SQL query (ORDER BY trip_id, rank)
//         const patternNodeList = tripData.nodes.map(n => n.agencyNodeId);
//         const patternKey = patternNodeList.join("-");
//
//         const patternSystemNodes: PatternSystemNode[] = tripData.nodes.map(n => ({
//             systemNodeId: n.systemNodeId,
//             agencyNodeId: n.agencyNodeId,
//             rank: n.rank
//         }));
//
//         if (!patternMap.has(patternKey)) {
//             patternMap.set(patternKey, {
//                 patternNodeList,
//                 patternSystemNodes,
//                 tripIds: []
//             });
//         }
//
//         patternMap.get(patternKey)!.tripIds.push(tripId);
//     }
//
//     // Convert to final Pattern array
//     const patterns: Pattern[] = [];
//
//     for (const [patternKey, data] of patternMap.entries()) {
//         const patternId = crypto.createHash("md5").update(patternKey).digest("hex");
//
//         patterns.push({
//             patternId,
//             patternNodeList: data.patternNodeList,
//             patternKey,
//             patternSystemNodes: data.patternSystemNodes,
//             patternTrips: data.tripIds
//         });
//     }
//
//     console.log(`Found ${patterns.length} distinct patterns`);
//     return patterns;
// }
//
//
// extractTripPatterns().then((r) => {
//     let a = 0;
//     r.forEach(x => {
//         a = a + x.patternSystemNodes.length;
//     });
//     console.log(a);
// })