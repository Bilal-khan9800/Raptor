import {CustomError} from "../util/interface.utility";
import {CalendarService} from "../service/calenderService.service";


export class CalendarServiceController {

    private calendarService: CalendarService;

    constructor() {
        this.calendarService = new CalendarService();
    }

    async listCalendarServiceDates(serviceId: number | undefined): Promise<any> {
        try {
            return await this.calendarService.listCalendarServiceDates(serviceId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    // async test(): Promise<any> {
    //     let res: RouteAssociatedNodeDto | null = await new RouteRepository().findRoute({
    //         where: {
    //             routeId: 17006,
    //         },
    //         include: [
    //             {association: "originNode"},
    //             {association: "destinationNode"},
    //             {
    //                 association: "routeNodes",
    //                 required: true,
    //                 include: [{association: "routeNode"}],
    //             },
    //         ],
    //         order: [["routeNodes", "rank", "ASC"]],
    //     });
    //
    //     res = await retimeRoute(res!, 5)
    //
    //     res = await retimeRoute(res!, 7)
    //
    //     res = await retimeRoute(res!, 2)
    //
    //
    //     return {status: 200, data: {route: res}};
    // }

    // async listRoutesByDriverId(driverId: number, pageNumber: number): Promise<any> {
    //     if (!driverId) {
    //         return { status: 422, data: { message: "Invalid data" } };
    //     }
    //     try {
    //         return await this.calendarService.listRoutesByDriverId(driverId, pageNumber);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async deleteRouteById(routeId: number): Promise<any> {
    //     try {
    //         return await this.calendarService.deleteRouteById(routeId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async batchImportRoutes(fileToImport: Express.Multer.File, accountId: number | undefined, sessionToken: string, isCsvResourceId: string): Promise<any> {
    //     if (!fileToImport) {
    //         return {status: 400, data: {message: "No file uploaded for batch import"}}
    //     }
    //     if (!(["text/csv", "application/vnd.ms-excel"].includes(fileToImport.mimetype))) {
    //         return {status: 422, data: {message: "Unsupported file type"}}
    //     }
    //     try {
    //         return await this.calendarService.batchImportRoutes(fileToImport, accountId, sessionToken, isCsvResourceId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async transitImportRoutes(fileToImport: Express.Multer.File, scheduledWeekdays: string | undefined, scheduledStartDate: string | undefined, scheduledEndDate: string | undefined, accountId: number | undefined, sessionToken: string): Promise<any> {
    //     if (!scheduledWeekdays && (!scheduledStartDate && !scheduledEndDate)) {
    //         return {status: 422, data: {message: "Invalid data"}}
    //     }
    //     if (!fileToImport) {
    //         return {status: 400, data: {message: "No file uploaded for batch import"}}
    //     }
    //     if (!(["text/csv", "application/vnd.ms-excel"].includes(fileToImport.mimetype))) {
    //         return {status: 422, data: {message: "Unsupported file type"}}
    //     }
    //     try {
    //         return await this.calendarService.transitImportRoutes(fileToImport, scheduledWeekdays!, scheduledStartDate!, scheduledEndDate!, accountId, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async getRouteDistinctTagList(): Promise<any> {
    //     try {
    //         return await this.calendarService.getRouteDistinctTagList();
    //     } catch (error: any) {

    //     }
    // }

    // async deleteRouteByTags(tagListStr: string | undefined): Promise<any> {
    //     if (!tagListStr) {
    //         return {status: 400, data: {message: "Invalid tag list"}}
    //     }
    //     try {
    //         return await this.calendarService.deleteRouteByTags(tagListStr);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async getTripPageCount(): Promise<any> {
    //     try {
    //         return await this.calendarService.getTripPageCount();
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async deleteRoutesByFilters(filterFormData: FilterForm, driverId: number): Promise<any> {

    //     const requiredFilters: (keyof FilterForm)[] = ["status", "fixedRoute", "maxWait", "capacity", "departureTime",];
    //     const missingFilters: (keyof FilterForm)[] = requiredFilters.filter((prop) => !(prop in filterFormData));
    //     if (missingFilters.length > 0) {
    //         return { status: 422, data: { message: "Invalid Data: Missing filters" } };
    //     }

    //     const requiredDepartureTimeProps: (keyof FilterForm["departureTime"])[] = ["start", "end"];
    //     const missingDepartureTimeProps: (keyof FilterForm["departureTime"])[] = requiredDepartureTimeProps.filter((prop) => !(prop in filterFormData.departureTime));
    //     if (missingDepartureTimeProps.length > 0) {
    //         return { status: 422, data: { message: "Invalid Data: Missing departureTime properties" } };
    //     }
    //     try {
    //         return await this.calendarService.deleteRoutesByFilters(filterFormData, driverId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async listLogFileNames(fileGroupName: string, fileMimeType: string): Promise<any> {
    //     if (!fileGroupName || !fileMimeType) {
    //         return {status: 422, data: {message: "Invalid file group name or mime type"}};
    //     }
    //     try {
    //         return await this.calendarService.listLogFileNames(fileGroupName, fileMimeType);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async deleteLogByName(fileName: string | undefined): Promise<any> {
    //     if (!fileName) {
    //         return {status: 422, data: {message: "Invalid file name"}};
    //     }
    //     try {
    //         return await this.calendarService.deleteLogByName(fileName);

    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async downloadLogFiles(fileName: string | undefined, fileGroupName: string, fileMimeType: string): Promise<any> {
    //     if (!fileName || !fileGroupName || !fileMimeType) {
    //         return {status: 422, data: {message: "Invalid file name or file group name"}};
    //     }
    //     try {
    //         return await this.calendarService.downloadLogFiles(fileName!, fileGroupName, fileMimeType);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};

    //         }
    //     }
    // }

    // async displayRoutesAtNodeBetweenTimeFrame(nodeId: number, departureDateTimeWindow: string | undefined, departureFlexibility: number, isPartial: number = 0, timeLimit: number, sessionToken: string | undefined): Promise<any> {

    //     if (!nodeId || !departureDateTimeWindow || !departureFlexibility
    //     ) {
    //         return {status: 422, data: {message: "Invalid data"}};
    //     }
    //     try {
    //         return await this.calendarService.displayRoutesAtNodeBetweenTimeFrame(nodeId, departureDateTimeWindow, departureFlexibility, isPartial, timeLimit, sessionToken!);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async displayRouteById(routeId: number): Promise<any> {
    //     if (!routeId) {
    //         return {status: 422, data: {message: "Invalid data"}};
    //     }
    //     try {
    //         return await this.calendarService.displayRouteById(routeId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async findMatchingRoutes(originLatitude: number, originLongitude: number, destinationLatitude: number, destinationLongitude: number, departureTime: string, departureFlexibility: number, riderOriginAddress: string, riderDestinationAddress: string, sessionToken: string | undefined, requestType: string, rrouteId: number | undefined): Promise<any> {
    //     try {
    //         return await this.calendarService.findMatchingRoutes(
    //             {latitude: originLatitude, longitude: originLongitude},
    //             {latitude: destinationLatitude, longitude: destinationLongitude},
    //             departureTime, departureFlexibility, sessionToken, requestType, riderOriginAddress, riderDestinationAddress,
    //             true, rrouteId
    //         );
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async scheduleSelectedRoute(routeOptions: TripOption, searchMeta: SearchMeta | undefined, sessionToken: string | undefined): Promise<any> {
    //     // Make a single transaction.
    //     // In case of any error, revert all changes.
    //     const transaction: Transaction = await sequelize.transaction();

    //     try {
    //         return await this.calendarService.scheduleSelectedRoute(routeOptions, searchMeta, sessionToken, transaction);
    //     } catch (error: any) {
    //         await transaction.rollback();
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async cancelScheduledRoute(riderRouteId: number): Promise<any> {
    //     try {
    //         return await this.calendarService.cancelScheduledRoute(riderRouteId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async cancelRequestedRoute(riderRouteId: number): Promise<any> {
    //     try {
    //         return await this.calendarService.cancelRequestedRoute(riderRouteId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async getOptionOsrmRoute(routeOptions: TripOption): Promise<any> {
    //     try {
    //         return await this.calendarService.getOptionOsrmRoute(routeOptions);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async getOptionOsrmRouteList(routeList: Array<number>): Promise<any> {
    //     try {
    //         return await this.calendarService.getOptionOsrmRouteList(routeList);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async calculateCapacityAnalytics(startDateTimeRange: string | null, endDateTimeRange: string | null): Promise<any> {
    //     try {
    //         if (!startDateTimeRange || !endDateTimeRange) {
    //             throw new CustomError("Invalid date time range", 400)
    //         }
    //         return await this.calendarService.calculateCapacityAnalytics(startDateTimeRange, endDateTimeRange);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async getRidersScheduledOnNode(nodeId: number | undefined): Promise<any> {
    //     try {
    //         if (!nodeId) {
    //             throw new CustomError("Invalid data", 400)
    //         }
    //         return await this.calendarService.getRidersScheduledOnNode(nodeId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async requestedRouteOptionDetail(TripOption: TripOption, sessionToken: string): Promise<any> {
    //     try {
    //         return await this.calendarService.requestedRouteOptionDetail(TripOption, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }
}