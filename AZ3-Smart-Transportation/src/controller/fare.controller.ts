import {CustomError} from "../util/interface.utility"
import {FareService} from "../service/fare.service";
import {isValidFileHeader} from "../util/helper.utility";

export class FareController {

    private fareService: FareService;

    constructor() {
        this.fareService = new FareService();
    }

    async listRouteFares(routeId: number | undefined): Promise<any> {
        try {
            if (!routeId) {
                return {status: 422, data: {message: "Invalid route id"}};
            }
            return await this.fareService.listRouteFares(routeId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async listFareCategoryMappings(pageNumber: number | null): Promise<any> {
        try {
            // if (!pageNumber || pageNumber < 0) {
            //     return { status: 422, data: { message: "Invalid page number" } };
            // }
            return await this.fareService.listFareCategoryMappings(pageNumber);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getFareCategoryCount(): Promise<any> {
        try {
            return await this.fareService.getFareCategoryCount();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteFareCategoryMapping(patronMappingCategoryId: number): Promise<any> {

        try {
            return await this.fareService.deleteFareCategoryMapping(patronMappingCategoryId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async exportFareCategoryMapping(): Promise<any> {
        try {
            return await this.fareService.exportFareCategoryMapping();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async importFareCategoryMapping(fileToImport: Express.Multer.File): Promise<any> {
        try {
            if (!fileToImport) {
                return {
                    status: 400,
                    data: {message: "No file uploaded for batch import"}
                };
            }

            const expectedHeaders = [
                "GTFS Rider Category Id",
                "GTFS Rider Description",
                "Agency Account Id",
                "AZ3 Fare Rider Category"
            ];

            const isValid = isValidFileHeader(fileToImport.buffer, expectedHeaders);

            if (!isValid) {
                return {
                    status: 400,
                    data: {message: "Invalid CSV header. Please use the correct format: " + expectedHeaders.join(", ")}
                };
            }

            return await this.fareService.importFareCategoryMapping(fileToImport.buffer);

        } catch (error: any) {
            if (error instanceof CustomError) {
                return {
                    status: error.statusCode,
                    data: {message: error.message}
                };
            }
            return {
                status: 500,
                data: {message: error.message || "Unexpected error occurred"}
            };
        }
    }
}