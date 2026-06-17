import {QueryTypes} from "sequelize";
import {sequelize} from "../pg.db";
import {PatronAccountRepository} from "./patronAccount.repository";
import {AgencyAccountRepository} from "./agencyAccount.repository";
// import {TransitAccountRepository} from "./transit.repository";
// import {CommercialAccountRepository} from "./commercial.repository";

export class DBSummaryRepository {
    private patronAccountRepository: PatronAccountRepository;
    private agencyAccountRepository: AgencyAccountRepository;
    // private agencyNodeRepository: AgencyNodeRepository;
    // private accountRepository: AccountRepository;
    // private fareAttributesRepository: FareAttributesRepository;
    // private fareRiderCategoryRepository: FareRiderCategoryRepository;
    // private routeRepository: RouteRepository;
    // private shapeRepository: ShapeRepository;
    // private tripRepository: TripRepository;
    // private tripNodeRepository: TripNodeRepository;
    // private fareRulesRepository: FareRulesRepository;
    // private transitAccountRepository: TransitAccountRepository;
    // private commercialAccountRepository: CommercialAccountRepository;


    constructor() {
        this.patronAccountRepository = new PatronAccountRepository();
        this.agencyAccountRepository = new AgencyAccountRepository();
        // this.agencyNodeRepository = new AgencyNodeRepository();
        // this.accountRepository = new AccountRepository();
        // this.fareAttributesRepository = new FareAttributesRepository();
        // this.fareRiderCategoryRepository = new FareRiderCategoryRepository();
        // this.routeRepository = new RouteRepository();
        // this.shapeRepository = new ShapeRepository();
        // this.tripRepository = new TripRepository();
        // this.tripNodeRepository = new TripNodeRepository();
        // this.fareRulesRepository = new FareRulesRepository();
        // this.transitAccountRepository = new TransitAccountRepository();
        // this.commercialAccountRepository = new CommercialAccountRepository();
    }

    async getTableNames(): Promise<Array<Record<string, string>> | null> {
        return await sequelize.query(`SELECT table_name AS tableName
                                      FROM information_schema.tables
                                      WHERE table_schema = 'public'`, {type: QueryTypes.SELECT});
    }

    async getDbTableRowCount(tableName: string): Promise<Array<Record<string, string>>> {
        return await sequelize.query(`SELECT count(*)
                                      FROM "${tableName}"`, {type: QueryTypes.SELECT});
    }

    async getDbTableUsage(tableName: string): Promise<Array<Record<string, string>>> {
        return await sequelize.query(`SELECT pg_total_relation_size('"${tableName}"')`, {type: QueryTypes.SELECT})
    }

    async deleteDBTable(tableName: string): Promise<void> {
        // The account table has three different accounts that may be associated to it. So we cannot purge it directly.
        if (["patron_accounts", "agency_accounts", "node_templates"].includes(tableName.trim())) {
            if (tableName.trim() === "patron_accounts") {
                await this.patronAccountRepository.deletePatronAccount({
                    where: {},
                    truncate: false
                });
            } else if (tableName.trim() === "agency_accounts") {
                await this.agencyAccountRepository.deleteAgencyAccount({
                    where: {},
                    truncate: false
                });
            }
        } else {
            // If not an account table, then truncate it and reset the sequence.
            await sequelize.query(`TRUNCATE TABLE "${tableName.trim()}" RESTART IDENTITY CASCADE`);
        }
    }

    async getTableRowCount(tableName: string): Promise<number> {
        const result = await sequelize.query<{ count: string }>(
            `SELECT COUNT(*) ::text AS count
             FROM "${tableName}"`,
            {type: QueryTypes.SELECT}
        );
        return parseInt(result[0]?.count || "0", 10);
    }

    // async clearDatabase(): Promise<void> {
    //
    //     const transaction = await sequelize.transaction(); // Start transaction
    //     // Step 1: Fetch all accounts other than AZ and admin
    //     const accounts = await this.accountRepository.findAccounts({
    //         where: {
    //             agencyAccountId: {
    //                 [Op.and]: {
    //                     [Op.not]: null,
    //                     [Op.ne]: 'AZ'
    //                 }
    //             }
    //         },
    //         attributes: ['accountId', 'agencyAccountId'],
    //     });
    //
    //     // Extract account IDs and agencyAccount IDs from the result
    //     const agencyAccountIds = accounts.map(account => account.agencyAccountId);
    //     const accountIds = accounts.map(account => account.accountId);
    //     let routeIds: number[] = [];
    //     let agencyNodeIds: number[] = [];
    //     let shapeIds: number[] = [];
    //     let fareAttributeIds: string[] = [];
    //     let fareRiderCategoryIds: number[] = [];
    //     let tripIds: number[] = [];
    //     let calendarServiceIds: (string)[] = [];
    //     let tripNodeIds: number[] = [];
    //     let zoneIds: (string | undefined)[] = [];
    //     let fareRuleIds: number[] = [];
    //
    //     // Step 1a: Fetch route IDs associated with these accounts
    //     if (accountIds.length > 0) {
    //         const routes = await this.routeRepository.findRoutes({
    //             where: {
    //                 account_id: {
    //                     [Op.in]: accountIds
    //                 }
    //             },
    //             attributes: ['id'],
    //         });
    //
    //         // Extract route IDs
    //         routeIds = routes.map(route => route.id);
    //     }
    //
    //     // Step 1b: Fetch agencyNodes where agencyAccountId is in agencyAccountIds
    //     if (agencyAccountIds.length > 0) {
    //         const agencyNodes = await this.agencyNodeRepository.findAgencyNodes({
    //             where: {
    //                 agencyAccountId: {
    //                     [Op.in]: agencyAccountIds
    //                 }
    //             },
    //             attributes: ['id', 'zoneId'],
    //         });
    //
    //         // Extract agencyNode IDs
    //         agencyNodeIds = agencyNodes.map(node => node.id);
    //         zoneIds = [...new Set(agencyNodes.map(node => node.zoneId).filter(zoneId => zoneId !== null))];
    //     }
    //
    //     // Step 1c: Fetch Shapes where agencyAccountId is in agencyAccountIds
    //     if (agencyAccountIds.length > 0) {
    //         const shapes = await this.shapeRepository.findShapes({
    //             where: {
    //                 agencyAccountId: {
    //                     [Op.in]: agencyAccountIds
    //                 }
    //             },
    //             attributes: ['id']
    //         });
    //
    //         // Extract Shape IDs
    //         shapeIds = shapes.map(shape => shape.id);
    //     }
    //
    //     // Step 1d: Fetch Fare Attributes where agencyAccountId is in agencyAccountIds
    //     if (agencyAccountIds.length > 0) {
    //         const fareAttributes = await this.fareAttributesRepository.findAllFareAttributes({
    //             where: {
    //                 agencyAccountId: {
    //                     [Op.in]: agencyAccountIds
    //                 }
    //             },
    //             attributes: ['fareId']
    //         });
    //
    //         // Extract Fare Attributes IDs
    //         fareAttributeIds = fareAttributes.map(fareAttribute => fareAttribute.fareId);
    //     }
    //
    //     // Step 2: Fetch Fare Rider Category where fareAttributeIds is in fareId
    //     if (fareAttributeIds.length > 0) {
    //         const fareRiderCategories = await this.fareRiderCategoryRepository.findAllFareRiderCategories({
    //             where: {
    //                 fareId: {
    //                     [Op.in]: fareAttributeIds
    //                 }
    //             },
    //             attributes: ['fareCategoryId']
    //         });
    //
    //         // Extract Fare Rider Category IDs
    //         fareRiderCategoryIds = fareRiderCategories.map(fareCategory => fareCategory.fareCategoryId);
    //     }
    //
    //     // Step 3: Fetch Trips where routeId is in routeIds
    //     if (routeIds.length > 0) {
    //         const trips = await this.tripRepository.findTrips({
    //             where: {
    //                 routeId: {
    //                     [Op.in]: routeIds
    //                 }
    //             },
    //             attributes: ['id', 'calendarServiceId']
    //         })
    //
    //         // Extract trip IDs
    //         tripIds = trips.map(trip => trip.id)
    //         calendarServiceIds = Array.from(new Set(trips.map(trip => trip.calendarServiceId)))
    //     }
    //     // Step 3a: Fetch Trip Nodes where tripId is in tripIds
    //     if (tripIds.length > 0) {
    //         const tripNodes = await this.tripNodeRepository.findTripNodes({
    //             where: {
    //                 tripId: {
    //                     [Op.in]: tripIds
    //                 }
    //             },
    //             attributes: ['tripNodeId']
    //         })
    //
    //         // Extract trip IDs
    //         tripNodeIds = tripNodes.map(tripNode => tripNode.tripNodeId)
    //     }
    //
    //     // Step 4: Fetch Fare Rules where fareId is in fareAttributeIds
    //     if (routeIds.length > 0 || zoneIds.length > 0) {
    //         const fareRules = await this.fareRulesRepository.findAllFareRules({
    //             where: {
    //                 [Op.or]: [
    //                     {routeId: {[Op.in]: routeIds}},
    //                     {originZoneId: {[Op.in]: zoneIds}},
    //                     {destinationZoneId: {[Op.in]: zoneIds}},
    //                     {containsId: {[Op.in]: zoneIds}}
    //                 ]
    //             },
    //             attributes: ['fareRuleId']
    //         })
    //
    //         fareRuleIds = fareRules.map(fareRule => fareRule.fareRuleId)
    //     }
    //
    //     try {
    //         // **Check total row count for each table**
    //         const tripNodesRowCount = await this.getTableRowCount('trip_nodes');
    //         const calendarServicesRowCount = await this.getTableRowCount('calendar_services');
    //         const routesRowCount = await this.getTableRowCount('routes');
    //         const agencyNodesRowCount = await this.getTableRowCount('agency_nodes');
    //         const shapesRowCount = await this.getTableRowCount('shapes');
    //         const tripsRowCount = await this.getTableRowCount('trips');
    //
    //         // **1. Delete Trip Nodes**
    //         if (tripNodeIds.length > 0) {
    //             if (tripNodesRowCount === tripNodeIds.length) {
    //                 await sequelize.query(`TRUNCATE TABLE trip_nodes RESTART IDENTITY CASCADE`, {transaction});
    //             } else {
    //                 await sequelize.query(
    //                     `DELETE FROM trip_nodes WHERE trip_node_id IN (:tripNodeIds)`,
    //                     {replacements: {tripNodeIds}, transaction}
    //                 );
    //             }
    //         }
    //
    //         // **2. Delete Agency Nodes**
    //         if (agencyNodeIds.length > 0) {
    //             if (agencyNodesRowCount === agencyNodeIds.length) {
    //                 await sequelize.query(`TRUNCATE TABLE agency_nodes RESTART IDENTITY CASCADE`, {transaction});
    //             } else {
    //                 await sequelize.query(
    //                     `DELETE FROM agency_nodes WHERE id IN (:agencyNodeIds)`,
    //                     {replacements: {agencyNodeIds}, transaction}
    //                 );
    //             }
    //         }
    //
    //         // **3. Delete Trips**
    //         if (tripIds.length > 0) {
    //             if (tripsRowCount === tripIds.length) {
    //                 await sequelize.query(`TRUNCATE TABLE trips RESTART IDENTITY CASCADE`, {transaction});
    //             } else {
    //                 await sequelize.query(
    //                     `DELETE FROM trips WHERE id IN (:tripIds)`,
    //                     {replacements: {tripIds}, transaction}
    //                 );
    //             }
    //         }
    //
    //         // **4. Delete Calendar Services**
    //         if (calendarServiceIds.length > 0) {
    //             if (calendarServicesRowCount === calendarServiceIds.length) {
    //                 await sequelize.query(`TRUNCATE TABLE calendar_services RESTART IDENTITY CASCADE`, {transaction});
    //             } else {
    //                 await sequelize.query(
    //                     `DELETE FROM calendar_services WHERE calendar_service_id (:calendarServiceIds)`,
    //                     {replacements: {calendarServiceIds}, transaction}
    //                 );
    //             }
    //         }
    //
    //         // **5. Delete Shapes**
    //         if (shapeIds.length > 0) {
    //             if (shapesRowCount === shapeIds.length) {
    //                 await sequelize.query(`TRUNCATE TABLE shapes RESTART IDENTITY CASCADE`, {transaction});
    //             } else {
    //                 await sequelize.query(
    //                     `DELETE FROM shapes WHERE id IN (:shapeIds)`,
    //                     {replacements: {shapeIds}, transaction}
    //                 );
    //             }
    //         }
    //
    //         // **Continue with remaining deletions...**
    //
    //         // 7. Delete Fare Rider Categories
    //         if (fareRiderCategoryIds.length > 0) {
    //             await sequelize.query(
    //                 `DELETE FROM fare_rider_categories WHERE fare_category_id IN (:fareRiderCategoryIds)`,
    //                 {replacements: {fareRiderCategoryIds}, transaction}
    //             );
    //         }
    //
    //         // 8. Delete Fare Rules
    //         if (fareRuleIds.length > 0) {
    //             await sequelize.query(
    //                 `DELETE FROM fare_rules WHERE fare_rule_id IN (:fareRuleIds)`,
    //                 {replacements: {fareRuleIds}, transaction}
    //             );
    //         }
    //
    //         // 9. Delete Fare Attributes
    //         if (fareAttributeIds.length > 0) {
    //             await sequelize.query(
    //                 `DELETE FROM fare_attributes WHERE fare_id IN (:fareAttributeIds)`,
    //                 {replacements: {fareAttributeIds}, transaction}
    //             );
    //         }
    //
    //         // 10. Delete Zones
    //         if (zoneIds.length > 0) {
    //             await sequelize.query(
    //                 `DELETE FROM zones WHERE zone_id IN (:zoneIds)`,
    //                 {replacements: {zoneIds}, transaction}
    //             );
    //         }
    //
    //         // **6. Delete Routes**
    //         if (routeIds.length > 0) {
    //             if (routesRowCount === routeIds.length) {
    //                 await sequelize.query(`TRUNCATE TABLE routes RESTART IDENTITY CASCADE`, {transaction});
    //             } else {
    //                 await sequelize.query(
    //                     `DELETE FROM routes WHERE id IN (:routeIds)`,
    //                     {replacements: {routeIds}, transaction}
    //                 );
    //             }
    //         }
    //
    //         // 11. Delete Accounts
    //         if (agencyAccountIds.length > 0) {
    //             await sequelize.query(
    //                 `DELETE FROM agency_accounts WHERE agency_account_id IN (:agencyAccountIds)`,
    //                 {replacements: {agencyAccountIds}, transaction}
    //             );
    //         }
    //
    //         await transaction.commit(); // Commit transaction after successful deletion
    //     } catch (error) {
    //         await transaction.rollback();
    //         throw error;
    //     }
    // }
}