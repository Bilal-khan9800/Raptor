import {CustomError} from "../util/interface.utility";
import {RouteService} from "../service/route.service";


export class RouteController {

    private routeService: RouteService;

    constructor() {
        this.routeService = new RouteService();
    }

    async listRoutes(
        pageNumber: number, _sessionToken: string, agencyIds: string | undefined,
        listOutOfServiceRoutes: boolean,
        routeSearchId: string | undefined,
        patronAccountId?: string | undefined): Promise<any> {
        if (routeSearchId && !/^[a-zA-Z0-9_-]+$/.test(routeSearchId)) {
            return {status: 422, data: {message: "Invalid data"}};
        }
        try {
            return await this.routeService.listRoutes(
                pageNumber,
                _sessionToken,
                agencyIds,
                listOutOfServiceRoutes,
                routeSearchId,
                patronAccountId,
            );
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async toggleRouteServiceStatus(az3RouteId: number | undefined): Promise<any> {
        try {
            if (az3RouteId === undefined) {
                throw new CustomError("Invalid route id", 400);
            }
            return await this.routeService.toggleRouteServiceStatus(az3RouteId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteRouteById(routeId: number | undefined): Promise<any> {
        try {
            if (routeId === undefined) {
                throw new CustomError("Invalid route id", 400);
            }
            return await this.routeService.deleteRouteById(routeId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getRoutePageCount(
        patronAccountId: string | undefined,
        agencyIds: string | undefined,
        listOutOfServiceRoutes: boolean,
        routeSearchId: string | undefined,
    ): Promise<any> {
        if (routeSearchId && !/^[a-zA-Z0-9_-]+$/.test(routeSearchId)) {
            return {status: 422, data: {message: "Invalid data"}};
        }
        try {
            return await this.routeService.getRoutePageCount(
                patronAccountId,
                agencyIds,
                listOutOfServiceRoutes,
                routeSearchId,
            );
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }
}