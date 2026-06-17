import {CustomError} from "../util/interface.utility"
import {TripActivityService} from "../service/tripActivity.service";


export class TripActivityController {

    private tripActivityService: TripActivityService;

    constructor() {
        this.tripActivityService = new TripActivityService();
    }


    async getScheduledTrips(sessionToken: string): Promise<any> {
        try {
            // console.log("[TripActivityController] getScheduledTrips", {
            //     hasSessionToken: Boolean(sessionToken),
            //     sessionTokenPreview: sessionToken ? `${sessionToken.slice(0, 12)}...` : null,
            // });
            return await this.tripActivityService.getScheduledTrips(sessionToken);
        } catch (error: any) {
            // console.log(error)
            if (error instanceof CustomError) {
                return {status: 200, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getScheduledTripDetails(sessionToken: string, riderTripId: number): Promise<any> {
        if (!riderTripId) {
            throw new CustomError("Invalid trip", 400);
        }
        try {
            // console.log("[TripActivityController] getScheduledTripDetails", {
            //     hasSessionToken: Boolean(sessionToken),
            //     sessionTokenPreview: sessionToken ? `${sessionToken.slice(0, 12)}...` : null,
            //     riderTripId,
            // });
            return await this.tripActivityService.getScheduledTripDetails(sessionToken, riderTripId);
        } catch (error: any) {
            // console.error("[TripActivityController] getScheduledTripDetails:error", {
            //     riderTripId,
            //     message: error?.message,
            //     stack: error?.stack,
            // });
            if (error instanceof CustomError) {
                return {status: 200, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }


    async getInProgressTrips(sessionToken: string): Promise<any> {
        try {
            // console.log("[TripActivityController] getInProgressTrips", {
            //     hasSessionToken: Boolean(sessionToken),
            //     sessionTokenPreview: sessionToken ? `${sessionToken.slice(0, 12)}...` : null,
            // });
            return await this.tripActivityService.getInProgressTrips(sessionToken);
        } catch (error: any) {
            // console.log(error)
            if (error instanceof CustomError) {
                return {status: 200, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getHistoryTrips(sessionToken: string): Promise<any> {
        try {
            // console.log("[TripActivityController] getHistoryTrips", {
            //     hasSessionToken: Boolean(sessionToken),
            //     sessionTokenPreview: sessionToken ? `${sessionToken.slice(0, 12)}...` : null,
            // });
            return await this.tripActivityService.getHistoryTrips(sessionToken);
        } catch (error: any) {
            // console.log(error)
            if (error instanceof CustomError) {
                return {status: 200, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteScheduledTrip(sessionToken: string, riderTripId: number): Promise<any> {
        if (!riderTripId) {
            throw new CustomError("Invalid trip ID", 400);
        }
        try {
            return await this.tripActivityService.deleteScheduledTrip(sessionToken, riderTripId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode || 400, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

}