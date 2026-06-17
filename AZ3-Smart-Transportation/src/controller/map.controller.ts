import {CustomError} from "../util/interface.utility"
import {MapService} from "../service/map.service";


export class MapController {

    private mapService: MapService;

    constructor() {
        this.mapService = new MapService();
    }


    async displayNodesInAreaOfInterest(
        upperLeftCorner: string, lowerLeftCorner: string, upperRightCorner: string,
        lowerRightCorner: string, agenciesFilterListStr: string | undefined,
        nodeTypeFilterListStr: string | undefined,
        excludeTripLessNodes: boolean,
        showHubNodes: boolean, excludeParentAgencyNodes: boolean
    ): Promise<any> {
        if (!upperLeftCorner.trim() || !lowerLeftCorner.trim() || !upperRightCorner.trim() || !lowerRightCorner.trim()) {
            return {status: 200, data: {message: "Invalid data"}}
        }

        try {
            return await this.mapService.displayNodesInAreaOfInterest(
                upperLeftCorner
                    // "-122.43592053427965,37.75334564566983"
                    .split(",").map(coordinate => parseFloat(coordinate)),
                lowerLeftCorner
                    // "-122.26060214596265,37.871983645668784"
                    .split(",").map(coordinate => parseFloat(coordinate)),
                upperRightCorner
                    // "-122.43623230205395,37.75334935700704"
                    .split(",").map(coordinate => parseFloat(coordinate)),
                lowerRightCorner
                    // "-122.26091441511137,37.871987357006965"
                    .split(",").map(coordinate => parseFloat(coordinate)),
                !agenciesFilterListStr ? "" : agenciesFilterListStr, !nodeTypeFilterListStr ? "" : nodeTypeFilterListStr,
                excludeTripLessNodes,
                showHubNodes, excludeParentAgencyNodes
            );
        } catch (error: any) {
            // console.log(error)
            if (error instanceof CustomError) {
                return {status: 200, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async displayNodesInRadius(
        currentLatitude: number, currentLongitude: number,
        agenciesFilterListStr: string | undefined, requiredRadiusDistance: number
    ): Promise<any> {
        if (!currentLatitude || !currentLongitude || !requiredRadiusDistance) {
            return {status: 200, data: {message: "Invalid data"}}
        }

        try {
            return await this.mapService.displayNodesInRadius(
                currentLatitude, currentLongitude,
                !agenciesFilterListStr ? "" : agenciesFilterListStr, requiredRadiusDistance
            );
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: 200, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async calculateDistanceBetweenNodes(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number): Promise<any> {
        try {
            return await this.mapService.calculateDistanceBetweenNodes(latitudeA, longitudeA, latitudeB, longitudeB);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: 200, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async mergeSystemNodes(sourceNodeId: string, targetNodeId: string): Promise<any> {
        try {
            return await this.mapService.mergeSystemNodes(sourceNodeId, targetNodeId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: 200, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    // async displayMapRouteWithIntermediateNodesBetweenPoints(originPoint: string | undefined, destinationPoint: string | undefined, sessionToken: string | undefined): Promise<any> {
    //     if (!originPoint?.trim() || !destinationPoint?.trim() || !sessionToken) {
    //         return { status: 422, data: { message: "Invalid data" } };
    //     }
    //     try {
    //         return await this.mapService.displayMapRouteWithIntermediateNodesBetweenPoints({ longitude: parseFloat(originPoint.split(",")[0]), latitude: parseFloat(originPoint.split(",")[1]) }, { longitude: parseFloat(destinationPoint.split(",")[0]), latitude: parseFloat(destinationPoint.split(",")[1]) }, sessionToken);
    //     } catch (error: any) {

    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async getWaypointDistance(sessionToken?: string | undefined): Promise<any> {
    //     if (!sessionToken || sessionToken.length == 0) {
    //         return { status: 422, data: { message: "Invalid Data" } };
    //     }
    //     try {
    //         return await this.mapService.getWaypointDistance(sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async setWaypointDistance(waypointDistance: number, sessionToken?: string | undefined): Promise<any> {
    //     if (!sessionToken || sessionToken.length == 0 || !waypointDistance) {
    //         return { status: 422, data: { message: "Invalid Data" } };
    //     }
    //     try {
    //         return await this.mapService.setWaypointDistance(waypointDistance, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async displayMapNearestNode(longitude: number, latitude: number): Promise<any> {
    //     if (!longitude || !latitude || (latitude <= -90 && latitude >= 90) || (longitude <= -180 && longitude >= 180)) {
    //         return { status: 422, data: { message: "Invalid coordinates" } };
    //     }
    //     try {
    //         return await this.mapService.displayMapNearestNode({ longitude: longitude, latitude: latitude } as CoordinateDto);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async display511StopsPlatforms(descriptionFilterListStr: string | undefined, distance: number): Promise<any> {

    //     try {
    //         return await this.mapService.display511StopsPlatforms(!descriptionFilterListStr ? "" : descriptionFilterListStr, distance);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: 200, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async display511Stations(descriptionFilterListStr: string | undefined, distance: number): Promise<any> {

    //     try {
    //         return await this.mapService.display511Stations(!descriptionFilterListStr ? "" : descriptionFilterListStr, distance);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: 200, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

}