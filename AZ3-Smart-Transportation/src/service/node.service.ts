import dotenv from "dotenv";
import {AgencyNodeDto, AZ3StopForm, CustomError, SystemNodeDto} from "../util/interface.utility";
// import {SessionRepository} from "../database_configuration/repository/session.repository";
// import { NodeTypeRepository } from "../database_configuration/repository/nodeType.repository";
// import { NodeToNodeRepository } from "../database_configuration/repository/n2n.repository";
import {sequelize} from "../database_configuration/pg.db"
import {AgencyNodeRepository} from "../database_configuration/repository/agencyNode.repository";
import {SystemNodeRepository} from "../database_configuration/repository/systemNode.repository";
import {TripNodeRepository} from "../database_configuration/repository/tripNode.repository";
import {literal, Op, Transaction, WhereOptions} from 'sequelize';
import {
    createSystemNodes,
    detachAgencyNodesFromGraph,
    fetchSystemAndAgencyNodesFromDB,
    relocateSystemNodeCentroid,
    syncAgencyNodeToGraph,
} from "../util/helper.utility";
import {v7} from "uuid";
import {getCenter} from "geolib";
import {AgencyNode, SystemNode} from "../util/GTFS/class.utility";
import ProcessSocket from "../util/socketProcess.utility";
import {Neo4jDriver} from "../database_configuration/neo4j.db";
import neo4j, {Session} from 'neo4j-driver';


dotenv.config({quiet: true});


export class NodeService {

    private agencyNodeRepository: AgencyNodeRepository;
    private systemNodeRepository: SystemNodeRepository;
    private tripNodeRepository: TripNodeRepository;

    // private sessionRepository: SessionRepository;
    // private nodeTypeRepository: NodeTypeRepository;
    // private n2nRepository: NodeToNodeRepository;

    constructor() {
        this.agencyNodeRepository = new AgencyNodeRepository();
        this.systemNodeRepository = new SystemNodeRepository();
        this.tripNodeRepository = new TripNodeRepository();
        // this.sessionRepository = new SessionRepository();
        // this.nodeTypeRepository = new NodeTypeRepository();
        // this.n2nRepository = new NodeToNodeRepository();
    }

    // async listAgencyNodes(pageNumber: number, listOutOfServiceNodes: boolean): Promise<any> {
    //     const agencyNodeList: Array<AgencyNodeDto> = await this.agencyNodeRepository.findAgencyNodes({
    //         where: {
    //             ...(listOutOfServiceNodes && {isOutOfService: listOutOfServiceNodes})
    //         },
    //         order: [["id", "ASC"]],
    //         limit: 10,
    //         offset: (pageNumber - 1) * 10,
    //         attributes: ["id", "agencyNodeId", "agencyNodeName", "agencyNodeType", "agencyAccountId", "description", "zoneId", "latitude", "longitude", "isOutOfService", "nodeTemplateId"],
    //         include: [
    //             {
    //                 association: "agencyAccount",
    //                 attributes: ["agencyLogo"],
    //                 required: true
    //             },
    //             {
    //                 association: "nodeTemplate",
    //                 attributes: ["description"],
    //                 required: false
    //             }
    //         ]
    //     });
    //
    //     if (agencyNodeList.length < 1) {
    //         throw new CustomError("No Agency Node Found", 404);
    //     }
    //
    //     return {status: 200, data: {nodes: agencyNodeList}};
    // }
    //
    // async listAgencyNodesById(idToSearch: string, pageNumber: number): Promise<any> {
    //
    //     const nodeList: AgencyNodeDto[] = await this.agencyNodeRepository.findAgencyNodes({
    //         where: {
    //             [Op.or]: [
    //                 {
    //                     agencyNodeId: {[Op.iLike]: `%${idToSearch.trim()}%`}
    //                 },
    //                 ...(isNaN(parseInt(idToSearch as string, 10)) ? [] : [{
    //                     id: parseInt(idToSearch as string, 10) as number
    //                 }])
    //             ]
    //         },
    //         order: [["id", "ASC"]],
    //         limit: 10,
    //         offset: (pageNumber - 1) * 10,
    //         attributes: ["id", "agencyNodeId", "agencyNodeName", "agencyNodeType", "agencyAccountId", "description", "zoneId", "latitude", "longitude", "isOutOfService", "nodeTemplateId"],
    //         include: [
    //             {
    //                 association: "agencyAccount",
    //                 attributes: ["agencyLogo"],
    //                 required: true
    //             },
    //             {
    //                 association: "nodeTemplate",
    //                 attributes: ["description"],
    //                 required: false
    //             }
    //         ]
    //     });
    //
    //     if (nodeList.length < 1) {
    //         throw new CustomError("No Agency Node Found", 404);
    //     }
    //
    //     return {status: 200, data: {nodes: nodeList}};
    // }

    async listAgencyNodes(
        pageNumber: number,
        listOutOfServiceNodes: boolean,
        idToSearch?: string,
        searchMode: 0 | 1 | 2 = 2
    ): Promise<{ status: number; data: { nodes: AgencyNodeDto[] } }> {
        let where: WhereOptions = {
            ...(idToSearch && {
                [Op.or]: [
                    // searchMode 0 = by PK (id) only
                    // searchMode 1 = by agencyNodeId only
                    // searchMode 2 (default) = both
                    ...(searchMode === 0 || searchMode === 2
                        ? (isNaN(parseInt(idToSearch, 10)) ? [] : [{id: parseInt(idToSearch, 10)}])
                        : []),
                    ...(searchMode === 1 || searchMode === 2
                        ? [{agencyNodeId: {[Op.iLike]: `%${idToSearch.trim()}%`}}]
                        : []),
                ]
            }),
            ...(listOutOfServiceNodes && {isOutOfService: listOutOfServiceNodes}),
        };

        const nodes: AgencyNodeDto[] = await this.agencyNodeRepository.findAgencyNodes({
            where,
            order: [["id", "ASC"]],
            limit: 10,
            offset: (pageNumber - 1) * 10,
            attributes: [
                "id",
                "agencyNodeId",
                "agencyNodeName",
                "agencyNodeType",
                "agencyAccountId",
                "description",
                "zoneId",
                "latitude",
                "longitude",
                "isOutOfService",
                "nodeTemplateId",
            ],
            include: [
                {
                    association: "agencyAccount",
                    attributes: ["agencyLogo"],
                    required: true,
                },
                {
                    association: "nodeTemplate",
                    attributes: ["description"],
                    required: false,
                },
            ],
        });

        if (nodes.length < 1) {
            throw new CustomError("No Agency Node Found", 404);
        }

        return {status: 200, data: {nodes}};
    }

    async listSystemNodes(pageNumber: number): Promise<any> {
        const systemNodeList: Array<SystemNodeDto> = await this.systemNodeRepository.findSystemNodes({
            where: {},
            order: [["systemNodeId", "ASC"]],
            limit: 10,
            offset: (pageNumber - 1) * 10,
            attributes: {
                include: [
                    [
                        literal(`CASE 
                    WHEN "SystemNode"."service_cut_off_start" IS NULL AND "SystemNode"."service_cut_off_end" IS NULL THEN 1
                    WHEN (NOW() at TIME ZONE 'America/Los_Angeles')::date BETWEEN "SystemNode"."service_cut_off_start" AND "SystemNode"."service_cut_off_end" 
                    THEN 0
                    ELSE 2 
                 END`),
                        "isOutOfService"
                    ]
                ],
                exclude: ["n2nCalculated"]
            },
            // ["systemNodeId", "latitude", "longitude", "n2nCalculated", "serviceCutOffStart", "serviceCutOffEnd"],
            include: [
                {
                    association: "childAgencyNodes",
                    attributes: ["agencyNodeId", "agencyNodeName", "latitude", "longitude", "agencyNodeType", "agencyAccountId"]
                }
            ]
        });

        if (systemNodeList.length < 1) {
            throw new CustomError("No System Node Found", 404);
        }

        return {status: 200, data: {nodes: systemNodeList}};
    }

    async listSystemNodesById(systemNodeIdToSearch: string): Promise<any> {
        const nodeList: SystemNodeDto | null = await this.systemNodeRepository.findSystemNodeByPK(systemNodeIdToSearch, {
            // ...(systemNodeIdToSearch && {
            //     where: literal(`"SystemNode"."system_node_id"::text ILIKE '%${systemNodeIdToSearch}%'`)
            //
            // }),
            // order: [["systemNodeId", "ASC"]],
            // limit: 10,
            // offset: (pageNumber - 1) * 10,
            // attributes: ["systemNodeId", "latitude", "longitude", "n2nCalculated"],
            attributes: {
                include: [
                    [
                        literal(`CASE 
                    WHEN "SystemNode"."service_cut_off_start" IS NULL AND "SystemNode"."service_cut_off_end" IS NULL THEN 1
                    WHEN (NOW() at TIME ZONE 'America/Los_Angeles')::date BETWEEN "SystemNode"."service_cut_off_start" AND "SystemNode"."service_cut_off_end" 
                    THEN 0
                    ELSE 2 
                 END`),
                        "isOutOfService"
                    ]
                ],
                exclude: ["n2nCalculated"]
            },
            include: [
                {
                    association: "childAgencyNodes",
                    attributes: ["agencyNodeId", "agencyNodeName", "latitude", "longitude", "agencyNodeType", "agencyAccountId"]
                }
            ]
        });

        if (!nodeList) {
            throw new CustomError("No System Node Found", 404);
        }

        return {status: 200, data: {nodes: [nodeList]}};
    }

    //
    // async createNode(nodeData: NodeForm, sessionToken: string): Promise<Record<string, any>> {
    //
    //     const countN2nNotCalculated: number = await this.nodeRepository.countNodes({
    //         where: {
    //             n2nCalculated: false
    //         }
    //     });
    //
    //     if (countN2nNotCalculated > 0) {
    //         throw new CustomError("Can't create while n2n is not calculated for node", 409);
    //     }
    //
    //     if (await ProcessSocket.getInstance().isProcessRunningForToken("Node")) {
    //         // return { status: 422, data: { message: "Another import process alreay running" } }
    //         throw new CustomError("Can't create node while node import/create/update process running", 422);
    //     }
    //
    //     const geoCoordinates: Record<string, number> = await getGeographicCoordinatesByAddress(nodeData.address.trim().concat(", ").concat(nodeData.city.trim()).concat(", ").concat(nodeData.stateProvince.trim()), true);
    //     if (!geoCoordinates.latitude || !geoCoordinates.longitude) {
    //         throw new CustomError("Invalid address, city or stateProvince", 400);
    //     }
    //
    //     const selectedNodeType: NodeTypeDto | null = await this.nodeTypeRepository.findNodeTypeByPK(nodeData.nodeTypeId);
    //
    //     if (selectedNodeType === null) {
    //         throw new CustomError("Selected node type is invalid ", 400);
    //     }
    //
    //     await this.nodeRepository.createNode({
    //         location: nodeData.location,
    //         description: selectedNodeType.description ?? "",
    //         address: nodeData.address,
    //         city: nodeData.city,
    //         stateProvince: nodeData.stateProvince,
    //         zipPostalCode: nodeData.zipPostalCode,
    //         lat: geoCoordinates.latitude,
    //         long: geoCoordinates.longitude,
    //         riderTransitTime: selectedNodeType.defRiderTransitTime,
    //         driverTransitTime: selectedNodeType.defDriverTransitTime,
    //         nodeTypeId: selectedNodeType.nodeTypeId
    //     }, {
    //         fields: ["location", "description", "address", "city", "stateProvince", "zipPostalCode", "lat", "long", "riderTransitTime", "driverTransitTime", "nodeTypeId"]
    //     });
    //
    //     // fork("./util/process/n2nAllCalculation.process.ts", ["create"]);
    //
    //     const session: SessionDto | null = await this.sessionRepository.findSession({
    //         where: {
    //             sessionToken: sessionToken
    //         },
    //         include: [{
    //             association: "user"
    //         }]
    //     });
    //
    //     const utilProcessFile = process.env.IS_PROD === 'true' ? "nodeBatchImport.process.js" : "nodeBatchImport.process.ts";
    //     ProcessSocket.getInstance().forkProcess(path.join(__dirname, "../", "util", "process", utilProcessFile), "Node", session?.user?.email.trim()!, null, null, "create");
    //
    //
    //     return {status: 201, data: {message: "Node Created Successfully"}};
    // }
    //
    // async updateNode(nodeId: number, nodeData: NodeForm, sessionToken: string): Promise<Record<string, any>> {
    //
    //     const countN2nNotCalculated: number = await this.nodeRepository.countNodes({
    //         where: {
    //             n2nCalculated: false
    //         }
    //     });
    //
    //     if (countN2nNotCalculated > 0) {
    //         throw new CustomError("Can't update while n2n is not calculated for node(s)", 409);
    //     }
    //
    //     if (await ProcessSocket.getInstance().isProcessRunningForToken("Node")) {
    //         // return { status: 422, data: { message: "Another import process alreay running" } }
    //         throw new CustomError("Can't update node while node import/update/create process running", 422);
    //     }
    //
    //
    //     const node: NodeDto | null = await this.nodeRepository.findNodeByPK(nodeId);
    //     if (!node) {
    //         throw new CustomError("Node does not exist", 404);
    //     }
    //
    //     if (!node.n2nCalculated) {
    //         throw new CustomError("Can't update while n2n is not calculated for node", 409);
    //     }
    //
    //     const selectedNodeType: NodeTypeDto | null = await this.nodeTypeRepository.findNodeTypeByPK(nodeData.nodeTypeId);
    //
    //     if (selectedNodeType === null) {
    //         throw new CustomError("Selected node type is invalid ", 400);
    //     }
    //
    //     const nodeDataToUpdate: Record<string, any> = {
    //         location: nodeData.location,
    //         description: nodeData.description,
    //         zipPostalCode: nodeData.zipPostalCode
    //     }
    //
    //     if (node.nodeTypeId !== nodeData.nodeTypeId) {
    //         nodeDataToUpdate.nodeTypeId = selectedNodeType.nodeTypeId;
    //         nodeDataToUpdate.description = selectedNodeType.description;
    //         nodeDataToUpdate.riderTransitTime = selectedNodeType.defRiderTransitTime;
    //         nodeDataToUpdate.driverTransitTime = selectedNodeType.defDriverTransitTime;
    //     } else {
    //         nodeDataToUpdate.riderTransitTime = nodeData.riderTransitTime;
    //         nodeDataToUpdate.driverTransitTime = nodeData.driverTransitTime;
    //     }
    //
    //     if (nodeData.address.trim() !== node.address?.trim() || nodeData.city.trim() !== node.city?.trim() || nodeData.stateProvince.trim() !== node.stateProvince?.trim()) {
    //         const geoCoordinates: Record<string, number> = await getGeographicCoordinatesByAddress(nodeData.address.trim().concat(", ").concat(nodeData.city.trim()).concat(", ").concat(nodeData.stateProvince.trim()), true);
    //         if (!geoCoordinates.latitude || !geoCoordinates.longitude) {
    //             throw new CustomError("Invalid address, city or stateProvince", 400);
    //         }
    //
    //         nodeDataToUpdate.address = nodeData.address;
    //         nodeDataToUpdate.city = nodeData.city;
    //         nodeDataToUpdate.stateProvince = nodeData.stateProvince;
    //         nodeDataToUpdate.n2nCalculated = false;
    //         nodeDataToUpdate.lat = geoCoordinates.latitude;
    //         nodeDataToUpdate.long = geoCoordinates.longitude;
    //
    //         // await this.nodeRepository.updateNode({
    //         //     location: nodeData.location,
    //         //     description: nodeData.description,
    //         //     address: nodeData.address,
    //         //     city: nodeData.city,
    //         //     stateProvince: nodeData.stateProvince,
    //         //     zipPostalCode: nodeData.zipPostalCode,
    //         //     lat: geoCoordinates.latitude,
    //         //     long: geoCoordinates.longitude,
    //         //     riderTransitTime: nodeData.riderTransitTime,
    //         //     driverTransitTime: nodeData.driverTransitTime,
    //         //     n2nCalculated: false
    //         // }, {
    //         //     nodeId: nodeId
    //         // });
    //
    //         await this.nodeRepository.updateNode(nodeDataToUpdate, {nodeId: nodeId});
    //
    //         // fork("./util/process/n2nAllCalculation.process.ts", ["update"]);
    //
    //         const session: SessionDto | null = await this.sessionRepository.findSession({
    //             where: {
    //                 sessionToken: sessionToken
    //             },
    //             include: [{
    //                 association: "user"
    //             }]
    //         });
    //
    //         const utilProcessFile = process.env.IS_PROD === 'true' ? "nodeBatchImport.process.js" : "nodeBatchImport.process.ts";
    //         ProcessSocket.getInstance().forkProcess(path.join(__dirname, "../", "util", "process", utilProcessFile), "Node", session?.user?.email.trim()!, null, null, "update");
    //
    //         // } else {
    //         // await this.nodeRepository.updateNode({
    //         //     location: nodeData.location,
    //         //     description: nodeData.description,
    //         //     zipPostalCode: nodeData.zipPostalCode,
    //         //     riderTransitTime: nodeData.riderTransitTime,
    //         //     driverTransitTime: nodeData.driverTransitTime,
    //         // }, {
    //         //     nodeId: nodeId
    //         // });
    //         // }
    //     } else {
    //         await this.nodeRepository.updateNode(nodeDataToUpdate, {nodeId: nodeId});
    //     }
    //
    //     return {status: 200, data: {message: "Node Updated Successfully"}}
    //
    // }
    //
    // async deleteNodeById(nodeId: number): Promise<Record<string, any>> {
    //
    //     const countN2nNotCalculated: number = await this.nodeRepository.countNodes({
    //         where: {
    //             n2nCalculated: false
    //         }
    //     });
    //
    //     if (countN2nNotCalculated > 0) {
    //         throw new CustomError("Can't delete while n2n is not calculated for node", 409);
    //     }
    //
    //
    //     if (await ProcessSocket.getInstance().isProcessRunningForToken("Node")) {
    //         // return { status: 422, data: { message: "Another import process alreay running" } }
    //         throw new CustomError("Can't delete node while node import/update/delete process running", 422);
    //     }
    //
    //
    //     const node: NodeDto | null = await this.nodeRepository.findNodeByPK(nodeId);
    //     if (!node) {
    //         throw new CustomError("Node does not exist", 404);
    //     }
    //
    //     if (!node.n2nCalculated) {
    //         throw new CustomError("Can't delete until n2n is not calculated for node", 404);
    //     }
    //
    //     const deletedNodeCount: number = await this.nodeRepository.deleteNode({
    //         where: {
    //             nodeId: nodeId
    //         }
    //     });
    //     if (deletedNodeCount) {
    //         return {status: 200, data: {message: "Node Deleted Successfully"}};
    //     }
    //     throw new CustomError("No Node exists with this id", 404);
    // }
    //
    // async exportN2NToCSV(): Promise<Record<string, any>> {
    //     const n2nList: NodeToNodeDto[] = await this.n2nRepository.findN2N({
    //         order: [["originNodeId", "ASC"], ["destinationNodeId", "ASC"]],
    //         attributes: ["originNodeId", "destinationNodeId", "distance", "duration"]
    //     });
    //
    //     const maxNodeId: number = 1 + n2nList.reduce((max: number, n2nObj: NodeToNodeDto) => Math.max(max, n2nObj.originNodeId, n2nObj.destinationNodeId), -Infinity);
    //
    //
    //     let n2nArrayDistance: number[][] = [];
    //     let n2nArrayDuration: number[][] = [];
    //
    //     for (let i = 0; i < maxNodeId; ++i) {
    //         n2nArrayDistance.push(new Array<number>(maxNodeId).fill(0));
    //         n2nArrayDuration.push(new Array<number>(maxNodeId).fill(0));
    //     }
    //
    //     for (let i = 1; i < maxNodeId; ++i) {
    //         n2nArrayDistance[0][i] = i;
    //         n2nArrayDuration[0][i] = i;
    //     }
    //
    //     for (let i = 1; i < maxNodeId; ++i) {
    //         n2nArrayDistance[i][0] = i;
    //         n2nArrayDuration[i][0] = i;
    //     }
    //
    //     await Promise.all(n2nList.map(async (n2n: NodeToNodeDto) => {
    //         n2nArrayDistance[n2n.originNodeId][n2n.destinationNodeId] = n2n.distance;
    //         n2nArrayDuration[n2n.originNodeId][n2n.destinationNodeId] = n2n.duration;
    //     }));
    //
    //     let convertedToCsvDistance: Array<Record<string, any>> = await Promise.all(n2nArrayDistance.map(async (n2n: Array<number>) => {
    //         return this.arrayToDict(n2n)
    //     }));
    //     let convertedToCsvDuration: Array<Record<string, any>> = await Promise.all(n2nArrayDistance.map(async (n2n: Array<number>) => {
    //         return this.arrayToDict(n2n)
    //     }));
    //
    //
    //     let header: Array<Record<string, any>> = [];
    //     for (let i = 0; i <= maxNodeId; ++i) {
    //         header.push({id: i.toString(), title: i === 0 ? "" : i.toString()})
    //     }
    //
    //     const csvStringifier: ObjectCsvStringifier = createObjectCsvStringifier({
    //         header: header as any as ObjectStringifierHeader
    //     });
    //     const csvContentDistance: string = csvStringifier.stringifyRecords(convertedToCsvDistance);
    //     const csvContentDuration: string = csvStringifier.stringifyRecords(convertedToCsvDuration);
    //
    //     const zip: Archiver = archiver("zip");
    //     zip.append(csvContentDistance, {name: "n2n_distance.csv"});
    //     zip.append(csvContentDuration, {name: "n2n_duration.csv"});
    //
    //
    //     return {status: 200, data: {zip: zip}};
    //
    // }
    //
    // async exportNodesToCSV(): Promise<Record<string, any>> {
    //     const nodeList: NodeDto[] = await this.nodeRepository.findNodes({
    //         order: [["nodeId", "ASC"]]
    //     });
    //
    //     const csvStringifier: ObjectCsvStringifier = createObjectCsvStringifier({
    //         header: [
    //             {id: "nodeId", title: "Node Id"},
    //             {id: "location", title: "Location"},
    //             {id: "nodeTypeId", title: "Node Type Id"},
    //             {id: "address", title: "Address"},
    //             {id: "city", title: "City"},
    //             {id: "stateProvince", title: "State/Province"},
    //             {id: "zipPostalCode", title: "Zip/Postal Code"},
    //             {id: "long", title: "Logitude"},
    //             {id: "lat", title: "latitude"},
    //             // { id: "locid", title: "Location Id" },
    //             {id: "riderTransitTime", title: "Rider Transit Time"},
    //             {id: "driverTransitTime", title: "Driver Transit Time"}
    //         ],
    //     });
    //     const csvContent: string = csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(nodeList);
    //
    //     return {status: 200, data: {content: csvContent}};
    // }
    //
    // async listLogFileNames(): Promise<Record<string, any>> {
    //
    //     return fsPromises.readdir(path.resolve(__dirname, "../", "util", "logs")).then((files) => {
    //         const csvFiles = files.filter((file) => path.extname(file) === ".csv" && path.basename(file).includes("node"));
    //         if (csvFiles.length) {
    //             return {status: 200, data: {fileNameList: csvFiles}};
    //         } else {
    //             return {status: 404, data: {message: "No logs available"}};
    //         }
    //
    //     }).catch((error: any) => {
    //         return {status: 400, data: {message: error.message}};
    //     });
    // }
    //
    // async deleteLogByName(fileName: string): Promise<Record<string, any>> {
    //     return fsPromises.unlink(path.resolve(__dirname, "../", "util", "logs", `${fileName}`)).then(() => {
    //         return {status: 200, data: {message: "Log deleted successfully"}};
    //     }).catch((_error: any) => {
    //         throw new CustomError("File not found", 404);
    //     });
    // }
    //
    // async downloadLogFiles(fileName: string): Promise<Record<string, any>> {
    //     return fsPromises.readdir(path.resolve(__dirname, "../", "util", "logs")).then((files: string[]) => {
    //
    //         let csvFiles: string[];
    //
    //         if (fileName === "allFiles") {
    //             csvFiles = files.filter((file) => path.extname(file) === ".csv");
    //         } else {
    //             csvFiles = files.filter((file) => path.extname(file) === ".csv" && path.basename(file) === fileName);
    //         }
    //         if (csvFiles.length === 0) {
    //             return {status: 404, data: {message: "No file Found"}}
    //         }
    //
    //         const zip: Archiver = archiver("zip");
    //         csvFiles.forEach(async (file: string) => {
    //             const filePath: string = path.resolve(__dirname, "../", "util", "logs", `${file}`);
    //             zip.append(createReadStream(filePath), {name: file});
    //         });
    //
    //         return {status: 200, data: {zip: zip}};
    //     });
    // };
    //
    // async listDistinctStates(): Promise<Record<string, any>> {
    //     const distinctStates: Array<Record<string, any>> = await this.nodeRepository.findDistinctGroupByDtod({
    //         attributes: [
    //             [fn("DISTINCT", col("state_province")), "stateProvince"]
    //         ],
    //         order: [
    //             ["stateProvince", "ASC"]
    //         ]
    //     });
    //
    //     const filteredStateList: Array<string> = distinctStates.filter((state) => {
    //         return state.stateProvince !== null && state.stateProvince.trim() !== ""
    //     }).map((state) => {
    //         state.stateProvince = state.stateProvince.trim();
    //         return state.stateProvince;
    //     });
    //
    //     if (filteredStateList.length) {
    //         return {status: 200, data: {distinctStateList: filteredStateList}};
    //     } else {
    //         return {status: 404, data: {message: "No distinct state found"}};
    //     }
    // }
    //
    // async getNodeCountByCityForStateProvince(stateProvince: string): Promise<Record<string, any>> {
    //     let cityNodeCountByState: Array<Record<string, any>> = await this.nodeRepository.findDistinctGroupByDtod({
    //         attributes: [
    //             "city", [fn("COUNT", col("node_id")), "nodes"]
    //         ],
    //         where: {
    //             stateProvince: stateProvince
    //         },
    //         group: ["city"],
    //         order: [
    //             ["city", "ASC"]
    //         ]
    //     });
    //
    //     cityNodeCountByState = cityNodeCountByState.map((cityNodeCount) => {
    //         cityNodeCount.city = cityNodeCount.city.trim();
    //         return cityNodeCount;
    //     });
    //
    //     if (cityNodeCountByState.length) {
    //         return {status: 200, data: {stateCityNodeCount: cityNodeCountByState}};
    //     } else {
    //         return {status: 404, data: {message: "No city found in state"}};
    //     }
    // }
    //
    // async batchImportNodes(fileToImport: Express.Multer.File, sessionToken: string): Promise<Record<string, any>> {
    //     // if (await ProcessSocket.getInstance().isProcessRunningForToken("Node", sessionToken)) {
    //     //     // return { status: 422, data: { message: "Another import process alreay running" } }
    //     //     throw new CustomError("Another import process alreay running", 422);
    //     // }
    //     if (await ProcessSocket.getInstance().isProcessRunningForToken("Node")) {
    //         // return { status: 422, data: { message: "Another import process alreay running" } }
    //         throw new CustomError("Another import/update/create process alreay running", 422);
    //     }
    //
    //     if (!isValidFileHeader(fileToImport.buffer, ["Location", "Node Type Id", "Address", "City", "State/Province", "Zip/Postal Code"
    //         // , "Rider Transit Time", "Driver Transit Time"
    //     ])) {
    //         throw new CustomError("Invalid column length", 422);
    //     }
    //     const nodeBatchMetaData: Array<Record<string, any>> = await prepareBatchTransitImportData(fileToImport.buffer, ["location", "nodeTypeId", "address", "city", "stateProvince", "zipPostalCode"
    //         // , "riderTransitTime", "driverTransitTime"
    //     ]);
    //     path.resolve(__dirname, "../", "util", "tempFiles", "nodeTemp.json")
    //     await fsPromises.writeFile(path.resolve(__dirname, "../", "util", "tempFiles", "nodeTemp.json"), JSON.stringify(nodeBatchMetaData), {encoding: "utf8"});
    //
    //     const session: SessionDto | null = await this.sessionRepository.findSession({
    //         where: {
    //             sessionToken: sessionToken
    //         },
    //         include: [{
    //             association: "user"
    //         }]
    //     });
    //
    //     const utilProcessFile = process.env.IS_PROD === 'true' ? "nodeBatchImport.process.js" : "nodeBatchImport.process.ts";
    //
    //     ProcessSocket.getInstance().forkProcess(path.join(__dirname, "../", "util", "process", utilProcessFile), "Node", session?.user?.email.trim()!, null, null, "create");
    //
    //     return {status: 200, data: {message: "Nodes import in progress"}};
    // }
    //
    //
    //
    // async getNodesInAreaOfInterest(upperLeftCorner: Array<number>, lowerLeftCorner: Array<number>, upperRightCorner: Array<number>, lowerRightCorner: Array<number>): Promise<Record<string, any>> {
    //
    //     const nodesToDisplay: Array<Record<string, any>> = await findAgencyNodesOfInterestInArea(upperLeftCorner, lowerLeftCorner, upperRightCorner, lowerRightCorner, []);
    //
    //     if (nodesToDisplay.length) {
    //         const totalNodesCount: number = await this.nodeRepository.countNodes({});
    //
    //         return {
    //             status: 200,
    //             data: {
    //                 nodesInArea: nodesToDisplay,
    //                 totalNodeCount: totalNodesCount,
    //                 nodeCountInArea: nodesToDisplay.length
    //             }
    //         };
    //     } else {
    //         return {status: 404, data: {message: "No node found in this area"}};
    //     }
    // }
    //
    // private arrayToDict<T>(arr: T[]): { [key: number]: T } {
    //     const dict: { [key: number]: T } = {};
    //     arr.forEach((value, index) => {
    //         dict[index] = value;
    //     });
    //     return dict;
    // }

    async getAgencyNodeCount(idToSearch: string | undefined, listOutOfServiceNodes: boolean): Promise<Record<string, any>> {
        let nodesCount: number;

        nodesCount = await this.agencyNodeRepository.countAgencyNodes({
            where: {
                ...(idToSearch && {agencyNodeId: {[Op.iLike]: `%${idToSearch.trim()}%`}}),
                ...(listOutOfServiceNodes && {isOutOfService: listOutOfServiceNodes})
            }
        });
        return {status: 200, data: {nodesCount: nodesCount}};
    }

    async getSystemNodeCount(systemNodeIdToSearch: string | undefined): Promise<Record<string, any>> {
        let nodesCount: number;

        nodesCount = await this.systemNodeRepository.countSystemNodes({
            ...(systemNodeIdToSearch && {
                where: literal(`"SystemNode"."system_node_id"::text ILIKE '%${systemNodeIdToSearch}%'`)

            })
        });
        return {status: 200, data: {nodesCount: Math.ceil(nodesCount)}};
    }

    async createAZNode(az3StopData: AZ3StopForm): Promise<Record<string, any>> {
        let newAgencyNodeId: number | null = null;

        try {
            // Step 1: Create agency node in PostgreSQL
            const newNode = await this.agencyNodeRepository.createAgencyNode({
                agencyAccountId: "AZ",
                agencyNodeId: az3StopData.agencyNodeId,
                agencyNodeName: az3StopData.agencyNodeName,
                description: az3StopData.description ?? null,
                latitude: az3StopData.latitude,
                longitude: az3StopData.longitude,
                agencyNodeType: az3StopData.agencyNodeType
            }, {});

            newAgencyNodeId = newNode.id;
        } catch (error: any) {
            throw new CustomError("Error creating az3 agency node", 500)
        }

        // Step 2: Assign to system node (existing logic)
        const [systemNodes, agencyNodes]: [SystemNode[], AgencyNode[]] = await fetchSystemAndAgencyNodesFromDB();
        if (agencyNodes.some(agencyNode => agencyNode.systemParentNode === null)) {
            await createSystemNodes(agencyNodes, systemNodes)
        }

        // Step 3: Refresh Postgres system_node centroid after cluster assignment (not a graph concern)
        if (newAgencyNodeId !== null) {
            const assigned = await this.agencyNodeRepository.findAgencyNodeByPK(newAgencyNodeId, ["systemParentNodeId"]);
            if (assigned?.systemParentNodeId) {
                try {
                    await relocateSystemNodeCentroid(assigned.systemParentNodeId);
                } catch {
                    // Same tolerance as graph sync: PG node exists even if centroid update fails
                }
            }
        }

        // Step 4: Sync to Neo4j (agency node + WALK edges only)
        if (newAgencyNodeId !== null) {
            try {
                await syncAgencyNodeToGraph(newAgencyNodeId);
            } catch (error: any) {
                // Don't throw - allow PostgreSQL changes to persist even if graph sync fails
            }
        }

        return {status: 201, data: {message: "AZ3 Agency Node Created Successfully"}};
    }

    async setSystemNodeOutOfService(systemNodeId: string, cutOffServiceStart: string, cutOffServiceEnd: string): Promise<Record<string, any>> {
        try {
            await this.systemNodeRepository.updateSystemNode({
                serviceCutOffStart: cutOffServiceStart,
                serviceCutOffEnd: cutOffServiceEnd
            }, {
                systemNodeId: systemNodeId
            }, {});
        } catch (error: any) {
            throw new CustomError("Error setting system node out of service", 500)
        }

        // const [systemNodes, agencyNodes]: [SystemNode[], AgencyNode[]] = await fetchSystemAndAgencyNodesFromDB();
        // if (agencyNodes.some(agencyNode => agencyNode.systemParentNode === null)) {
        //     await createSystemNodes(agencyNodes, systemNodes)
        // }
        // await createSystemNodes(agencyNodes, systemNodes);

        return {status: 201, data: {message: "System Node out of service enabled successfully"}};
    }

    async setSystemNodeInService(systemNodeId: string): Promise<Record<string, any>> {
        try {
            await this.systemNodeRepository.updateSystemNode({
                serviceCutOffStart: null,
                serviceCutOffEnd: null
            }, {
                systemNodeId: systemNodeId
            }, {});
        } catch (error: any) {
            // console.log("error", error)
            throw new CustomError("Error restoring system node service", 500)
        }

        // const [systemNodes, agencyNodes]: [SystemNode[], AgencyNode[]] = await fetchSystemAndAgencyNodesFromDB();
        // if (agencyNodes.some(agencyNode => agencyNode.systemParentNode === null)) {
        //     await createSystemNodes(agencyNodes, systemNodes)
        // }
        // await createSystemNodes(agencyNodes, systemNodes);

        return {status: 201, data: {message: "Out of service system Node restored successfully"}};
    }

    async setNodeTemplate(agencyNodeId: number, nodeTemplateId: string): Promise<Record<string, any>> {
        try {
            await this.agencyNodeRepository.updateAgencyNode({
                nodeTemplateId
            }, {
                id: agencyNodeId
            }, {});
        } catch (error: any) {
            // console.log("error", error)
            throw new CustomError("Error setting node template id for agency node", 500)
        }

        // const [systemNodes, agencyNodes]: [SystemNode[], AgencyNode[]] = await fetchSystemAndAgencyNodesFromDB();
        // if (agencyNodes.some(agencyNode => agencyNode.systemParentNode === null)) {
        //     await createSystemNodes(agencyNodes, systemNodes)
        // }
        // await createSystemNodes(agencyNodes, systemNodes);

        return {status: 201, data: {message: "Agency node updated successfully for node template"}};
    }

    async detachNode(id: number): Promise<any> {
        const transaction: Transaction = await sequelize.transaction();
        try {

            // Retrieve the node with the given id
            const node = await this.agencyNodeRepository.findAgencyNodeByPK(id,
                ["id", "latitude", "longitude", "agencyNodeId", "systemParentNodeId", "agencyParentNodeId", "agencyNodeType"],
                [
                    {
                        association: "childAgencyNodes",
                        attributes: ["id", "latitude", "longitude", "systemParentNodeId", "agencyParentNodeId", "agencyNodeType"]
                    }
                ]
            );
            if (!node || ["PLATFORM", "ENTRANCE/EXIT", "GENERIC", "BOARDING_AREA"].includes(node.agencyNodeType)) {
                throw new CustomError(`Invalid node or node type (children can't be detached first)`, 422);
            }

            // Check if the node's systemParentId is not null
            if (node.systemParentNodeId === null) {
                throw new CustomError(`Node isn't assigned to any system node`, 422);
            }

            const detachedNodeSiblings: AgencyNodeDto[] = await this.agencyNodeRepository.findAgencyNodes({
                where: {
                    systemParentNodeId: node.systemParentNodeId,
                    id: {
                        [Op.notIn]: [node, ...(node.childAgencyNodes ?? [])].map(node => node.id)
                    }
                }
            }, {transaction});

            if (!detachedNodeSiblings.length) {
                return {status: 200, data: {message: "Agency node already detached"}};
            }

            let systemNodeCenter: { latitude: number; longitude: number } | false = getCenter(
                [node, ...(node.childAgencyNodes ?? [])].map((node) => {
                    return {latitude: node.latitude!, longitude: node.longitude!};
                })
            );
            if (!systemNodeCenter) {
                throw new CustomError("Internal Server Error", 500);
            }

            const newSystemNodeId: string = v7();
            await this.systemNodeRepository.createSystemNode({
                systemNodeId: newSystemNodeId,
                latitude: systemNodeCenter.latitude,
                longitude: systemNodeCenter.longitude
            }, {}, transaction);
            // Update the systemParentId to new system node id
            await Promise.all([node, ...(node.childAgencyNodes ?? [])].map(async (node) => {
                await this.agencyNodeRepository.updateAgencyNode(
                    {systemParentNodeId: newSystemNodeId},
                    {id: node.id},
                    {transaction}
                );
            }));

            if (detachedNodeSiblings.length) {
                const systemNodeCenter: { latitude: number; longitude: number } | false = getCenter(
                    detachedNodeSiblings.map((childNode) => {
                        return {latitude: childNode.latitude!, longitude: childNode.longitude!};
                    })
                );

                if (!systemNodeCenter) {
                    throw new CustomError("Internal Server Error", 500);
                }
                await this.systemNodeRepository.updateSystemNode({
                    latitude: systemNodeCenter.latitude,
                    longitude: systemNodeCenter.longitude
                }, {
                    systemNodeId: node.systemParentNodeId
                }, {transaction})
            }

            await transaction.commit();
            console.log(`[NODE_SERVICE] PostgreSQL transaction committed. Starting graph sync...`);

            // Sync detachment to Graph Database (Neo4j)
            const detachedNodeIds = [node, ...(node.childAgencyNodes ?? [])].map(detachedNode => detachedNode.id);
            await detachAgencyNodesFromGraph(
                detachedNodeIds,
                node.systemParentNodeId!,
                newSystemNodeId,
                {latitude: systemNodeCenter.latitude, longitude: systemNodeCenter.longitude}
            );

            console.log(`[NODE_SERVICE] ✓ Graph sync completed. Returning success.`);
            return {status: 201, data: {message: "Agency node detached successfully"}};
        } catch (error: any) {
            console.error(`[NODE_SERVICE] ❌ Detachment failed:`, error.message);
            if (!(transaction as any).finished) {
                console.log(`[NODE_SERVICE] Rolling back PostgreSQL transaction...`);
                await transaction.rollback();
            }
            throw new CustomError(error.message, 500)
        }

    }

    async toggleAgencyNodeServiceStatus(id: number): Promise<Record<string, any>> {

        if (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")) {
            // return { status: 422, data: { message: "Another import process already running" } }
            throw new CustomError("Can't toggle status while sync graph process is already running", 422);
        }

        const agencyNode: AgencyNodeDto | null = await this.agencyNodeRepository.findAgencyNodeByPK(id, ["isOutOfService"]);

        if (!agencyNode) {
            throw new CustomError("No Agency Node Found", 404);
        }

        await this.agencyNodeRepository.updateAgencyNode({
            isOutOfService: !agencyNode.isOutOfService
        }, {
            id: id
        });

        // const utilProcessFile = process.env.IS_PROD === 'true' ? "graphSync.process.js" : "graphSync.process.ts";
        // ProcessSocket.getInstance().forkProcess(
        //     path.join(__dirname, "../", "util", "process", utilProcessFile),
        //     "graphSyncProcess", "", ""
        // );

        return {status: 200, data: {message: "Agency Status changed"}};
    }

    async deleteAZNode(id: number): Promise<{ success: boolean; message: string }> {
        const transaction: Transaction = await sequelize.transaction();
        const neo4jSession: Session = Neo4jDriver.getInstance().getDriver().session({database: "neo4j"});
        const agencyNodeIdParam = neo4j.int(id);

        try {
            const node = await this.agencyNodeRepository.findAgencyNodeByPK(id, [
                "id",
                "agencyNodeId",
                "agencyNodeType",
                "systemParentNodeId",
            ]);

            if (!node || node.agencyNodeType !== "STOP(AZ3)") {
                throw new CustomError(`Invalid nodeType or no node found`, 422);
            }

            const tripNodeCount = await this.tripNodeRepository.countTripNodes({
                where: {agencyNodeId: id},
            });
            if (tripNodeCount > 0) {
                await transaction.rollback();
                return {success: false, message: "Selected agency is part of a trip"};
            }

            const systemId = node.systemParentNodeId ?? null;
            const otherChildNodes: AgencyNodeDto[] = systemId
                ? await this.agencyNodeRepository.findAgencyNodes({
                    where: {systemParentNodeId: systemId, id: {[Op.ne]: id}},
                })
                : [];

            // If the stop exists in Neo4j, refuse to delete when it still carries trip-shaped edges (defensive).
            const blocked = await neo4jSession.run(
                `OPTIONAL MATCH (a:agency_nodes {agency_node_id: $agencyNodeId})
                 WITH a
                 WHERE a IS NOT NULL
                   AND (EXISTS { MATCH (a)-[:DRIVE]-() } OR EXISTS { MATCH (a)-[:PATTERN]-() })
                 RETURN 1 AS blocked LIMIT 1`,
                {agencyNodeId: agencyNodeIdParam}
            );
            if (blocked.records.length > 0) {
                await transaction.rollback();
                return {
                    success: false,
                    message:
                        "This stop still has DRIVE or PATTERN edges in Neo4j; remove it from schedules or run a graph rebuild before deleting.",
                };
            }

            await neo4jSession.run(
                `MATCH (a:agency_nodes {agency_node_id: $agencyNodeId})-[w:WALK]-()
                 DELETE w`,
                {agencyNodeId: agencyNodeIdParam}
            );
            await neo4jSession.run(
                `MATCH (a:agency_nodes {agency_node_id: $agencyNodeId})
                 DETACH DELETE a`,
                {agencyNodeId: agencyNodeIdParam}
            );

            await this.agencyNodeRepository.deleteAgencyNode({id}, {transaction});
            await transaction.commit();

            // After commit: centroid must reflect remaining Postgres children only (relocate reads PG, not Neo4j).
            if (systemId && otherChildNodes.length > 0) {
                await relocateSystemNodeCentroid(systemId);
            }

            return {success: true, message: "AZ3 node deleted and system node updated successfully"};
        } catch (error: any) {
            await transaction.rollback();
            return {success: false, message: error.message};
        } finally {
            await neo4jSession.close();
        }
    }

    async updateAzNode(node: { id: string; description: string }): Promise<any> {
        if (!node?.id || !node?.description) {
            throw new CustomError("Invalid node data: Missing ID or description", 400);
        }

        const whereCondition = {id: node.id};
        const agencyNodeToUpdate = {description: node.description};

        await this.agencyNodeRepository.updateAgencyNode(agencyNodeToUpdate, whereCondition);

        return {status: 200, message: "Node description updated successfully"};
    }


}