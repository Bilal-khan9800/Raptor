import {Coordinate, CustomError, FlexRouteRequestBody, SearchType, TripOption} from "../util/interface.utility";
import {TripService} from "../service/trip.service";

//import {isValidNumber} from "../util/helper.utility";


export class TripController {

    private tripService: TripService;

    constructor() {
        this.tripService = new TripService();
    }

    async listTrips(pageNumber: number, _sessionToken: string, routeId: number | undefined, getCurrentTrips: number, agencyTripId: string | undefined, agencyNodeId: number | undefined): Promise<any> {
        if (agencyTripId && !/^[a-zA-Z0-9_-]+$/.test(agencyTripId)) {
            return {status: 422, data: {message: "Invalid data"}};
        }
        try {
            return await this.tripService.listTrips(pageNumber, _sessionToken, routeId, getCurrentTrips, agencyTripId, agencyNodeId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async findMatchingTrips(
        originCoordinates: Coordinate, auxiliaryOriginCoordinates: Coordinate,
        destinationCoordinates: Coordinate, auxiliaryDestinationCoordinates: Coordinate,
        originAddress: string, destinationAddress: string, auxiliaryOriginAddress: string | null, auxiliaryDestinationAddress: string | null,
        originNodeId: number | null, destinationNodeId: number | null, auxiliaryOriginNodeId: number | null, auxiliaryDestinationNodeId: number | null,
        // originCoordinates: number, originLongitude: number, destinationLatitude: number,
        // destinationLongitude: number,
        departureTime: string, departureFlexibility: number,
        // riderOriginAddress: string, riderDestinationAddress: string,
        sessionToken: string | undefined, requestType: string, searchDepth: string,
        originSearchBasis: SearchType = 0,
        destinationSearchBasis: SearchType = 0,
        originAgencyNodeId: string | null = null,
        destinationAgencyNodeId: string | null = null
        // originNodeId: number | undefined, destinationNodeId: number | undefined
    ): Promise<any> {
        try {
            if (
                !departureTime
                // ||
                // DateTime.fromISO(departureTime, {zone: "America/Los_Angeles"}).startOf("minute") <
                // DateTime.now().setZone("America/Los_Angeles").startOf("minute").minus({minutes: 1})
            ) {
                return {status: 422, data: {message: "Invalid data"}};
            }

            return await this.tripService.findMatchingTrips(
                originCoordinates, auxiliaryOriginCoordinates, destinationCoordinates, auxiliaryDestinationCoordinates,
                originAddress, auxiliaryOriginAddress, destinationAddress, auxiliaryDestinationAddress,
                originNodeId, auxiliaryOriginNodeId, destinationNodeId, auxiliaryDestinationNodeId,
                departureTime, departureFlexibility, sessionToken, requestType, searchDepth || 'PP',
                originSearchBasis,
                destinationSearchBasis,
                originAgencyNodeId,
                destinationAgencyNodeId
                // riderOriginAddress, riderDestinationAddress, originNodeId, destinationNodeId
            );
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async generateDriverFlexRoute(
        dto: FlexRouteRequestBody
    ): Promise<any> {
        try {
            // Numeric/shape validation and date range checks are handled in middleware; controller focuses on minimal business validation if needed
            if (
                !dto ||
                !dto.startDepartureTime
            ) {
                return {status: 422, data: {message: "Invalid data"}};
            }

            return await this.tripService.generateDriverFlexRoute(dto);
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
    //         return await this.tripService.listRoutesByDriverId(driverId, pageNumber);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async deleteRouteById(routeId: number): Promise<any> {
    //     try {
    //         return await this.tripService.deleteRouteById(routeId);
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
    //         return await this.tripService.batchImportRoutes(fileToImport, accountId, sessionToken, isCsvResourceId);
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
    //         return await this.tripService.transitImportRoutes(fileToImport, scheduledWeekdays!, scheduledStartDate!, scheduledEndDate!, accountId, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async getRouteDistinctTagList(): Promise<any> {
    //     try {
    //         return await this.tripService.getRouteDistinctTagList();
    //     } catch (error: any) {

    //     }
    // }

    // async deleteRouteByTags(tagListStr: string | undefined): Promise<any> {
    //     if (!tagListStr) {
    //         return {status: 400, data: {message: "Invalid tag list"}}
    //     }
    //     try {
    //         return await this.tripService.deleteRouteByTags(tagListStr);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    async getOptionOsrmTrip(routeOptions: TripOption): Promise<any> {
        try {
            return await this.tripService.getOptionOsrmTrip(routeOptions);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getTripPageCount(
        routeId: number | undefined, getCurrentTrips: number,
        agencyTripId: string | undefined, agencyNodeId: number | undefined
    ): Promise<any> {
        if (agencyTripId && !/^[a-zA-Z0-9_-]+$/.test(agencyTripId)) {
            return {status: 422, data: {message: "Invalid data"}};
        }
        try {
            return await this.tripService.getTripPageCount(routeId, getCurrentTrips, agencyTripId, agencyNodeId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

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
    //         return await this.tripService.deleteRoutesByFilters(filterFormData, driverId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    async listLogFileNames(
        // fileGroupName: string, fileMimeType: string
    ): Promise<any> {
        // if (!fileGroupName || !fileMimeType) {
        //     return {status: 422, data: {message: "Invalid file group name or mime type"}};
        // }
        try {
            return await this.tripService.listLogFileNames(
                // fileGroupName, fileMimeType
            );
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteLogByName(fileName: string | undefined): Promise<any> {
        if (!fileName) {
            return {status: 422, data: {message: "Invalid file name"}};
        }
        try {
            return await this.tripService.deleteLogByName(fileName);

        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async downloadLogFiles(fileName: string | undefined
                           // , fileGroupName: string, fileMimeType: string
    ): Promise<any> {
        if (!fileName
            // || !fileGroupName || !fileMimeType
        ) {
            return {status: 422, data: {message: "Invalid file name or file group name"}};
        }
        try {
            return await this.tripService.downloadLogFiles(fileName
                // , fileGroupName, fileMimeType
            );
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: "Unable to download file"}};

            }
        }
    }

    // async displayRoutesAtNodeBetweenTimeFrame(nodeId: number, departureDateTimeWindow: string | undefined, departureFlexibility: number, isPartial: number = 0, timeLimit: number, sessionToken: string | undefined): Promise<any> {

    //     if (!nodeId || !departureDateTimeWindow || !departureFlexibility
    //     ) {
    //         return {status: 422, data: {message: "Invalid data"}};
    //     }
    //     try {
    //         return await this.tripService.displayRoutesAtNodeBetweenTimeFrame(nodeId, departureDateTimeWindow, departureFlexibility, isPartial, timeLimit, sessionToken!);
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
    //         return await this.tripService.displayRouteById(routeId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async findMatchingRoutes(originLatitude: number, originLongitude: number, destinationLatitude: number, destinationLongitude: number, departureTime: string, departureFlexibility: number, riderOriginAddress: string, riderDestinationAddress: string, sessionToken: string | undefined, requestType: string, rrouteId: number | undefined): Promise<any> {
    //     try {
    //         return await this.tripService.findMatchingRoutes(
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

    async scheduleSelectedTrip(tripOption: TripOption, riderOriginAddress: string, riderDestinationAddress: string,
                               patronId: number, sessionToken: string,
                               riderOriginNode: number | null = null,
                               riderDestinationNode: number | null = null,
                               originSearchBasis: SearchType | string | number | null = null,
                               destinationSearchBasis: SearchType | string | number | null = null
    ): Promise<any> {
        if (!patronId) {
            return {status: 422, data: {message: "Invalid patron id"}};
        }
        try {
            return await this.tripService.scheduleSelectedTrip(tripOption, riderOriginAddress,
                riderDestinationAddress,
                patronId, sessionToken,
                riderOriginNode, riderDestinationNode,
                originSearchBasis,
                destinationSearchBasis
            );
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }

    // async cancelScheduledRoute(riderRouteId: number): Promise<any> {
    //     try {
    //         return await this.tripService.cancelScheduledRoute(riderRouteId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async cancelRequestedRoute(riderRouteId: number): Promise<any> {
    //     try {
    //         return await this.tripService.cancelRequestedRoute(riderRouteId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async getOptionOsrmRoute(routeOptions: TripOption): Promise<any> {
    //     try {
    //         return await this.tripService.getOptionOsrmRoute(routeOptions);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async getOptionOsrmRouteList(routeList: Array<number>): Promise<any> {
    //     try {
    //         return await this.tripService.getOptionOsrmRouteList(routeList);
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
    //         return await this.tripService.calculateCapacityAnalytics(startDateTimeRange, endDateTimeRange);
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
    //         return await this.tripService.getRidersScheduledOnNode(nodeId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async requestedRouteOptionDetail(TripOption: TripOption, sessionToken: string): Promise<any> {
    //     try {
    //         return await this.tripService.requestedRouteOptionDetail(TripOption, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    async patronHasFlexTrips(sessionToken: string | undefined): Promise<any> {
        if (!sessionToken) {
            return {status: 403, data: {message: "Invalid session"}};
        }
        try {
            return await this.tripService.patronHasFlexTrips(sessionToken);
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }

}