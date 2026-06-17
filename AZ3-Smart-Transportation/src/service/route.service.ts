import dotenv from "dotenv";
import {Op} from "sequelize";
import {RouteRepository} from "../database_configuration/repository/route.repository";
import {CustomError, RouteDto, TripDto} from "../util/interface.utility";
import ProcessSocket from "../util/socketProcess.utility";
import {TripRepository} from "../database_configuration/repository/trip.repository";
import {CalendarServiceRepository} from "../database_configuration/repository/calendarService.repository";
import {ShapeRepository} from "../database_configuration/repository/shape.repository";
import {neo4jDriver} from "../database_configuration/neo4j.db";

dotenv.config({quiet: true});

export class RouteService {
    private routeRepository: RouteRepository;
    private tripRepository: TripRepository;
    private calendarServiceRepository: CalendarServiceRepository;
    private shapeRepository: ShapeRepository;

    constructor() {
        this.routeRepository = new RouteRepository();
        this.tripRepository = new TripRepository();
        this.calendarServiceRepository = new CalendarServiceRepository();
        this.shapeRepository = new ShapeRepository();
    }

    async listRoutes(
        pageNumber: number,
        _sessionToken: string,
        agencyIds: string | undefined,
        listOutOfServiceRoutes: boolean,
        routeSearchId: string | undefined,
        patronAccountId?: string | undefined
    ): Promise<Record<string, any>> {
        // Build agency filter condition only if agencyIds are provided
        const agencyFilter = agencyIds?.split(",").filter(id => id.length > 0);
        const parsedAz3RouteId = routeSearchId ? parseInt(routeSearchId, 10) : NaN;
        const routeList: RouteDto[] = await this.routeRepository.findRoutes({
            where: {
                ...((agencyFilter && agencyFilter.length > 0) && {
                    "$routeAccount.agency_account_id$": {
                        [Op.in]: agencyFilter
                    }
                }),
                ...(patronAccountId && {
                    "$routeAccount.patron_account_id$": patronAccountId
                }),
                ...(listOutOfServiceRoutes && {isOutOfService: listOutOfServiceRoutes}),
                ...(routeSearchId && {
                    [Op.or]: [
                        {routeId: {[Op.iLike]: `%${routeSearchId.trim()}%`}},
                        ...(Number.isNaN(parsedAz3RouteId) ? [] : [{id: parsedAz3RouteId}]),
                    ]
                })
            },
            attributes: {exclude: ["routeTemplateId", "originNodeId", "destinationNodeId"]},
            include: [
                {
                    association: "routeAccount",
                    attributes: ["agencyAccountId", "patronAccountId"],
                    required: true,
                    // ...((agencyFilter && agencyFilter.length > 0) && {
                    //     where: {
                    //         [Op.or]: agencyFilter.map(id => ({
                    //             agencyAccountId: id
                    //         }))
                    //     }
                    // }),
                    include: [
                        {
                            association: "agencyAccount",
                            attributes: ["agencyLogo"],
                        }
                    ]
                },
            ],
            order: [["id", "ASC"]],
            limit: 10,
            offset: (pageNumber - 1) * 10,
        });

        if (routeList.length < 1) {
            throw new CustomError("No Route Found", 404);
        }

        return {status: 200, data: {routes: routeList}};
    }

    async toggleRouteServiceStatus(az3RouteId: number): Promise<Record<string, any>> {

        if (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")) {
            throw new CustomError("Can't toggle status while sync graph process is already running", 422);
        }

        const route: RouteDto | null = await this.routeRepository.findRouteByPK(az3RouteId, {attributes: ["id", "isOutOfService"]});

        if (!route) {
            throw new CustomError("No Route Found", 404);
        }

        await this.routeRepository.updateRoute({
            isOutOfService: !route.isOutOfService
        }, {
            id: az3RouteId
        });

        return {status: 200, data: {message: "Route Status changed"}};
    }

    async deleteRouteById(routeId: number): Promise<Record<string, any>> {
        // Fetch unique calendarServiceId and shapeId from trips before deleting route
        const trips: Pick<TripDto, 'serviceId' | 'shapeId' | 'id'>[] = await this.tripRepository.findTrips({
            where: {routeId},
            attributes: ['serviceId', 'shapeId', "id"],
            distinct: true // Ensure unique results
        });

        // Delete the route (trips are automatically deleted due to cascade)
        const deletedCount = await this.routeRepository.deleteRoute({
            where: {id: routeId}
        });

        if (!deletedCount) {
            return {status: 404, data: {message: 'Route not found'}};
        }

        // Extract unique IDs for batch deletion
        const calendarServiceIds = [...new Set(trips.map(trip => trip.serviceId).filter(id => id !== null))];
        const shapeIds = [...new Set(trips.map(trip => trip.shapeId).filter(id => id !== null))];

        // Delete related entities only if they exist
        if (calendarServiceIds.length > 0) {
            await this.calendarServiceRepository.deleteCalendarService({
                where: {serviceId: calendarServiceIds}
            });
        }

        if (shapeIds.length > 0) {
            await this.shapeRepository.deleteShape({
                where: {id: shapeIds}
            });
        }

        const session = neo4jDriver.session({database: 'neo4j'});
        try {
            // Delete all DRIVE relationships for this route's trips
            await session.run(
                `MATCH ()-[r:DRIVE {route_id: toInteger($routeId)}]->()
                 DELETE r`,
                {routeId}
            );
        } finally {
            await session.close();
        }
        return {status: 200, data: {message: 'Route deleted successfully'}};
    }

    async getRoutePageCount(
        patronAccountId: string | undefined, agencyIds: string | undefined,
        listOutOfServiceRoutes: boolean,
        routeSearchId: string | undefined,
    ): Promise<Record<string, any>> {
        let routesCount: number;

        const agencyFilter = agencyIds?.split(',').filter(id => id.length > 0);
        const parsedAz3RouteId = routeSearchId ? parseInt(routeSearchId, 10) : NaN;

        routesCount = await this.routeRepository.countRoutes({
            where: {
                ...(agencyFilter && agencyFilter.length > 0 && {
                        "$routeAccount.agency_account_id$": {
                            [Op.in]: agencyFilter
                        }
                    }
                ),
                ...(listOutOfServiceRoutes && {isOutOfService: listOutOfServiceRoutes}),
                ...(patronAccountId && {
                    "$routeAccount.patron_account_id$": patronAccountId
                }),
                ...(routeSearchId && {
                    [Op.or]: [
                        {routeId: {[Op.iLike]: `%${routeSearchId.trim()}%`}},
                        ...(Number.isNaN(parsedAz3RouteId) ? [] : [{id: parsedAz3RouteId}]),
                    ]
                }),
            },
            include: [
                {
                    association: "routeAccount",
                    attributes: ["agencyAccountId", "patronAccountId"],
                    required: true
                },
            ],
        });

        return {status: 200, data: {routesCount: routesCount}};
    }
}