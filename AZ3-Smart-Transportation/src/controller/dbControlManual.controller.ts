import {CustomError} from "../util/interface.utility";
import {DBControlManualService} from "../service/dbControlManual.service";

export class DBControlManualController {

    private dbControlManualService: DBControlManualService;

    constructor() {
        this.dbControlManualService = new DBControlManualService();
    }

    async getManual(manualType: string | undefined): Promise<any> {
        try {
            if (!manualType || !manualType.trim()) {
                return {status: 422, data: {message: "Invalid manual type"}};
            }

            return await this.dbControlManualService.getManual(manualType.trim());
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async saveManual(manualType: string | undefined, manualContent: unknown): Promise<any> {
        try {
            if (!manualType || !manualType.trim()) {
                return {status: 422, data: {message: "Invalid manual type"}};
            }

            if (manualContent === undefined || manualContent === null || typeof manualContent !== "string") {
                return {status: 422, data: {message: "Manual content must be a non-empty text"}};
            }

            // if (!manualContent.trim()) {
            //     return {status: 422, data: {message: "Manual content can not be empty"}};
            // }

            return await this.dbControlManualService.saveManual(manualType.trim(), manualContent.trim());
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }
}


