import {CustomError} from "../util/interface.utility";
import {TripNodeService} from "../service/tripNode.service";
// import { Transaction } from "sequelize";
// import { sequelize } from "../database_configuration/db.config";

export class TripNodeController {

    private tripNodeService: TripNodeService;

    constructor() {
        this.tripNodeService = new TripNodeService();
    }

    async getTripNodes(tripId: number, showSystemNodes: boolean, showAgencyNodes: boolean): Promise<any> {
        try {
            return await this.tripNodeService.getTripNodes(tripId, showSystemNodes, showAgencyNodes);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    // async listTripNodes(_tagListStr: string | undefined, pageNumber: number, _sessionToken: string): Promise<any> {
    //     try {
    //         return await this.tripNodeService.listTripNodes(_tagListStr, pageNumber, _sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    // async getTripNodePageCount(): Promise<any> {
    //     try {
    //         return await this.tripNodeService.getTripNodePageCount();
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
}