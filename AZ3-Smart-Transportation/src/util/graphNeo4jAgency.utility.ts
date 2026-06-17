import neo4j from "neo4j-driver";

/** Session or explicit transaction — both support `.run` (driver v5 uses QueryResult on transactions). */
export type WritableGraph = {
    run: (cypher: string, params?: Record<string, unknown>) => Promise<unknown>;
};

/** Remove WALK edges from any listed agency node to nodes outside the list (detach / split cluster). */
export async function deleteWalkEdgesFromNodesToOutsiders(writable: WritableGraph, nodeIds: number[]): Promise<void> {
    if (nodeIds.length === 0) return;
    const intIds = nodeIds.map(id => neo4j.int(id));
    await writable.run(
        `
                MATCH (a1:agency_nodes)-[w:WALK]-(a2:agency_nodes)
                WHERE a1.agency_node_id IN $nodeIds AND NOT a2.agency_node_id IN $nodeIds
                DELETE w
                `,
        {nodeIds: intIds}
    );
}

/** Set `system_node_id` on all listed agency_nodes (merge movers, detach to new parent). */
export async function setAgencySystemNodeIds(writable: WritableGraph, nodeIds: number[], systemNodeId: string): Promise<void> {
    if (nodeIds.length === 0) return;
    const intIds = nodeIds.map(id => neo4j.int(id));
    await writable.run(
        `
                UNWIND $nodeIds AS nid
                MATCH (a:agency_nodes {agency_node_id: nid})
                SET a.system_node_id = $systemNodeId
                `,
        {nodeIds: intIds, systemNodeId}
    );
}
