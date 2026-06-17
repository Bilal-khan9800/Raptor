import {CustomError} from "../util/interface.utility"
import {DBSummaryService} from "../service/dbsummary.service";


export class DBSummaryController {

    private dbSummaryService: DBSummaryService;

    constructor() {
        this.dbSummaryService = new DBSummaryService();
    }

    async listDBTableStatistics(): Promise<any> {
        try {
            return await this.dbSummaryService.listDBTableStatistics();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getOperationFreezeStatus(): Promise<any> {
        try {
            return await this.dbSummaryService.getOperationFreezeStatus();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async toggleFreezeStatus(): Promise<any> {
        try {
            return await this.dbSummaryService.toggleFreezeStatus();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async backupNodes(): Promise<any> {
        try {
            return await this.dbSummaryService.backupNodes();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async restoreNodes(fileToImport: Express.Multer.File): Promise<any> {
        if (!fileToImport) {
            return {status: 400, data: {message: "No file uploaded for batch import"}}
        }
        if (!(["application/json"].includes(fileToImport.mimetype))) {
            return {status: 422, data: {message: "Unsupported file type"}}
        }
        try {
            return await this.dbSummaryService.restoreNodes(fileToImport);
        } catch (error: any) {
            // console.log(error);
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    // async listAgencyLastUpdateDate(): Promise<any> {
    //     try {
    //         return await this.dbSummaryService.listAgencyLastUpdateDate();
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    async purgeTable(tableName: string): Promise<any> {
        if (!tableName || tableName === "") {
            return {status: 400, data: {message: "Invalid data"}};
        }
        if (["sessions", "users", "roles"].includes(tableName)) {
            return {status: 400, data: {message: "Can not purge primary tables"}};
        }
        try {
            return await this.dbSummaryService.purgeTable(tableName);
        } catch (error: any) {
            // console.log(error)
            return {status: 500, data: {message: error.message}};
        }
    }

    async purgeGraphDatabase(): Promise<any> {
        try {
            return await this.dbSummaryService.purgeGraphDatabase();
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }

    async getLogFilesName(): Promise<any> {
        try {
            return await this.dbSummaryService.getLogFilesName();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteLogFile(fileName: string): Promise<any> {
        try {
            return await this.dbSummaryService.deleteLogFile(fileName);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async downloadLogFile(fileName: string): Promise<any> {
        try {
            return await this.dbSummaryService.downloadLogFile(fileName);
        } catch (error: any) {
            // console.log(error)
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: "Unable to download file"}};
        }
    }

    // async getAgencyNames(): Promise<any> {
    //     try {
    //         return {status: 200, data: {agencyNames: await getAgencyNames()}};
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    // async addAgencyName(agencyIdentifier: string | null): Promise<any> {
    //     try {
    //         if (!agencyIdentifier || agencyIdentifier.length !== 2) {
    //             throw new CustomError("Invalid identifier", 400)
    //         }
    //         return await this.dbSummaryService.addAgencyName(agencyIdentifier);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    async addAgencyMapping(
        agencyIdentifier: string | undefined,
        agencyName: string | undefined,
        nodeMapping: Array<{ type: string | number; hasStation: boolean; nodeType: string }> | undefined,
        agencyColor: string | undefined, isGtfs: boolean
    ): Promise<any> {
        try {
            if (!agencyIdentifier || !/^[A-Z]{2}$/.test(agencyIdentifier)) {
                throw new CustomError("Invalid agency name", 400);
            }

            if (!nodeMapping || !Array.isArray(nodeMapping) || nodeMapping.length === 0) {
                throw new CustomError("Invalid node mapping data", 400);
            }
            if (!agencyColor || !agencyName) {
                throw new CustomError("Invalid color or color format not correct", 400);
            }

            return await this.dbSummaryService.addAgencyMapping(agencyIdentifier, agencyName, nodeMapping, agencyColor, isGtfs);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async changeMaxTransferWaitTime(
        maxTransferWaitTime: number | undefined
    ): Promise<any> {
        try {
            if (!Number.isFinite(maxTransferWaitTime) || maxTransferWaitTime! < 1) {
                throw new CustomError("Invalid max transfer wait time", 400);
            }

            return await this.dbSummaryService.changeMaxTransferWaitTime(maxTransferWaitTime!);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async getMaxTransferWaitTime(): Promise<any> {
        try {
            return await this.dbSummaryService.getMaxTransferWaitTime();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async changeRideOnDemandTriggerDistanceThreshold(
        rideOnDemandTriggerDistanceThreshold: number | undefined
    ): Promise<any> {
        try {
            if (!Number.isFinite(rideOnDemandTriggerDistanceThreshold) || rideOnDemandTriggerDistanceThreshold! < 1) {
                throw new CustomError("Invalid ride on demand trigger distance", 400);
            }

            return await this.dbSummaryService.changeRideOnDemandTriggerDistanceThreshold(rideOnDemandTriggerDistanceThreshold!);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async getRideOnDemandTriggerDistanceThreshold(): Promise<any> {
        try {
            return await this.dbSummaryService.getRideOnDemandTriggerDistanceThreshold();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async changeTimeQualityThreshold(
        timeQualityThreshold: number | undefined
    ): Promise<any> {
        try {
            if (!Number.isFinite(timeQualityThreshold) || timeQualityThreshold! < 1) {
                throw new CustomError("Invalid time quality threshold", 400);
            }

            return await this.dbSummaryService.changeTimeQualityThreshold(timeQualityThreshold!);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async getTimeQualityThreshold(): Promise<any> {
        try {
            return await this.dbSummaryService.getTimeQualityThreshold();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async changeMaxLowestCostMatchingResults(
        maxLowestCostMatchingResults: number | undefined
    ): Promise<any> {
        try {
            const n = maxLowestCostMatchingResults == null
                ? NaN
                : typeof maxLowestCostMatchingResults === "number"
                    ? maxLowestCostMatchingResults
                    : parseInt(String(maxLowestCostMatchingResults), 10);

            if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
                throw new CustomError("Invalid max lowest-cost matching results (non-negative integer required)", 400);
            }

            return await this.dbSummaryService.changeMaxLowestCostMatchingResults(n);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async getMaxLowestCostMatchingResults(): Promise<any> {
        try {
            return await this.dbSummaryService.getMaxLowestCostMatchingResults();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async changeHubNodeDistance(
        hubNodeDistance: number | undefined
    ): Promise<any> {
        try {
            if (!Number.isFinite(hubNodeDistance) || hubNodeDistance! < 1) {
                throw new CustomError("Invalid hub node distance", 400);
            }

            return await this.dbSummaryService.changeHubNodeDistance(hubNodeDistance!);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

    async getHubNodeDistance(): Promise<any> {
        try {
            return await this.dbSummaryService.getHubNodeDistance();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            } else {
                return {status: 500, data: {message: error.message}};
            }
        }
    }

}

// "SF": {
//     "color": "#aaffc3",
//         "mapping": {
//         "_": "STOP(AGENCY)",
//             "0_": "STOP(AGENCY)"
//     }
// },