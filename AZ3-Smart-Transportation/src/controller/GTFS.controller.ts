import {DBSummaryService} from "../service/dbsummary.service";
import {CustomError} from "../util/interface.utility";

export class GTFSController {

    private dbSummaryService: DBSummaryService;

    constructor() {
        this.dbSummaryService = new DBSummaryService();
    }

    async clearDatabase(): Promise<any> {
        try {
            return await this.dbSummaryService.clearDatabase();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async initializeDatabase(agenciesList: string, sessionToken: string): Promise<any> {
        try {
            return await this.dbSummaryService.initializeDatabase(agenciesList, sessionToken);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async manualSyncGTFSDatabase(fileToImport: Express.Multer.File): Promise<any> {
        if (!fileToImport) {
            return {status: 400, data: {message: "No file uploaded for batch import"}}
        }
        if (!["application/zip", "application/x-zip-compressed", "multipart/x-zip", "application/x-compressed",].includes(fileToImport.mimetype)) {
            return {status: 422, data: {message: "Unsupported file type"}};
        }
        try {
            return await this.dbSummaryService.manualSyncGTFSDatabase(fileToImport);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async syncGraphDatabase(): Promise<any> {
        try {
            return await this.dbSummaryService.syncGraphDatabase();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

}