import {DBSummaryRepository} from "../database_configuration/repository/dbsummary.repository";
import {CustomError} from "../util/interface.utility";
import * as fsSync from 'fs/promises';
import fs from "fs";
import * as path from 'path';
import ProcessSocket from "../util/socketProcess.utility";
import KeyDB from "../database_configuration/redis.db";
import {dbSyncAfterUnfreeze, getAgencyNames, getGlobalConfigValue, setGlobalConfigValue} from "../util/helper.utility";

// import {gtfsToDbSync} from "../util/process/511FeedSync.process";


export class DBSummaryService {

    private dbSummaryRepository: DBSummaryRepository;

    // private agencyAccountRepository: AgencyAccountRepository;

    constructor() {
        this.dbSummaryRepository = new DBSummaryRepository();
        // this.agencyAccountRepository = new AgencyAccountRepository();
    }

    // List stats of all tables in the database. We need only specific tables.
    async listDBTableStatistics(): Promise<any> {
        let dbTableStats: Array<Record<string, any>> = [];

        // get the names of all tables of our database.
        let dbTableNameList: Array<Record<string, string>> | null = await this.dbSummaryRepository.getTableNames();
        if (!dbTableNameList) {
            throw new CustomError("No table found", 500);
        }

        // SequelizeMeta this table is system defined table. So, we don't need it.
        dbTableNameList = dbTableNameList.filter((tableName) => !["SequelizeMeta", "spatial_ref_sys", "geometry_columns", "geography_columns"].includes(tableName.tablename))

        // Get the number of rows for each table.
        const dbTableRowCountList: any = await Promise.all(dbTableNameList.map(async (tableName) => {
            return (await this.dbSummaryRepository.getDbTableRowCount(tableName.tablename))[0]["count"];
        }));

        // Get space usage for each table in bytes.
        const dbTableUsage: any = await Promise.all(dbTableNameList.map(async (tableName) => {
            return (await this.dbSummaryRepository.getDbTableUsage(tableName.tablename))[0]["pg_total_relation_size"];
        }));

        // create a final object with a table names list and their stats (storage usage, total rows)
        dbTableStats = dbTableNameList.map((tableName, index) => {
            return {"name": tableName.tablename, "count": dbTableRowCountList[index], "usage": dbTableUsage[index]};
        });

        // sort the list with predefined sorted order
        const sortOrder = ["patron_accounts", "agency_accounts", "accounts", "users", "fare_attributes", "fare_rules", "agency_nodes", "system_nodes", "n2n", "node_types", "zones", "node_services", "systemNodes_nodeServices", "routes", "trips", "trip_node_mappings", "shapes", "shape_points", "calendar_services", "calendar_service_dates", "trip_nodes", "trip_templates", "trip_resources", "trip_passengers", "rider_trips", "sessions", "roles", "rate_plans"];
        dbTableStats.sort((dataSetA, dataSetB) => {
            const indexA = sortOrder.indexOf(dataSetA.name);
            const indexB = sortOrder.indexOf(dataSetB.name);
            return indexA - indexB;
        });

        return {status: 200, data: {dbTableStatistics: dbTableStats}};
    }

    async getOperationFreezeStatus(): Promise<any> {

        let areSyncOperationsFrozen = await KeyDB.get("freezeSyncOperations");

        // console.log(areSyncOperationsFrozen)
        return {
            status: 200,
            data: {areSyncOperationsFrozen: !(areSyncOperationsFrozen === null) && areSyncOperationsFrozen === "true"}
        };
    }

    async toggleFreezeStatus(): Promise<any> {

        let areSyncOperationsFrozen = await KeyDB.get("freezeSyncOperations");
        // console.log(areSyncOperationsFrozen)

        let wasUnfrozen = false;

        if (areSyncOperationsFrozen === null) {
            await KeyDB.set("freezeSyncOperations", "true");

        } else {
            const newFreezeStatus = (!(areSyncOperationsFrozen === "true")).toString();
            await KeyDB.set("freezeSyncOperations", newFreezeStatus);

            // If we're unfreezing (newFreezeStatus is "false"), call dbsyncafterunfreeze
            if (newFreezeStatus === "false") {
                wasUnfrozen = true;
            }
            // console.log((!(areSyncOperationsFrozen === "true")).toString())
        }

        // Call dbsyncafterunfreeze when toggle is powered off (unfrozen)
        if (wasUnfrozen) {
            try {
                await dbSyncAfterUnfreeze();
            } catch (error) {
                // console.error('Error calling dbsyncafterunfreeze:', error);
                // Don't fail the toggle operation if dbsyncafterunfreeze fails
            }
        }

        return {status: 200, data: {message: "Sync Operation toggled successfully"}};
    }

    async backupNodes(): Promise<any> {

        if (await ProcessSocket.getInstance().isProcessRunningForToken("backupProcess")) {
            // return { status: 422, data: { message: "Another import process already running" } }
            throw new CustomError("Can't backup nodes while already another process is already running", 422);
        }
        if ((await KeyDB.get("freezeSyncOperations")) === "true") {
            throw new CustomError("Sync Operations are frozen", 422);
        }

        const utilProcessFile = process.env.IS_PROD === 'true' ? "backupNode.process.js" : "backupNode.process.ts";
        ProcessSocket.getInstance().forkProcess(2,
            path.join(__dirname, "../", "util", "process", utilProcessFile),
            "backupProcess", "", "{\"opType\": \"backup\"}"
        );


        return {status: 200, data: {message: "Backup Node process started"}};
    }

    async restoreNodes(fileToImport: Express.Multer.File): Promise<Record<string, any>> {
        // console.log(fileToImport.buffer.toString('utf-8'))

        if (await ProcessSocket.getInstance().isProcessRunningForToken("restoreProcess")) {
            // return { status: 422, data: { message: "Another import process already running" } }
            throw new CustomError("Can't backup nodes while already another process is already running", 422);
        }
        if ((await KeyDB.get("freezeSyncOperations")) === "true") {
            throw new CustomError("Sync Operations are frozen", 422);
        }

        // Write file synchronously to ensure completion before exit
        fs.writeFileSync(
            path.join(__dirname, '..', 'util', 'tempFiles', `nodeBackup.json`),
            JSON.stringify(JSON.parse(fileToImport.buffer.toString('utf-8')))
        );

        const utilProcessFile = process.env.IS_PROD === 'true' ? "backupNode.process.js" : "backupNode.process.ts";
        ProcessSocket.getInstance().forkProcess(2,
            path.join(__dirname, "../", "util", "process", utilProcessFile),
            "restoreProcess", "", "{\"opType\": \"restore\"}"
        );


        return {status: 200, data: {message: "Nodes import in progress"}};
    }

    // async listAgencyLastUpdateDate(): Promise<any> {
    //     // const agencyLastUpdateDateList: Record<string, string> = await this.agencyAccountRepository.findAgencyAccounts({
    //     //     attributes: [""]
    //     // });
    //
    //     return {status: 200, data: {dbTableStatistics: []}};
    // }

    async clearDatabase(): Promise<Record<string, any>> {
        // try {

        if (await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) {
            // return { status: 422, data: { message: "Another import process already running" } }
            throw new CustomError("Can't clear database while already another process is already running", 422);
        }
        if ((await KeyDB.get("freezeSyncOperations")) === "true") {
            throw new CustomError("Sync Operations are frozen", 422);
        }

        // Check for trip passengers
        const tripPassengerCount = await this.dbSummaryRepository.getTableRowCount("trip_passengers");

        if (tripPassengerCount > 0) {
            throw new CustomError("Database cleanup aborted: TripPassenger table is not empty", 400);
        }

        // Clear database
        // await this.dbSummaryRepository.clearDatabase();
        //
        const utilProcessFile = process.env.IS_PROD === 'true' ? "dbGtfsClear.process.js" : "dbGtfsClear.process.ts";
        ProcessSocket.getInstance().forkProcess(8,
            path.join(__dirname, "../", "util", "process", utilProcessFile),
            "511Process"
        );


        return {status: 200, data: {message: "clearing GTFS database"}};

        // } catch (error) {
        //     console.log(error)
        //     if (error instanceof CustomError) {
        //         throw error;
        //     }
        //     throw new CustomError(
        //         `Failed to clear database: ${error instanceof Error ? error.message : 'Unknown error'}`,
        //         500
        //     );
        // }
    }

    // To remove all data from a table and reset the sequence
    async purgeTable(tableName: string): Promise<Record<string, any> | void> {
        await this.dbSummaryRepository.deleteDBTable(tableName);
        return {status: 200, data: {message: "Table truncated successfully"}};
    }

    async initializeDatabase(agenciesList: string, _sessionToken: string): Promise<any> {
        // Manual sync can happen multiple times - no dBSync check needed
        // User can manually sync anytime they want

        if (await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) {
            throw new CustomError("Can't sync gtfs data while another process is already running", 422);
        }
        if ((await KeyDB.get("freezeSyncOperations")) === "true") {
            throw new CustomError("Sync Operations are frozen", 422);
        }

        const utilProcessFile = process.env.IS_PROD === 'true' ? "dbGtfsSync.process.js" : "dbGtfsSync.process.ts";
        ProcessSocket.getInstance().forkProcess(10,
            path.join(__dirname, "../", "util", "process", utilProcessFile),
            "511Process", "",
            JSON.stringify(
                {
                    agenciesList: agenciesList.split(',').map(agencyName => agencyName.trim()),
                    isGTFS: true
                }
            )
        );

        return {status: 200, data: {message: "GTFS based database sync initiated"}};
    }

    async manualSyncGTFSDatabase(fileToImport: Express.Multer.File): Promise<any> {
        if (await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) {
            throw new CustomError("Can't sync gtfs data while another process is already running", 422);
        }
        if ((await KeyDB.get("freezeSyncOperations")) === "true") {
            throw new CustomError("Sync Operations are frozen", 422);
        }
        // const agencyId: string = fileToImport.originalname.trim().split("_")[1]?.split(".")[0] || "";
        const agencyId: string = fileToImport.originalname.trim().split(".")[0] || "";
        // console.log(await getAgencyNames(false))
        if (!agencyId || agencyId.length !== 2 || !(await getAgencyNames(false)).includes(agencyId)) {
            throw new CustomError("Invalid agency name", 400);
        }


        // Mapping MIME types to extensions
        const mimeToExt: Record<string, string> = {
            "application/zip": ".zip",
            "application/x-zip-compressed": ".zip",
            "multipart/x-zip": ".zip",
            "application/x-compressed": ".zip",
        };
        // Get extension safely
        let ext = path.extname(fileToImport.originalname);
        if (!ext) {
            ext = mimeToExt[fileToImport.mimetype] || "";
        }
        if (ext && !ext.startsWith(".")) ext = `.${ext}`;

        const newPath = path.join(
            path.resolve(__dirname, "..", "util", "tempFiles", "uploads"),
            `${agencyId}${ext || ""}`
        );
        // Write buffer to disk
        fs.writeFileSync(newPath, fileToImport.buffer);

        const utilProcessFile = process.env.IS_PROD === 'true' ? "dbGtfsSync.process.js" : "dbGtfsSync.process.ts";
        ProcessSocket.getInstance().forkProcess(10,
            path.join(__dirname, "../", "util", "process", utilProcessFile),
            "511Process", "",
            JSON.stringify(
                {
                    agenciesList: [agencyId],
                    isGTFS: false
                }
            )
        );

        return {status: 200, data: {message: "Non GTFS based database sync initiated"}};
    }

    async syncGraphDatabase(): Promise<any> {
        // try {

        if (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")) {
            // return { status: 422, data: { message: "Another import process already running" } }
            throw new CustomError("Can't sync graph data while another process is already running", 422);
        }
        if ((await KeyDB.get("freezeSyncOperations")) === "true") {
            throw new CustomError("Sync Operations are frozen", 422);
        }
        // const session: SessionDto | null = await new SessionRepository().findSession({
        //     where: {
        //         sessionToken: sessionToken
        //     },
        //     include: [{
        //         association: "user",
        //         attributes: ["email", "userId"]
        //     }]
        // });

        const utilProcessFile = process.env.IS_PROD === 'true' ? "graphSync.process.js" : "graphSync.process.ts";
        ProcessSocket.getInstance().forkProcess(4,
            path.join(__dirname, "../", "util", "process", utilProcessFile),
            "graphSyncProcess", "", '{"tripId": null}'
        );

        // gtfsToDbSync(agenciesList.split(',').map(agencyName => agencyName.trim()))
        return {status: 200, data: {message: "Syncing Graph Database"}};

        // } catch (error) {
        //     console.log(error);
        //     throw new CustomError(
        //         `Failed to initialize database`,
        //         500
        //     );
        // }
    }

    async purgeGraphDatabase(): Promise<any> {
        if (await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) {
            // return { status: 422, data: { message: "Another import process already running" } }
            throw new CustomError("Can't clear database while already another process is already running", 422);
        }
        if ((await KeyDB.get("freezeSyncOperations")) === "true") {
            throw new CustomError("Sync Operations are frozen", 422);
        }

        const utilProcessFile = process.env.IS_PROD === 'true' ? "graphGtfsClear.process.js" : "graphGtfsClear.process.ts";
        ProcessSocket.getInstance().forkProcess(1,
            path.join(__dirname, "../", "util", "process", utilProcessFile),
            "511Process"
        );

        return {status: 200, data: {message: "Graph database purge initiated"}};
    }

    async getLogFilesName(): Promise<{ status: number; data: { logFiles: string[] } }> {
        const logDirectories = [
            {dir: 'gtfsSyncLogs', ext: '.log'},
            {dir: 'backupLogs', ext: '.json'},
        ];

        const logBasePath = path.join(__dirname, '..', 'util', 'logs');

        const logFilesPromises = logDirectories.map(async ({dir, ext}) => {
            const fullPath = path.join(logBasePath, dir);
            try {
                const files = await fsSync.readdir(fullPath);
                return files.filter(file => file.endsWith(ext));
            } catch (error) {
                // Optionally log error or handle missing directories
                return [];
            }
        });

        const result = await Promise.all(logFilesPromises);
        const allLogFiles = result.flat();

        return {
            status: 200,
            data: {logFiles: allLogFiles},
        };
    }

    async deleteLogFile(fileName: string): Promise<Record<string, any>> {
        const logDirs = ['gtfsSyncLogs', 'backupLogs'];
        const baseLogPath = path.join(__dirname, '..', 'util', 'logs');

        const deletePromises = logDirs.map(async dir => {
            const filePath = path.join(baseLogPath, dir, fileName);
            try {
                await fsSync.unlink(filePath);
            } catch (err: any) {
            }
        });

        await Promise.all(deletePromises);

        return {
            status: 200,
            data: {message: `File '${fileName}' deleted successfully`}
        };
    }

    async downloadLogFile(fileName: string): Promise<any> {
        const logDirs = ['gtfsSyncLogs', 'backupLogs'];
        const baseLogPath = path.join(__dirname, '..', 'util', 'logs');

        let fileContent: Buffer | null = null;

        for (const dir of logDirs) {
            const filePath = path.join(baseLogPath, dir, fileName);
            try {
                fileContent = await fsSync.readFile(filePath);
                break; // Stop searching once the file is found
            } catch (err: any) {
                if (err.code !== 'ENOENT') {
                    throw err; // Re-throw unexpected errors
                }
            }
        }

        if (!fileContent) {
            return {
                status: 404,
                data: {message: `File '${fileName}' not found in log directories.`}
            };
        }

        // Determine content type based on file extension
        const contentType = fileName.endsWith('.json') ? 'application/json' : 'text/plain';

        return {
            status: 200,
            data: {
                file: fileContent,
                headers: {
                    'Content-Type': contentType,
                    'Content-Disposition': `attachment; filename="${fileName}"`
                }
            }
        };
    }

    // async addAgencyName(agencyIdentifier: string): Promise<any> {
    //
    //     const filePath: string = path.resolve(__dirname, "..", "util", "globalConfig.json");
    //
    //     let gtfsAgencyConfig: Record<string, any> = JSON.parse(
    //         await fs.readFile(filePath, 'utf8')
    //     );
    //
    //     // Ensure the key exists and is an array
    //     if (!Array.isArray(gtfsAgencyConfig.agencyList)) {
    //         throw new CustomError("List not found or invalid", 500);
    //     }
    //
    //     if (!gtfsAgencyConfig.agencyList.includes(agencyIdentifier)) {
    //         gtfsAgencyConfig.agencyList.push(agencyIdentifier);
    //         await fs.writeFile(filePath, JSON.stringify(gtfsAgencyConfig, null, 2), 'utf8');
    //     } else {
    //         return {status: 200, data: {message: "Agency Identifier already exists"}};
    //     }
    //
    //     return {status: 200, data: {message: "Identifier added successfully"}};
    // }

    async addAgencyMapping(
        agencyIdentifier: string,
        agencyName: string,
        nodeMapping: Array<{ type: string | number; hasStation: boolean; nodeType: string }>,
        agencyColor: string, isGtfs: boolean,
    ): Promise<any> {

        const filePath: string = path.resolve(__dirname, "..", "util", "globalConfig.json");
        let agencyConfig: Record<string, any> = JSON.parse(await fsSync.readFile(filePath, "utf8"));

        // Ensure agencyList exists
        if (!("agencyList" in agencyConfig)) {
            agencyConfig.agencyList = {};
        }

        // Add agency if not exists
        if (agencyIdentifier in agencyConfig.agencyList) {
            throw new CustomError("Agency already present", 422);
        }

        agencyConfig.agencyList[agencyIdentifier] = {
            "color": agencyColor,
            "mapping": {},
            "isGtfs": isGtfs,
            "agencyName": agencyName
        };

        // console.log(agencyConfig.agencyList[agencyIdentifier])
        //
        // // Ensure mapping object exists
        // if (!agencyConfig.mapping) {
        //     agencyConfig.mapping = {};
        // }

        // // **Check if the agency's mapping already exists**
        // const existingMappings = Object.keys(agencyConfig.mapping).some((key) => agencyIdentifier && key.startsWith(agencyIdentifier));
        // if (existingMappings) {
        //     throw new CustomError(`Mapping for agency ${agencyIdentifier} already exists and cannot be added again.`, 400);
        // }

        // Add node mappings dynamically
        for (const node of nodeMapping) {
            const locationType = node.type === "" ? "_" : `${node.type}_`;
            const stationIdPart = node.hasStation ? "Station ID" : "";
            const key =
                // ${agencyIdentifier}
                `${locationType}${stationIdPart}`;

            if (node.nodeType) {
                agencyConfig.agencyList[agencyIdentifier].mapping[key] = node.nodeType;
            }
        }

        // Write back to file
        await fsSync.writeFile(filePath, JSON.stringify(agencyConfig, null, 2), "utf8");

        return {status: 200, data: {message: "Agency and mappings added successfully"}};
    }

    async changeMaxTransferWaitTime(
        maxTransferWaitTime: number
    ): Promise<any> {
        await setGlobalConfigValue("maxTransferWait", maxTransferWaitTime);

        return {status: 200, data: {message: "Max transfer wait time updated successfully"}};
    }

    async getMaxTransferWaitTime(): Promise<any> {
        const maxTransferWaitTime = parseFloat(
            String(await getGlobalConfigValue<number | string>("maxTransferWait", 15))
        );

        return {status: 200, data: {maxTransferWaitTime}};
    }

    async changeRideOnDemandTriggerDistanceThreshold(
        rideOnDemandTriggerDistanceThreshold: number
    ): Promise<any> {
        await setGlobalConfigValue("rideOnDemandTriggerDistanceThreshold", rideOnDemandTriggerDistanceThreshold);

        return {status: 200, data: {message: "Ride on demand distance threshold updated successfully"}};
    }

    async getRideOnDemandTriggerDistanceThreshold(): Promise<any> {
        const rideOnDemandTriggerDistanceThreshold = parseFloat(
            String(await getGlobalConfigValue<number | string>("rideOnDemandTriggerDistanceThreshold", 15))
        );

        return {status: 200, data: {rideOnDemandTriggerDistanceThreshold}};
    }

    async changeTimeQualityThreshold(
        timeQualityThreshold: number
    ): Promise<any> {
        await setGlobalConfigValue("timeQualityThreshold", timeQualityThreshold);

        return {status: 200, data: {message: "Time quality threshold updated successfully"}};
    }

    async getTimeQualityThreshold(): Promise<any> {
        const timeQualityThreshold = parseFloat(
            String(await getGlobalConfigValue<number | string>("timeQualityThreshold", 3))
        );

        return {status: 200, data: {timeQualityThreshold}};
    }

    async changeMaxLowestCostMatchingResults(
        maxLowestCostMatchingResults: number
    ): Promise<any> {
        await setGlobalConfigValue("maxLowestCostMatchingResults", maxLowestCostMatchingResults);

        return {status: 200, data: {message: "Max lowest-cost matching results updated successfully"}};
    }

    async getMaxLowestCostMatchingResults(): Promise<any> {
        const parsed = parseInt(
            String(await getGlobalConfigValue<number | string>("maxLowestCostMatchingResults", 0)),
            10
        );
        const maxLowestCostMatchingResults =
            Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;

        return {status: 200, data: {maxLowestCostMatchingResults}};
    }

    async changeHubNodeDistance(
        hubNodeDistance: number
    ): Promise<any> {
        await setGlobalConfigValue("hubNodeDistance", hubNodeDistance);

        return {status: 200, data: {message: "Hub Node Distance updated successfully"}};
    }

    async getHubNodeDistance(): Promise<any> {
        const hubNodeDistance = parseFloat(
            String(await getGlobalConfigValue<number | string>("hubNodeDistance", 15))
        );

        return {status: 200, data: {hubNodeDistance}};
    }
}

