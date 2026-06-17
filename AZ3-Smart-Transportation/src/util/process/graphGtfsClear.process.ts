import neo4j, {Session} from "neo4j-driver";
import {Neo4jDriver} from "../../database_configuration/neo4j.db";

/**
 * Full Neo4j wipe for GTFS / graph rebuild. Aligns with graphSync.process.ts:
 * - Nodes: agency_nodes (plus any stragglers removed in the final sweep)
 * - Relationships: DRIVE, WALK, PATTERN
 *
 * Legacy labels (system_nodes, trips, Pattern) and rel types (HAS_AGENCY_NODE,
 * MAY_STOP_AT, PATTERN_MAY_STOP_AT, IS_OF) are not maintained here; the final
 * MATCH (n) DETACH DELETE pass removes any leftover graph from older versions.
 */

const NODE_BATCH = 10000;
const REL_BATCH = 50000;

const REL_TYPES = ["DRIVE", "WALK", "PATTERN"] as const;
const PRIMARY_NODE_LABEL = "agency_nodes";

async function batchedDelete(session: Session, cypher: string, batchSize: number): Promise<number> {
    let total = 0;
    let deleted: number;
    do {
        const result = await session.run(cypher, {limit: neo4j.int(batchSize)});
        deleted = neo4j.Integer.toNumber(result.records[0].get("deletedCount"));
        total += deleted;
        if (deleted > 0) {
            console.log(`  batch: ${deleted} (total: ${total})`);
        }
    } while (deleted === batchSize);
    return total;
}

async function dropAllConstraints(session: Session): Promise<void> {
    console.log("Dropping constraints...");
    const result = await session.run("SHOW CONSTRAINTS YIELD name RETURN name");
    for (const record of result.records) {
        const name = record.get("name");
        try {
            await session.run(`DROP CONSTRAINT \`${name}\` IF EXISTS`);
            console.log(`  dropped: ${name}`);
        } catch (err: any) {
            console.error(`  failed ${name}:`, err.message);
        }
    }
    console.log(`Processed ${result.records.length} constraint(s)`);
}

async function dropAllIndexes(session: Session): Promise<void> {
    console.log("Dropping indexes...");
    const result = await session.run("SHOW INDEXES YIELD name, type RETURN name, type");
    let dropped = 0;
    for (const record of result.records) {
        const name = record.get("name");
        const type = record.get("type");
        if (type === "LOOKUP") {
            console.log(`  skip LOOKUP: ${name}`);
            continue;
        }
        try {
            await session.run(`DROP INDEX \`${name}\` IF EXISTS`);
            console.log(`  dropped: ${name}`);
            dropped++;
        } catch (err: any) {
            console.error(`  failed ${name}:`, err.message);
        }
    }
    console.log(`Dropped ${dropped} index(es)`);
}

async function clearMetadataNodes(session: Session): Promise<void> {
    console.log("Clearing internal metadata nodes (if any)...");
    try {
        await session.run(`
            MATCH (n)
            WHERE n:__Neo4jPropertyMeta OR n:__Neo4jSchemaMeta
            DETACH DELETE n
        `);
        console.log("Metadata nodes cleared");
    } catch {
        console.log("No metadata nodes or already empty");
    }
}

(async () => {
    let session: Session | undefined;
    try {
        console.log("Connecting to Neo4j...");
        session = Neo4jDriver.getInstance().getDriver().session({database: "neo4j"});
        console.log("Connected\n");
    } catch (err: any) {
        console.error("Neo4j connection failed:", err.message);
        process.exit(1);
    }

    try {
        console.log("======== NEO4J GTFS CLEAR ========\n");

        await dropAllConstraints(session!);
        console.log("");
        await dropAllIndexes(session!);
        console.log("");

        console.log("--- Relationships ---");
        let relTotal = 0;
        for (const relType of REL_TYPES) {
            console.log(`Deleting ${relType}...`);
            relTotal += await batchedDelete(
                session!,
                `MATCH ()-[r:${relType}]-() WITH r LIMIT $limit DELETE r RETURN count(r) AS deletedCount`,
                REL_BATCH
            );
        }
        console.log(`Relationship rows removed: ${relTotal}\n`);

        console.log("--- Nodes ---");
        console.log(`Deleting :${PRIMARY_NODE_LABEL}...`);
        const agencyTotal = await batchedDelete(
            session!,
            `MATCH (n:${PRIMARY_NODE_LABEL}) WITH n LIMIT $limit DETACH DELETE n RETURN count(n) AS deletedCount`,
            NODE_BATCH
        );
        console.log(`agency_nodes removed: ${agencyTotal}`);

        console.log("Deleting any remaining nodes...");
        const restTotal = await batchedDelete(
            session!,
            `MATCH (n) WITH n LIMIT $limit DETACH DELETE n RETURN count(n) AS deletedCount`,
            NODE_BATCH
        );
        console.log(`Remaining nodes removed: ${restTotal}\n`);

        await clearMetadataNodes(session!);

        console.log("\n======== CLEAR COMPLETE ========");
        console.log(`Relationships (DRIVE/WALK/PATTERN): ${relTotal}`);
        console.log(`Nodes (agency + remainder): ${agencyTotal + restTotal}`);
        console.log("================================\n");

        await session!.close();
        process.exit(0);
    } catch (err: any) {
        console.error("\n======== CLEAR FAILED ========");
        console.error(err.message);
        console.error("==============================\n");
        if (session) await session.close();
        process.exit(1);
    }
})();
