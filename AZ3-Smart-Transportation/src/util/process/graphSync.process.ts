import dotenv from "dotenv";
import neo4j, {Session} from "neo4j-driver";
import {sequelize} from "../../database_configuration/pg.db";
import {Neo4jDriver} from "../../database_configuration/neo4j.db";
import path from "path";
import fs from "fs";
import {performance} from 'perf_hooks';
import pLimit from "p-limit";
import {fetchSystemAndAgencyNodesFromDB, getTravelMetric} from "../helper.utility";
import {
    assignTripPatternInNeo4j,
    expandTripPatternsMapToLegRelations,
    extractTripPatterns,
    PATTERN_MERGE_CYPHER,
    type TripPattern,
} from "../graphPattern.utility";
import {SystemNode} from "../GTFS/class.utility";

export {extractTripPatterns, type TripPattern};

dotenv.config({quiet: true});

// ── Types ──────────────────────────────────────────────────────────────────────

type AgencyNodeInput = { id: number; latitude: number; longitude: number; riderTransitTime?: number | null };

type WalkPair = {
    source_agency_node_id: number;
    dest_agency_node_id: number;
    walk_duration: number;
    walk_distance: number;
};

type DriveRel = {
    source_agency_node_id: number;
    dest_agency_node_id: number;
    trip_id: number;
    route_id: number;
    account_id: number;
    departure_time: string;
    arrival_time: string;
    rank: number;
    stop_penalty: number;
    rider_transit_time: number;
    trip_date: string;
    departure_flexibility: number;
};

// ── Constants ──────────────────────────────────────────────────────────────────

const BATCH_SIZE = 5000;
const API_CONCURRENCY = 10;
const SPARSE_CLUSTER_CONCURRENCY = 2;
const DENSE_THRESHOLD = 5;

// ── Helpers ────────────────────────────────────────────────────────────────────

function writeSyncLog(log: string): void {
    const logFile = path.join(
        __dirname, '..', 'logs', 'gtfsSyncLogs',
        `graphSync-${new Date().toISOString().replace(/[:.]/g, '-')}.log`
    );
    fs.writeFileSync(logFile, log);
}

async function batchedWrite(
    session: Session,
    items: any[],
    cypher: string,
    paramName: string,
    label?: string
): Promise<number> {
    let total = 0;
    for (let i = 0; i < items.length; i += BATCH_SIZE) {
        const batch = items.slice(i, i + BATCH_SIZE);
        await session.run(cypher, {[paramName]: batch});
        total += batch.length;
        if (label) console.log(`${label}: ${total}`);
    }
    return total;
}

async function batchedDelete(session: Session, cypher: string, batchSize: number): Promise<number> {
    let total = 0;
    let deleted: number;
    do {
        const result = await session.run(cypher, {limit: neo4j.int(batchSize)});
        deleted = neo4j.Integer.toNumber(result.records[0].get('deletedCount'));
        total += deleted;
    } while (deleted === batchSize);
    return total;
}

// ── Neo4j Schema ───────────────────────────────────────────────────────────────

async function setupIndexes(session: Session): Promise<void> {
    const statements = [
        'CREATE CONSTRAINT IF NOT EXISTS FOR (a:agency_nodes) REQUIRE a.agency_node_id IS UNIQUE;',
        'CREATE INDEX IF NOT EXISTS FOR (a:agency_nodes) ON (a.system_node_id);',

        'CREATE INDEX IF NOT EXISTS FOR ()-[r:DRIVE]->() ON (r.trip_id);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:DRIVE]->() ON (r.pattern_id);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:DRIVE]->() ON (r.route_id);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:DRIVE]->() ON (r.pattern_id, r.departure_time, r.departure_flexibility);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:DRIVE]->() ON (r.departure_time, r.departure_flexibility, r.trip_id, r.pattern_id);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:DRIVE]->() ON (r.trip_id, r.rank, r.arrival_time);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:DRIVE]->() ON (r.route_id, r.pattern_id, r.trip_id);',

        'CREATE INDEX IF NOT EXISTS FOR ()-[r:WALK]-() ON (r.walk_duration);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:WALK]-() ON (r.walk_distance);',

        'CREATE INDEX IF NOT EXISTS FOR ()-[r:PATTERN]->() ON (r.pattern_id);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:PATTERN]->() ON (r.pattern_id, r.rank);',
        'CREATE INDEX IF NOT EXISTS FOR ()-[r:PATTERN]->() ON (r.route_id);',
    ];

    for (const stmt of statements) await session.run(stmt);
    console.log("Neo4j indexes created.");
}

async function clearGraph(session: Session): Promise<string> {
    let logs = "\n--- Clearing Graph ---";

    for (const relType of ['DRIVE', 'WALK', 'PATTERN']) {
        const count = await batchedDelete(
            session,
            `MATCH ()-[r:${relType}]-() WITH r LIMIT $limit DELETE r RETURN count(r) AS deletedCount`,
            50000
        );
        if (count > 0) {
            console.log(`  Deleted ${count} ${relType} relationships`);
            logs += `\n  ${relType}: ${count}`;
        }
    }

    const nodeCount = await batchedDelete(
        session,
        `MATCH (n:agency_nodes) WITH n LIMIT $limit DETACH DELETE n RETURN count(n) AS deletedCount`,
        10000
    );
    if (nodeCount > 0) {
        console.log(`  Deleted ${nodeCount} agency_nodes`);
        logs += `\n  agency_nodes: ${nodeCount}`;
    }

    const remaining = await batchedDelete(
        session,
        `MATCH (n) WITH n LIMIT $limit DETACH DELETE n RETURN count(n) AS deletedCount`,
        10000
    );
    if (remaining > 0) {
        console.log(`  Deleted ${remaining} remaining nodes`);
        logs += `\n  remaining: ${remaining}`;
    }

    logs += "\n--- Graph Cleared ---";
    return logs;
}

// ── Walk Duration ──────────────────────────────────────────────────────────────

async function computeClusterWalkMatrix(nodes: AgencyNodeInput[]): Promise<WalkPair[]> {
    if (nodes.length < 2) return [];

    const pairs: Array<{ src: AgencyNodeInput; dst: AgencyNodeInput }> = [];
    for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
            pairs.push({src: nodes[i], dst: nodes[j]});
        }
    }

    const limit = pLimit(API_CONCURRENCY);

    return Promise.all(
        pairs.map(({src, dst}) =>
            limit(async (): Promise<WalkPair> => {
                const metric = await getTravelMetric({
                    origin: {latitude: src.latitude, longitude: src.longitude},
                    destination: {latitude: dst.latitude, longitude: dst.longitude},
                    mode: "foot",
                    provider: "osrm",
                    snap: true,
                    fallbackPolicy: "crow",
                });
                const walk_duration = metric.durationSeconds ?? 0;
                const walk_distance = metric.distanceMeters ?? 0;
                return {
                    source_agency_node_id: src.id,
                    dest_agency_node_id: dst.id,
                    walk_duration,
                    walk_distance,
                };
            })
        )
    );
}

// ── Step 1: Agency Nodes + WALK Relationships ──────────────────────────────────

async function loadAgencyNodesAndWalks(session: Session): Promise<string> {
    const [systemNodes, allAgencyNodes] = await fetchSystemAndAgencyNodesFromDB();

    const clusters = systemNodes.map((sn: SystemNode) => ({
        nodes: sn.agencyNodes
            .filter(an => an.agencyNodeType !== "ENTRANCE/EXIT")
            .map(
                (an): AgencyNodeInput => ({
                    id: an.id,
                    latitude: an.latitude!,
                    longitude: an.longitude!,
                })
            ),
    }));

    const dense = clusters.filter(c => c.nodes.length > DENSE_THRESHOLD);
    const sparse = clusters.filter(c => c.nodes.length <= DENSE_THRESHOLD);

    const allWalks: WalkPair[] = [];

    for (const c of dense) {
        allWalks.push(...await computeClusterWalkMatrix(c.nodes));
    }

    if (sparse.length > 0) {
        const sparseLimit = pLimit(SPARSE_CLUSTER_CONCURRENCY);
        const results = await Promise.all(
            sparse.map(c => sparseLimit(() => computeClusterWalkMatrix(c.nodes)))
        );
        for (const walks of results) allWalks.push(...walks);
    }

    const agencyNodeUpserts = allAgencyNodes
        .filter(an => an.agencyNodeType !== "ENTRANCE/EXIT")
        .map(an => ({
            agency_node_id: an.id,
            system_node_id: an.systemParentNode?.systemNodeId ?? an.systemParentNodeId ?? null,
            rider_transit_time: an.riderTransitTime ?? null,
        }));

    if (agencyNodeUpserts.length > 0) {
        await batchedWrite(
            session,
            agencyNodeUpserts,
            `UNWIND $rows AS row
             MERGE (a:agency_nodes {agency_node_id: toInteger(row.agency_node_id)})
             SET a.system_node_id = row.system_node_id,
                 a.rider_transit_time = row.rider_transit_time`,
            "rows",
            "Agency nodes"
        );
    }

    if (allWalks.length > 0) {
        await batchedWrite(
            session, allWalks,
            `UNWIND $walks AS w
             MATCH (a1:agency_nodes {agency_node_id: toInteger(w.source_agency_node_id)})
             MATCH (a2:agency_nodes {agency_node_id: toInteger(w.dest_agency_node_id)})
             MERGE (a1)-[r:WALK]-(a2)
             SET r.walk_duration = w.walk_duration,
                 r.walk_distance = w.walk_distance`,
            'walks', 'WALK relationships'
        );
    }

    const msg = `Upserted ${agencyNodeUpserts.length} agency nodes (with system_node_id), ${allWalks.length} WALK relationships`;
    console.log(msg);
    return `\n${msg}`;
}

// ── Step 2: DRIVE Relationships ────────────────────────────────────────────────

async function loadDriveRelationships(session: Session, tripId: number | null): Promise<string> {
    const [queryResult] = await sequelize.query(
        `WITH "current_date" AS (SELECT (NOW() AT TIME ZONE 'America/Los_Angeles') ::DATE AS curr_date),
              base_data AS (SELECT t.id,
                                   t.route_id,
                                   account.account_id,
                                   tn."rank",
                                   tn.arrival_time,
                                   tn.departure_time,
                                   tn.stop_penalty,
                                   nt.rider_transit_time,
                                   tn.agency_node_id,
                                   t.fixed_trip,
                                   t.departure_flexibility
                            FROM trips AS t
                                     INNER JOIN routes AS route ON t.route_id = route.id
                                     INNER JOIN accounts AS account ON route.account_id = account.account_id
                                     INNER JOIN trip_nodes AS tn ON t.id = tn.trip_id
                                     INNER JOIN agency_nodes AS an ON tn.agency_node_id = an.id
                                     LEFT OUTER JOIN node_templates AS nt ON an.node_template_id = nt.node_template_id
                            WHERE EXISTS (SELECT 1
                                          FROM calendar_services AS cs
                                                   INNER JOIN calendar_service_dates AS csd ON cs.service_id = csd.service_id
                                          WHERE cs.service_id = t.service_id
                                            AND csd.service_date::DATE = (SELECT curr_date FROM "current_date"))
                              AND (${tripId} IS NULL OR t.id = ${tripId})),
              min_ranks AS (SELECT id, MIN("rank") AS min_rank
                            FROM base_data
                            GROUP BY id),
              first_stops AS (SELECT bd.id,
                                     bd.arrival_time,
                                     bd.departure_time,
                                     -(arrival_time > departure_time) ::INT AS day_offset
                              FROM base_data AS bd
                                       JOIN min_ranks mr ON bd.id = mr.id AND bd."rank" = mr.min_rank),
              all_stops_with_days AS (SELECT bd.id,
                                             bd.route_id,
                                             account_id,
                                             bd."rank",
                                             bd.arrival_time,
                                             bd.departure_time,
                                             bd.stop_penalty,
                                             bd.rider_transit_time,
                                             mr.min_rank,
                                             bd.agency_node_id,
                                             bd.fixed_trip,
                                             bd.departure_flexibility,
                                             CASE
                                                 WHEN bd."rank" = mr.min_rank THEN 0
                                                 WHEN bd.fixed_trip = false THEN
                                                     CASE WHEN LAG(bd.arrival_time) OVER (PARTITION BY bd.id ORDER BY bd."rank") > bd.arrival_time THEN 1 ELSE 0 END
                                                 ELSE
                                                     CASE WHEN LAG(bd.departure_time) OVER (PARTITION BY bd.id ORDER BY bd."rank") > bd.arrival_time THEN 1 ELSE 0 END
                                                 END AS rank_day_transition,
                                             CASE
                                                 WHEN bd."rank" = mr.min_rank THEN 0
                                                 WHEN bd.departure_time < bd.arrival_time THEN 1
                                                 ELSE 0
                                                 END AS stop_day_transition,
                                             fs.day_offset
                                      FROM base_data AS bd
                                               JOIN min_ranks mr ON bd.id = mr.id
                                               JOIN first_stops fs ON bd.id = fs.id),
              cumulative_days AS (SELECT id,
                                         route_id,
                                         account_id,
                                         "rank",
                                         arrival_time,
                                         departure_time,
                                         min_rank,
                                         stop_penalty,
                                         rider_transit_time,
                                         agency_node_id,
                                         fixed_trip,
                                         departure_flexibility,
                                         stop_day_transition,
                                         SUM(rank_day_transition) OVER (PARTITION BY id ORDER BY "rank")
                         + CASE WHEN "rank" = min_rank THEN day_offset ELSE 0 END AS arrival_day_offset, CASE
                                                                                                                                                                                    WHEN fixed_trip = false
                                                                                                                                                                                        THEN stop_day_transition
                                                                                                                                                                                    ELSE SUM(stop_day_transition) OVER (PARTITION BY id ORDER BY "rank")
                      END AS stop_day_offset
                                  FROM all_stops_with_days),
              final_data AS (SELECT *,
                                    LAG(stop_day_offset, 1, 0) OVER (PARTITION BY id ORDER BY "rank") AS prev_stop_day_offset
                             FROM cumulative_days)
         SELECT id,
                route_id,
                account_id,
                "rank",
                COALESCE(stop_penalty, 0)                                                                                                        AS stop_penalty,
                rider_transit_time,
                COALESCE(departure_flexibility, 0)                                                                                               AS departure_flexibility,
                agency_node_id,
                TO_CHAR(
                        ((SELECT curr_date FROM "current_date") +
                         (CASE
                              WHEN fixed_trip = false THEN arrival_day_offset
                              ELSE (arrival_day_offset + prev_stop_day_offset) END) * INTERVAL '1 day')::DATE
                    + arrival_time::TIME,
                    'YYYY-MM-DD"T"HH24:MI:SS'
                )                          AS arrival_timestamp,
                TO_CHAR(
                        ((SELECT curr_date FROM "current_date") +
                         (CASE
                              WHEN fixed_trip = false THEN (arrival_day_offset + stop_day_transition)
                              ELSE ((arrival_day_offset * ("rank" <> min_rank)::INT) + stop_day_offset) END) * INTERVAL '1 day')::DATE
                    + departure_time::TIME,
                    'YYYY-MM-DD"T"HH24:MI:SS'
                ) AS departure_timestamp,
                TO_CHAR((SELECT curr_date FROM "current_date"), 'YYYY-MM-DD')                                                                    AS trip_start_date
         FROM final_data;`
    );

    const tripNodesMap = new Map<number, any[]>();
    for (const row of queryResult as any[]) {
        const id = Number(row.id);
        if (!tripNodesMap.has(id)) tripNodesMap.set(id, []);
        tripNodesMap.get(id)!.push(row);
    }

    const drives: DriveRel[] = [];
    for (const [id, nodes] of tripNodesMap.entries()) {
        nodes.sort((a, b) => Number(a.rank) - Number(b.rank));
        for (let i = 0; i < nodes.length - 1; i++) {
            const src = nodes[i], dst = nodes[i + 1];
            drives.push({
                source_agency_node_id: Number(src.agency_node_id),
                dest_agency_node_id: Number(dst.agency_node_id),
                trip_id: id,
                route_id: Number(src.route_id),
                account_id: Number(src.account_id),
                departure_time: src.departure_timestamp,
                arrival_time: dst.arrival_timestamp,
                rank: Number(src.rank),
                stop_penalty: Number(src.stop_penalty),
                rider_transit_time: Number(src.rider_transit_time),
                trip_date: src.trip_start_date,
                departure_flexibility: Number(src.departure_flexibility)
            });
        }
    }

    const count = await batchedWrite(
        session, drives,
        `UNWIND $relations AS relation
         MATCH (source:agency_nodes {agency_node_id: toInteger(relation.source_agency_node_id)})
         MATCH (dest:agency_nodes {agency_node_id: toInteger(relation.dest_agency_node_id)})
         MERGE (source)-[r:DRIVE {
            trip_id: toInteger(relation.trip_id),
            rank: toInteger(relation.rank)
         }]->(dest)
         SET r.route_id = toInteger(relation.route_id),
             r.account_id = toInteger(relation.account_id),
             r.departure_time = datetime(relation.departure_time),
             r.arrival_time = datetime(relation.arrival_time),
             r.trip_date = date(relation.trip_date),
             r.rider_transit_time = toInteger(relation.rider_transit_time),
             r.stop_penalty = toInteger(relation.stop_penalty),
             r.departure_flexibility = toInteger(relation.departure_flexibility),
             r.confirmed_stop = false`,
        'relations', 'DRIVE relationships'
    );

    const msg = `Created ${count} DRIVE relationships`;
    console.log(msg);
    return `\n${msg}`;
}

// ── Step 3: Pattern Extraction & Relationships ─────────────────────────────────

async function assignPatternIdsToDrives(session: Session, tripPatternIds: Map<number, string>): Promise<number> {
    if (tripPatternIds.size === 0) return 0;

    const assignments = Array.from(tripPatternIds.entries()).map(([trip_id, pattern_id]) => ({trip_id, pattern_id}));

    let updated = 0;
    for (let i = 0; i < assignments.length; i += BATCH_SIZE) {
        const batch = assignments.slice(i, i + BATCH_SIZE);
        const result = await session.run(
            `UNWIND $mappings AS m
             MATCH ()-[r:DRIVE {trip_id: toInteger(m.trip_id)}]->()
             SET r.pattern_id = m.pattern_id
             RETURN count(r) AS updatedCount`,
            {mappings: batch}
        );
        updated += neo4j.Integer.toNumber(result.records[0].get("updatedCount"));
    }

    console.log(`Assigned pattern_id to ${updated} DRIVE relationships`);
    return updated;
}

async function loadPatterns(session: Session): Promise<string> {
    let logs = "";
    const {patterns, tripPatternIds} = await extractTripPatterns();

    if (patterns.size === 0) {
        console.log("No patterns found");
        return "\nNo patterns found";
    }

    logs += `\nProcessing ${patterns.size} distinct patterns`;

    const relations = expandTripPatternsMapToLegRelations(patterns);
    const count = await batchedWrite(session, relations, PATTERN_MERGE_CYPHER, 'relations', 'PATTERN relationships');

    console.log(`Created ${count} PATTERN relationships`);
    logs += `\nCreated ${count} PATTERN relationships`;

    const driveUpdates = await assignPatternIdsToDrives(session, tripPatternIds);
    logs += `\nAssigned pattern IDs to ${driveUpdates} DRIVE relationships`;

    return logs;
}

// ── Single Trip Sync ───────────────────────────────────────────────────────────

async function syncSingleTrip(session: Session, tripId: number): Promise<string> {
    let logs = `\nProcessing single trip: ${tripId}`;
    console.log(`Syncing single trip: ${tripId}`);

    logs += await loadDriveRelationships(session, tripId);

    const [tripRows] = await sequelize.query(
        `SELECT t.route_id, tn.agency_node_id, an.system_parent_node_id AS system_node_id, tn."rank"
         FROM trips t
                  INNER JOIN trip_nodes tn ON t.id = tn.trip_id
                  INNER JOIN agency_nodes an ON tn.agency_node_id = an.id
         WHERE t.id = $1
         ORDER BY tn."rank"`,
        {bind: [tripId]}
    );

    const rows = tripRows as any[];
    if (rows.length === 0) {
        console.log(`No trip nodes found for trip ${tripId}`);
        return logs + `\nNo trip nodes found, skipping pattern creation`;
    }

    const routeId = Number(rows[0].route_id);
    const agencyNodeIds = rows.map(r => Number(r.agency_node_id));
    const clusterIds = rows.map(r =>
        r.system_node_id != null ? String(r.system_node_id) : `agency:${r.agency_node_id}`
    );

    const assign = await assignTripPatternInNeo4j(session, tripId, routeId, agencyNodeIds, clusterIds);
    if (assign.match === "forward") {
        logs += `\nExisting pattern found: ${assign.patternId}`;
    } else {
        logs += `\nNew pattern created: ${assign.patternId}`;
        if (assign.newLegCount > 0) {
            console.log(`Created ${assign.newLegCount} PATTERN relationships for trip ${tripId}`);
            logs += `\nCreated ${assign.newLegCount} PATTERN relationships`;
        }
    }
    console.log(`Assigned pattern_id to ${assign.driveUpdatedCount} DRIVE relationships for trip ${tripId}`);
    logs += `\nAssigned pattern_id to ${assign.driveUpdatedCount} DRIVE relationships`;

    logs += '\nSingle trip sync complete';
    console.log('Single trip sync complete');
    return logs;
}

// ── Main ───────────────────────────────────────────────────────────────────────

(async () => {
    const args = JSON.parse(process.argv[2]);
    const tripId: number | null = args.tripId;

    let syncLog = "Initializing graph db connection";
    console.log("Syncing current day transit data to Neo4j...");

    process.send!("status:Initializing graph db connection");
    let neo4jSession: Session | undefined;
    try {
        neo4jSession = Neo4jDriver.getInstance().getDriver().session({database: "neo4j"});
    } catch (error: any) {
        syncLog += `\n\n${error.message}`;
        writeSyncLog(syncLog);
        process.send!(`status:Error-${error.message}`);
        console.error("Error connecting to databases:", error);
        process.exit(1);
    }

    try {
        let start = performance.now();

        process.send!("status:Setting up indexes");
        await setupIndexes(neo4jSession);
        syncLog += `\n\nSetup Neo4j Indexes: ${((performance.now() - start) / 1000).toFixed(2)} s`;

        if (tripId === null) {
            process.send!("status:Clearing existing data");
            start = performance.now();
            syncLog += await clearGraph(neo4jSession);
            syncLog += `\nClear Graph: ${((performance.now() - start) / 1000).toFixed(2)} s`;

            process.send!("status:Loading Agency Nodes and WALK Relationships");
            start = performance.now();
            syncLog += await loadAgencyNodesAndWalks(neo4jSession);
            syncLog += `\nAgency Nodes + WALKs: ${((performance.now() - start) / 1000).toFixed(2)} s`;

            process.send!("status:Creating DRIVE Relationships");
            start = performance.now();
            syncLog += await loadDriveRelationships(neo4jSession, tripId);
            syncLog += `\nDRIVE Relationships: ${((performance.now() - start) / 1000).toFixed(2)} s`;

            process.send!("status:Creating PATTERN Relationships");
            start = performance.now();
            syncLog += await loadPatterns(neo4jSession);
            syncLog += `\nPATTERN Relationships: ${((performance.now() - start) / 1000).toFixed(2)} s`;
        } else {
            process.send!("status:Syncing Single Trip");
            start = performance.now();
            syncLog += `\n\n=== SINGLE TRIP SYNC ===`;
            syncLog += await syncSingleTrip(neo4jSession, tripId);
            syncLog += `\nSingle Trip Sync: ${((performance.now() - start) / 1000).toFixed(2)} s`;
        }

        process.send!("status:Process Finished Successfully");
        syncLog += `\n\nProcess Finished Successfully`;
        await neo4jSession.close();
        writeSyncLog(syncLog);
        process.exit(0);
    } catch (error: any) {
        syncLog += `\n\n${error.message}`;
        writeSyncLog(syncLog);
        console.log(error);
        await neo4jSession.close();
        process.exit(1);
    }
})();
