import crypto from "crypto";
import neo4j, {Session} from "neo4j-driver";
import {sequelize} from "../database_configuration/pg.db";

export type TripPattern = {
    routeId: number;
    agencyNodeIds: number[];
    tripIds: number[];
};

export type PatternLegRelation = {
    source_agency_node_id: number;
    dest_agency_node_id: number;
    pattern_id: string;
    route_id: number;
    rank: number;
};

type TripShape = {
    routeId: number;
    agencyNodeIds: number[];
    clusterIds: string[];
};

export const PATTERN_MERGE_CYPHER =
    `UNWIND $relations AS relation
     MATCH (source:agency_nodes {agency_node_id: toInteger(relation.source_agency_node_id)})
     MATCH (dest:agency_nodes {agency_node_id: toInteger(relation.dest_agency_node_id)})
     MERGE (source)-[r:PATTERN {
         pattern_id: relation.pattern_id,
         rank: toInteger(relation.rank)
     }]->(dest)`;

function buildLegRelationsForTripSequence(
    patternId: string,
    routeId: number,
    agencyNodeIds: number[]
): PatternLegRelation[] {
    const relations: PatternLegRelation[] = [];
    for (let i = 0; i < agencyNodeIds.length - 1; i++) {
        relations.push({
            source_agency_node_id: agencyNodeIds[i],
            dest_agency_node_id: agencyNodeIds[i + 1],
            pattern_id: patternId,
            route_id: routeId,
            rank: i,
        });
    }
    return relations;
}

/** Flatten distinct trip patterns into PATTERN leg rows for bulk MERGE (graph sync). */
export function expandTripPatternsMapToLegRelations(patterns: Map<string, TripPattern>): PatternLegRelation[] {
    const relations: PatternLegRelation[] = [];
    for (const [patternId, pattern] of patterns.entries()) {
        for (let i = 0; i < pattern.agencyNodeIds.length - 1; i++) {
            relations.push({
                source_agency_node_id: pattern.agencyNodeIds[i],
                dest_agency_node_id: pattern.agencyNodeIds[i + 1],
                pattern_id: patternId,
                route_id: pattern.routeId,
                rank: i,
            });
        }
    }
    return relations;
}

function buildTripShapeMap(rows: any[]): Map<number, TripShape> {
    const tripMap = new Map<number, TripShape>();
    for (const row of rows) {
        const tripId = Number(row.trip_id);
        if (!tripMap.has(tripId)) {
            tripMap.set(tripId, {routeId: Number(row.route_id), agencyNodeIds: [], clusterIds: []});
        }
        const trip = tripMap.get(tripId)!;
        trip.agencyNodeIds.push(Number(row.agency_node_id));
        trip.clusterIds.push(
            row.system_node_id != null ? String(row.system_node_id) : `agency:${row.agency_node_id}`
        );
    }
    return tripMap;
}

/** All trip stop rows for trips operating on the current service day (America/Los_Angeles). */
export async function fetchCurrentDayTripStopRowsAll(): Promise<any[]> {
    const [results] = await sequelize.query(
        `WITH current_day_trips AS (SELECT DISTINCT t.id AS trip_id, t.route_id
                                    FROM trips AS t
                                    WHERE EXISTS (SELECT 1
                                                  FROM calendar_services AS cs
                                                           INNER JOIN calendar_service_dates AS csd ON cs.service_id = csd.service_id
                                                  WHERE cs.service_id = t.service_id
                                                    AND csd.service_date::DATE = (NOW() AT TIME ZONE 'America/Los_Angeles')::DATE))
         SELECT cdt.trip_id, cdt.route_id, tn.agency_node_id, an.system_parent_node_id AS system_node_id, tn."rank"
         FROM current_day_trips cdt
                  INNER JOIN trip_nodes tn ON cdt.trip_id = tn.trip_id
                  INNER JOIN agency_nodes an ON tn.agency_node_id = an.id
         ORDER BY cdt.trip_id, tn."rank"`
    );
    return results as any[];
}

function aggregateTripPatternsFromTripShapeMap(tripMap: Map<number, TripShape>): {
    patterns: Map<string, TripPattern>;
    tripPatternIds: Map<number, string>;
    tripCount: number;
} {
    const patterns = new Map<string, TripPattern>();
    const tripPatternIds = new Map<number, string>();

    for (const [tripId, trip] of tripMap.entries()) {
        const patternId = crypto.createHash("md5").update(trip.clusterIds.join("-")).digest("hex");

        if (!patterns.has(patternId)) {
            patterns.set(patternId, {routeId: trip.routeId, agencyNodeIds: trip.agencyNodeIds, tripIds: []});
        }

        patterns.get(patternId)!.tripIds.push(tripId);
        tripPatternIds.set(tripId, patternId);
    }

    return {patterns, tripPatternIds, tripCount: tripMap.size};
}

export function aggregateTripPatternsFromRows(rows: any[]): {
    patterns: Map<string, TripPattern>;
    tripPatternIds: Map<number, string>;
    tripCount: number;
} {
    return aggregateTripPatternsFromTripShapeMap(buildTripShapeMap(rows));
}

export async function extractTripPatterns(): Promise<{
    patterns: Map<string, TripPattern>;
    tripPatternIds: Map<number, string>;
}> {
    console.log("Fetching trip patterns for current day...");
    const rows = await fetchCurrentDayTripStopRowsAll();
    const {patterns, tripPatternIds, tripCount} = aggregateTripPatternsFromRows(rows);
    console.log(`Found ${tripCount} trips for current day`);
    console.log(`Extracted ${patterns.size} distinct patterns from ${tripCount} trips`);
    return {patterns, tripPatternIds};
}

export type TripPatternMatch = "forward" | "new";

export type TripPatternAssignResult = {
    patternId: string;
    match: TripPatternMatch;
    newLegCount: number;
    driveUpdatedCount: number;
};

/**
 * Resolve pattern_id from cluster sequence (md5), create :PATTERN legs if new, set DRIVE.pattern_id for the trip.
 * Same rules as graphSync single-trip sync and refreshPatternsForTripsTouchingAgencyNodes.
 */
export async function assignTripPatternInNeo4j(
    session: Session,
    tripId: number,
    routeId: number,
    agencyNodeIds: number[],
    clusterIds: string[]
): Promise<TripPatternAssignResult> {
    const patternId = crypto.createHash("md5").update(clusterIds.join("-")).digest("hex");

    const existingResult = await session.run(
        `OPTIONAL MATCH ()-[r:PATTERN {pattern_id: $patternId}]->()
         RETURN count(r) > 0 AS patternExists`,
        {patternId}
    );

    const patternExists = existingResult.records[0].get("patternExists");

    let match: TripPatternMatch;
    let newLegCount = 0;

    if (patternExists) {
        match = "forward";
    } else {
        match = "new";
        const relations = buildLegRelationsForTripSequence(patternId, routeId, agencyNodeIds);
        newLegCount = relations.length;
        if (relations.length > 0) {
            await session.run(PATTERN_MERGE_CYPHER, {relations});
        }
    }

    const driveResult = await session.run(
        `MATCH ()-[r:DRIVE {trip_id: toInteger($tripId)}]->()
         SET r.pattern_id = $patternId
         RETURN count(r) AS updatedCount`,
        {tripId: neo4j.int(tripId), patternId}
    );
    const driveUpdatedCount = neo4j.Integer.toNumber(driveResult.records[0].get("updatedCount"));

    return {patternId, match, newLegCount, driveUpdatedCount};
}

/** Same service-day filter as graphSync.extractTripPatterns (America/Los_Angeles calendar). */
export async function getTripIdsTouchingAgencyNodes(agencyNodeIds: number[]): Promise<number[]> {
    if (agencyNodeIds.length === 0) return [];
    const [rows] = await sequelize.query(
        `WITH current_day_trips AS (SELECT DISTINCT t.id AS trip_id
                                    FROM trips AS t
                                    WHERE EXISTS (SELECT 1
                                                  FROM calendar_services AS cs
                                                           INNER JOIN calendar_service_dates AS csd ON cs.service_id = csd.service_id
                                                  WHERE cs.service_id = t.service_id
                                                    AND csd.service_date::DATE = (NOW() AT TIME ZONE 'America/Los_Angeles')::DATE))
         SELECT DISTINCT tn.trip_id AS "tripId"
         FROM trip_nodes tn
                  INNER JOIN current_day_trips cdt ON cdt.trip_id = tn.trip_id
         WHERE tn.agency_node_id IN (:ids)`,
        {replacements: {ids: agencyNodeIds}}
    );
    return (rows as { tripId: number }[]).map(r => Number(r.tripId));
}

export async function fetchTripStopRowsForTrips(tripIds: number[]): Promise<any[]> {
    if (tripIds.length === 0) return [];
    const [results] = await sequelize.query(
        `WITH current_day_trips AS (SELECT DISTINCT t.id AS trip_id
                                    FROM trips AS t
                                    WHERE EXISTS (SELECT 1
                                                  FROM calendar_services AS cs
                                                           INNER JOIN calendar_service_dates AS csd ON cs.service_id = csd.service_id
                                                  WHERE cs.service_id = t.service_id
                                                    AND csd.service_date::DATE = (NOW() AT TIME ZONE 'America/Los_Angeles')::DATE))
         SELECT t.id                     AS trip_id,
                t.route_id,
                tn.agency_node_id,
                an.system_parent_node_id AS system_node_id,
                tn."rank"
         FROM trips t
                  INNER JOIN current_day_trips cdt ON cdt.trip_id = t.id
                  INNER JOIN trip_nodes tn ON t.id = tn.trip_id
                  INNER JOIN agency_nodes an ON tn.agency_node_id = an.id
         WHERE t.id IN (:tripIds)
         ORDER BY t.id, tn."rank"`,
        {replacements: {tripIds}}
    );
    return results as any[];
}

/**
 * Recomputes pattern_id for trips that (1) touch the given agency nodes and (2) run on the current
 * service day in America/Los_Angeles — same calendar rule as graphSync.extractTripPatterns.
 * Uses md5(cluster_id sequence) matched against :PATTERN in Neo4j, updates
 * DRIVE.pattern_id, then drops orphan :PATTERN edges.
 */
export async function refreshPatternsForTripsTouchingAgencyNodes(
    session: Session,
    agencyNodeIds: number[]
): Promise<void> {
    const tripIds = await getTripIdsTouchingAgencyNodes(agencyNodeIds);
    if (tripIds.length === 0) return;

    const rows = await fetchTripStopRowsForTrips(tripIds);
    const tripMap = buildTripShapeMap(rows);

    const oldPatternIds = new Set<string>();
    for (const tripId of tripIds) {
        const res = await session.run(
            `MATCH ()-[r:DRIVE {trip_id: toInteger($tripId)}]->()
             RETURN collect(DISTINCT r.pattern_id) AS pids`,
            {tripId: neo4j.int(tripId)}
        );
        const pids = res.records[0]?.get("pids") as unknown[] | undefined;
        for (const pid of pids ?? []) {
            if (pid != null && pid !== "") oldPatternIds.add(String(pid));
        }
    }

    for (const tripId of tripIds) {
        const trip = tripMap.get(tripId);
        if (!trip || trip.clusterIds.length === 0) continue;
        await assignTripPatternInNeo4j(session, tripId, trip.routeId, trip.agencyNodeIds, trip.clusterIds);
    }

    for (const oldPid of oldPatternIds) {
        const stillUsed = await session.run(
            `MATCH ()-[r:DRIVE]->()
             WHERE r.pattern_id = $oldPid
             RETURN count(r) AS c LIMIT 1`,
            {oldPid}
        );
        const c = neo4j.Integer.toNumber(stillUsed.records[0]?.get("c") ?? 0);
        if (c === 0) {
            await session.run(
                `MATCH ()-[r:PATTERN {pattern_id: $oldPid}]->()
                 DELETE r`,
                {oldPid}
            );
        }
    }
}
