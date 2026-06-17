import {Transaction} from "sequelize";

import {Route, sequelize} from "../pg.db"
import {RouteDto} from "../../util/interface.utility";

export class RouteRepository {
    constructor() {
    }

    async findRoute(whereCondition: Record<string, any>): Promise<RouteDto | null> {

        const route: Route | null = await Route.findOne(whereCondition);

        return route?.toJSON() as RouteDto ?? null;
    }

    async findRouteByPK(routeId: number, options: Record<string, any> = {}): Promise<RouteDto | null> {
        const route: Route | null = await Route.findByPk(routeId, options);
        return route?.toJSON() as RouteDto ?? null;
    }

    async findRoutes(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<RouteDto>> {
        const routeList: Array<Route> = await Route.findAll(whereConditionPaginatedDtod);
        return routeList.map(route => route.toJSON());
    }

    async deleteRoute(destroyCondition: Record<string, any>): Promise<number> {
        return await Route.destroy(destroyCondition)
    }

    async countRoutes(whereCondition: Record<string, any>): Promise<number> {
        return await Route.count(whereCondition);
    }

    async updateRoute(routeToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction | null = null): Promise<void> {
        await Route.update(routeToUpdate, {where: whereCondition, ...(transaction && {transaction})});
    }

    async batchImportRoutes(routeBatchData: Array<Record<string, any>>, transaction: Transaction | null = null): Promise<Map<string, Record<string, any>>> {
        if (!routeBatchData?.length) {
            return new Map();
        }
        if (!transaction) {
            transaction = await sequelize.transaction();
        }
        try {
            const createdRouteIds: Array<any> = await Route.bulkCreate(routeBatchData, {
                // validate: true, fields: ["originNode", "destinationNode", "departureTime", "capacity", "maxWait", "status", "driverId", "drouteDbmTag", "drouteName", "departureFlexibility", "fixedRoute"],
                transaction,
                returning: ["id", "routeId", "accountId"]
            });
            await transaction.commit();
            // return createdRouteIds.map(route => {
            //     return {routeId: route.routeId, id: route.id, accountId: route.accountId};
            // });
            return new Map(
                createdRouteIds.map(route => [
                    route.routeId,
                    {
                        id: route.id,
                        accountId: route.accountId
                    }
                ])
            );
        } catch (error: any) {
            await transaction.rollback();
            return new Map();
        }
    }

    async createRoute(routeData: Record<string, any>, options: Record<string, any> = {}): Promise<RouteDto> {
        const createdRoute: Route | null = await Route.create(routeData, options);
        return createdRoute?.toJSON() as RouteDto ?? null;
    }

    async batchUpsertRoutes(
        routesBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
        conflictAttributes: string[] = [], updateAttributes: string[] = [],
        returnAttributes: string[] = [], transaction: Transaction | null = null
    ): Promise<Map<string, Record<string, any>>> {
        if (!routesBatchData.length) return new Map();

        let createdRoutes: Array<any> = [];

        //   try {

        if (isUpsert) {
            if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
                throw new Error("conflictAttributes must be specified for upsert.");
            }

            createdRoutes = await Route.bulkCreate(routesBatchData, {
                ...(transaction ? {transaction} : {}),
                updateOnDuplicate: updateAttributes,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true

            });
        } else {
            // Perform bulk create with duplicate ignoring
            createdRoutes = await Route.bulkCreate(routesBatchData, {
                ...(transaction ? {transaction} : {}),
                ignoreDuplicates: true,
                conflictAttributes: conflictAttributes,
                returning: returnAttributes.length ? returnAttributes : true
            });
        }

        return new Map(
            createdRoutes.map(createdRoute => [
                createdRoute.routeId,
                {
                    id: createdRoute.id,
                    accountId: createdRoute.accountId
                }
            ])
        );
    }

}