import neo4j, {Session} from "neo4j-driver";
import {Op} from "sequelize";
import {sequelize} from "../../database_configuration/pg.db";
import {Neo4jDriver} from "../../database_configuration/neo4j.db";
import {AgencyNodeRepository} from "../../database_configuration/repository/agencyNode.repository";
import {AccountRepository} from "../../database_configuration/repository/account.repository";
import {FareAttributesRepository} from "../../database_configuration/repository/fareAttributes.repository";
import {FareRiderCategoryRepository} from "../../database_configuration/repository/fareRiderCategory.repository";
import {RouteRepository} from "../../database_configuration/repository/route.repository";
import {ShapeRepository} from "../../database_configuration/repository/shape.repository";
import {TripRepository} from "../../database_configuration/repository/trip.repository";
import {TripNodeRepository} from "../../database_configuration/repository/tripNode.repository";
import {FareRulesRepository} from "../../database_configuration/repository/fareRules.repository";
import {DBSummaryRepository} from "../../database_configuration/repository/dbsummary.repository";
import {SystemNodeRepository} from "../../database_configuration/repository/systemNode.repository";
import {SystemNodeDto} from "../interface.utility";

/** Matches graphSync / graphGtfsClear: only these relationship types exist in the current graph model. */
const NEO4J_REL_TYPES = ["DRIVE", "WALK", "PATTERN"] as const;
const NEO4J_REL_BATCH = 50000;
const NEO4J_NODE_BATCH = 10000;

async function batchedNeo4jDelete(session: Session, cypher: string, batchSize: number): Promise<number> {
    let total = 0;
    let deleted: number;
    do {
        const result = await session.run(cypher, {limit: neo4j.int(batchSize)});
        deleted = neo4j.Integer.toNumber(result.records[0].get("deletedCount"));
        total += deleted;
    } while (deleted === batchSize);
    return total;
}

/**
 * Removes all graph data from Neo4j (same shape as graphSync clearGraph / graphGtfsClear).
 * Does not drop constraints or indexes — graphSync recreates indexes on next run.
 */
async function clearNeo4jTransitGraph(session: Session): Promise<void> {
    process.send!("status:Clearing Neo4j transit graph");
    for (const relType of NEO4J_REL_TYPES) {
        const n = await batchedNeo4jDelete(
            session,
            `MATCH ()-[r:${relType}]-() WITH r LIMIT $limit DELETE r RETURN count(r) AS deletedCount`,
            NEO4J_REL_BATCH
        );
        if (n > 0) console.log(`Neo4j: deleted ${n} ${relType} relationship(s)`);
    }
    const agency = await batchedNeo4jDelete(
        session,
        `MATCH (n:agency_nodes) WITH n LIMIT $limit DETACH DELETE n RETURN count(n) AS deletedCount`,
        NEO4J_NODE_BATCH
    );
    if (agency > 0) console.log(`Neo4j: deleted ${agency} agency_nodes`);
    const rest = await batchedNeo4jDelete(
        session,
        `MATCH (n) WITH n LIMIT $limit DETACH DELETE n RETURN count(n) AS deletedCount`,
        NEO4J_NODE_BATCH
    );
    if (rest > 0) console.log(`Neo4j: deleted ${rest} other node(s)`);
}

async function clearPostgresAgencyGtfs(): Promise<void> {
    process.send!("status:Starting to clear database");

    const agencyNodeRepository = new AgencyNodeRepository();
    const accountRepository = new AccountRepository();
    const fareAttributesRepository = new FareAttributesRepository();
    const fareRiderCategoryRepository = new FareRiderCategoryRepository();
    const routeRepository = new RouteRepository();
    const shapeRepository = new ShapeRepository();
    const tripRepository = new TripRepository();
    const tripNodeRepository = new TripNodeRepository();
    const fareRulesRepository = new FareRulesRepository();
    const dbSummaryRepository = new DBSummaryRepository();
    const systemNodeRepository = new SystemNodeRepository();

    const transaction = await sequelize.transaction();

    const accounts = await accountRepository.findAccounts({
        where: {agencyAccountId: {[Op.not]: null}},
        attributes: ["accountId", "agencyAccountId"],
    });

    const agencyAccountIds = accounts.map(a => a.agencyAccountId);
    const accountIds = accounts.map(a => a.accountId);

    let routeIds: number[] = [];
    let agencyNodeIds: number[] = [];
    let nodeTemplateIds: string[] = [];
    let systemNodeIds: string[] = [];
    let shapeIds: number[] = [];
    let fareAttributeIds: string[] = [];
    let fareRiderCategoryIds: number[] = [];
    let tripIds: number[] = [];
    let serviceIds: number[] = [];
    let tripNodeIds: number[] = [];
    let zoneIds: (string | undefined)[] = [];
    let fareRuleIds: number[] = [];

    if (accountIds.length > 0) {
        const routes = await routeRepository.findRoutes({
            where: {account_id: {[Op.in]: accountIds}},
            attributes: ["id"],
        });
        routeIds = routes.map(r => r.id);
    }

    if (agencyAccountIds.length > 0) {
        const agencyNodes = await agencyNodeRepository.findAgencyNodes({
            where: {agencyAccountId: {[Op.in]: agencyAccountIds}},
            attributes: ["id", "zoneId", "nodeTemplateId"],
        });
        agencyNodeIds = agencyNodes.map(n => n.id);
        zoneIds = [...new Set(agencyNodes.map(n => n.zoneId).filter((z): z is string => z != null))];
        nodeTemplateIds = [
            ...new Set(
                agencyNodes
                    .map(n => n.nodeTemplateId)
                    .filter((id): id is string => id != null && id !== undefined)
            ),
        ];
    }

    systemNodeIds = (await systemNodeRepository.findSystemNodes({attributes: ["systemNodeId"]})).map(
        (sn: SystemNodeDto) => sn.systemNodeId
    );

    if (agencyAccountIds.length > 0) {
        const shapes = await shapeRepository.findShapes({
            where: {accountId: {[Op.in]: accountIds}},
            attributes: ["id"],
        });
        shapeIds = shapes.map(s => s.id);
    }

    if (agencyAccountIds.length > 0) {
        const fareAttributes = await fareAttributesRepository.findAllFareAttributes({
            where: {agencyAccountId: {[Op.in]: agencyAccountIds}},
            attributes: ["fareId"],
        });
        fareAttributeIds = fareAttributes.map(f => f.fareId);
    }

    if (fareAttributeIds.length > 0) {
        const fareRiderCategories = await fareRiderCategoryRepository.findAllFareRiderCategories({
            where: {fareId: {[Op.in]: fareAttributeIds}},
            attributes: ["fareCategoryId"],
        });
        fareRiderCategoryIds = fareRiderCategories.map(c => c.fareCategoryId);
    }

    if (routeIds.length > 0) {
        const trips = await tripRepository.findTrips({
            where: {routeId: {[Op.in]: routeIds}},
            attributes: ["id", "serviceId"],
        });
        tripIds = trips.map(t => t.id);
        serviceIds = [...new Set(trips.map(t => t.serviceId))];
    }

    if (tripIds.length > 0) {
        const tripNodes = await tripNodeRepository.findTripNodes({
            where: {tripId: {[Op.in]: tripIds}},
            attributes: ["tripNodeId"],
        });
        tripNodeIds = tripNodes.map(tn => tn.tripNodeId);
    }

    if (routeIds.length > 0 || zoneIds.length > 0) {
        const fareRules = await fareRulesRepository.findAllFareRules({
            where: {
                [Op.or]: [
                    {routeId: {[Op.in]: routeIds}},
                    {originZoneId: {[Op.in]: zoneIds}},
                    {destinationZoneId: {[Op.in]: zoneIds}},
                    {containsId: {[Op.in]: zoneIds}},
                ],
            },
            attributes: ["fareRuleId"],
        });
        fareRuleIds = fareRules.map(fr => fr.fareRuleId);
    }

    try {
        const tripNodesRowCount = await dbSummaryRepository.getTableRowCount("trip_nodes");
        const calendarServicesRowCount = await dbSummaryRepository.getTableRowCount("calendar_services");
        const routesRowCount = await dbSummaryRepository.getTableRowCount("routes");
        const agencyNodesRowCount = await dbSummaryRepository.getTableRowCount("agency_nodes");
        const shapesRowCount = await dbSummaryRepository.getTableRowCount("shapes");
        const tripsRowCount = await dbSummaryRepository.getTableRowCount("trips");

        if (tripNodeIds.length && tripIds.length) {
            if (tripNodesRowCount === tripNodeIds.length && tripsRowCount === tripIds.length) {
                await sequelize.query(`TRUNCATE TABLE trips RESTART IDENTITY CASCADE`, {transaction});
            } else {
                await sequelize.query(`DELETE
                                       FROM trips
                                       WHERE id IN (:tripIds)`, {
                    replacements: {tripIds},
                    transaction
                });
            }
        }

        if (agencyNodeIds.length > 0) {
            if (agencyNodesRowCount === agencyNodeIds.length) {
                await sequelize.query(`TRUNCATE TABLE agency_nodes RESTART IDENTITY CASCADE`, {transaction});
            } else {
                await sequelize.query(`DELETE
                                       FROM agency_nodes
                                       WHERE id IN (:agencyNodeIds)`, {
                    replacements: {agencyNodeIds},
                    transaction,
                });
            }
        }

        if (nodeTemplateIds.length > 0) {
            if (agencyNodesRowCount === agencyNodeIds.length) {
                await sequelize.query(`TRUNCATE TABLE node_templates RESTART IDENTITY CASCADE`, {transaction});
            } else {
                await sequelize.query(
                    `DELETE
                     FROM node_templates
                     WHERE node_template_id NOT IN (:nodeTemplateIds)`,
                    {replacements: {nodeTemplateIds}, transaction}
                );
            }
        }

        if (systemNodeIds.length > 0) {
            if (agencyNodeIds.length === agencyNodesRowCount) {
                await sequelize.query(`TRUNCATE TABLE system_nodes CASCADE`, {transaction});
            } else {
                await sequelize.query(`DELETE
                                       FROM system_nodes
                                       WHERE system_node_id IN (:systemNodeIds)`, {
                    replacements: {systemNodeIds},
                    transaction,
                });
            }
        }

        if (serviceIds.length > 0) {
            if (calendarServicesRowCount === serviceIds.length) {
                await sequelize.query(`TRUNCATE TABLE calendar_services RESTART IDENTITY CASCADE`, {transaction});
            } else {
                await sequelize.query(`DELETE
                                       FROM calendar_services
                                       WHERE service_id IN (:serviceIds)`, {
                    replacements: {serviceIds},
                    transaction,
                });
            }
        }

        if (shapeIds.length > 0) {
            if (shapesRowCount === shapeIds.length) {
                await sequelize.query(`TRUNCATE TABLE shapes RESTART IDENTITY CASCADE`, {transaction});
            } else {
                await sequelize.query(`DELETE
                                       FROM shapes
                                       WHERE id IN (:shapeIds)`, {
                    replacements: {shapeIds},
                    transaction,
                });
            }
        }

        if (fareRiderCategoryIds.length > 0) {
            await sequelize.query(
                `DELETE
                 FROM fare_rider_categories
                 WHERE fare_category_id IN (:fareRiderCategoryIds)`,
                {replacements: {fareRiderCategoryIds}, transaction}
            );
        }

        if (fareRuleIds.length > 0) {
            await sequelize.query(`DELETE
                                   FROM fare_rules
                                   WHERE fare_rule_id IN (:fareRuleIds)`, {
                replacements: {fareRuleIds},
                transaction,
            });
        }

        if (fareAttributeIds.length > 0) {
            await sequelize.query(`DELETE
                                   FROM fare_attributes
                                   WHERE fare_id IN (:fareAttributeIds)`, {
                replacements: {fareAttributeIds},
                transaction,
            });
        }

        if (zoneIds.length > 0) {
            await sequelize.query(`DELETE
                                   FROM zones
                                   WHERE zone_id IN (:zoneIds)`, {
                replacements: {zoneIds},
                transaction,
            });
        }

        if (routeIds.length > 0) {
            if (routesRowCount === routeIds.length) {
                await sequelize.query(`TRUNCATE TABLE routes RESTART IDENTITY CASCADE`, {transaction});
            } else {
                await sequelize.query(`DELETE
                                       FROM routes
                                       WHERE id IN (:routeIds)`, {
                    replacements: {routeIds},
                    transaction,
                });
            }
        }

        if (agencyAccountIds.length > 0) {
            await sequelize.query(`DELETE
                                   FROM agency_accounts
                                   WHERE agency_account_id IN (:agencyAccountIds)`, {
                replacements: {agencyAccountIds},
                transaction,
            });
        }

        await transaction.commit();
    } catch (error) {
        console.error(error);
        await transaction.rollback();
        throw error;
    }
}

(async () => {
    let neo4jSession: Session | undefined;
    try {
        neo4jSession = Neo4jDriver.getInstance().getDriver().session({database: "neo4j"});
    } catch (error: any) {
        console.error("Neo4j connection failed (Postgres clear will still run):", error.message);
    }

    try {
        await clearPostgresAgencyGtfs();
        if (neo4jSession) {
            await clearNeo4jTransitGraph(neo4jSession);
            await neo4jSession.close();
        }
        process.send!("status:Database clear finished");
        process.exit(0);
    } catch (error: any) {
        console.error(error);
        if (neo4jSession) await neo4jSession.close();
        process.exit(1);
    }
})();
