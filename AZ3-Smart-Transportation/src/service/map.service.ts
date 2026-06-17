import {Session} from "neo4j-driver";
import {neo4jDriver} from "../database_configuration/neo4j.db";
import {sequelize} from "../database_configuration/pg.db";
import {AgencyNodeRepository} from "../database_configuration/repository/agencyNode.repository";
import {SystemNodeRepository} from "../database_configuration/repository/systemNode.repository";
import {AgencyNodeDto, SystemNodeDto} from "../util/interface.utility";
import {
    createWalkEdgesForNewNode,
    findAgencyNodesOfInterestInArea,
    findSystemNodesOfInterestInArea,
    getTravelMetric,
} from "../util/helper.utility";
import {refreshPatternsForTripsTouchingAgencyNodes} from "../util/graphPattern.utility";
import {setAgencySystemNodeIds} from "../util/graphNeo4jAgency.utility";
import {getCenter, getDistance} from "geolib";
import {GeolibInputCoordinates} from "geolib/es/types";
import {Op} from "sequelize";


export class MapService {

    private agencyNodeRepository: AgencyNodeRepository;
    private systemNodeRepository: SystemNodeRepository;


    constructor() {
        this.agencyNodeRepository = new AgencyNodeRepository();
        this.systemNodeRepository = new SystemNodeRepository();
    }

    async displayNodesInAreaOfInterest(
        upperLeftCorner: Array<number>, lowerLeftCorner: Array<number>,
        upperRightCorner: Array<number>, lowerRightCorner: Array<number>,
        agenciesFilterListStr: string, nodeTypeFilterListStr: string,
        excludeTripLessNodes: boolean,
        showHubNodes: boolean, excludeParentAgencyNodes: boolean
    ): Promise<Record<string, any>> {


        let systemNodesToDisplay: Array<SystemNodeDto> = [];
        let agencyNodesToDisplay: Array<AgencyNodeDto> = [];

        if (nodeTypeFilterListStr.split(",").map(nodeType => nodeType.trim()).filter((nodeType) => {
            return ["STOP(AZ3)", "STOP(AGENCY)", "PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC", "BOARDING_AREA"].includes(nodeType);
        }).length) {
            agencyNodesToDisplay = await findAgencyNodesOfInterestInArea(
                [
                    upperRightCorner as [number, number], lowerRightCorner as [number, number], lowerLeftCorner as [number, number], upperLeftCorner as [number, number], upperRightCorner as [number, number]
                ],
                agenciesFilterListStr.split(",").map(agency => agency.trim()),
                nodeTypeFilterListStr.split(",").map(nodeType => nodeType.trim()).filter((nodeType) => {
                    return ["STOP(AZ3)", "STOP(AGENCY)", "PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC", "BOARDING_AREA"].includes(nodeType);
                }), excludeTripLessNodes, showHubNodes, excludeParentAgencyNodes
            )

        }

        if (nodeTypeFilterListStr.split(",").map(nodeType => nodeType.trim()).includes("SYSTEM_NODE")) {
            systemNodesToDisplay = await findSystemNodesOfInterestInArea(
                [
                    upperRightCorner as [number, number], lowerRightCorner as [number, number], lowerLeftCorner as [number, number], upperLeftCorner as [number, number], upperRightCorner as [number, number]
                ],
            );

            systemNodesToDisplay.forEach((systemNode: SystemNodeDto) => {
                systemNode.childAgencyNodes = agencyNodesToDisplay.filter((agencyNode: AgencyNodeDto) => {
                    return systemNode.systemNodeId === agencyNode.systemParentNodeId;
                });
            });

            // agencyNodesToDisplay = [];
        }

        const totalAgencyNodesCount: number = await this.agencyNodeRepository.countAgencyNodes({});
        const totalSystemNodesCount: number = await this.systemNodeRepository.countSystemNodes({});

        return {
            status: 200,
            data: {
                agencyNodesInArea: nodeTypeFilterListStr.split(",").map(nodeType => nodeType.trim()).includes("SYSTEM_NODE") ? [] : agencyNodesToDisplay,
                systemNodesInArea: systemNodesToDisplay,
                totalSystemNodesCount,
                totalAgencyNodesCount,
                systemNodeCountInArea: systemNodesToDisplay.length,
                agencyNodeCountInArea: agencyNodesToDisplay.length

            }
        };
    }

    async displayNodesInRadius(
        currentLatitude: number, currentLongitude: number,
        agenciesFilterListStr: string, requiredRadiusDistance: number
    ): Promise<Record<string, any>> {

        let agencyNodesToDisplay: Array<AgencyNodeDto> = await new AgencyNodeRepository().findAgencyNodes({
            where: {
                [Op.and]: [
                    {
                        agencyNodeType: {
                            [Op.in]: ["STATION", "STOP(AGENCY)", "STOP(AZ3)"]
                        }
                    },
                    {
                        agencyAccountId: {
                            [Op.in]: agenciesFilterListStr.split(",").map(agency => agency.trim()).length ? agenciesFilterListStr.split(",").map(agency => agency.trim()).map((agencyId: string) => agencyId) : agenciesFilterListStr.split(",").map(agency => agency.trim())
                        }
                    }
                ]
            }
        });

        agencyNodesToDisplay = agencyNodesToDisplay.filter((agencyNode: AgencyNodeDto) => {
            return getDistance(
                {latitude: currentLatitude, longitude: currentLongitude} as GeolibInputCoordinates,
                {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates
            ) < requiredRadiusDistance
        });

        return {
            status: 200,
            data: {
                agencyNodeCountInArea: agencyNodesToDisplay.length,
                agencyNodesInRadius: agencyNodesToDisplay

            }
        };
    }

    async calculateDistanceBetweenNodes(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number): Promise<Record<string, any>> {

        const crowLineDistance: number = getDistance(
            {latitude: latitudeA, longitude: longitudeA} as GeolibInputCoordinates,
            {latitude: latitudeB, longitude: longitudeB} as GeolibInputCoordinates,
        );

        const walkingDistance: number =
            (await getTravelMetric({
                origin: {latitude: latitudeA, longitude: longitudeA},
                destination: {latitude: latitudeB, longitude: longitudeB},
                mode: "foot",
                provider: "osrm",
                snap: true,
                fallbackPolicy: "crow",
            })).distanceMeters ?? -1;
        return {
            status: 200,
            data: {crowLineDistance, walkingDistance}
        };
    }

    async mergeSystemNodes(sourceNodeId: string, targetNodeId: string): Promise<Record<string, any>> {
        console.log(`[MERGE_SYSTEM_NODES] Starting merge: Source(${sourceNodeId}) -> Target(${targetNodeId})`);
        const session: Session = neo4jDriver.session({database: "neo4j"});

        try {
            const [sourceNode, targetNode] = await Promise.all([
                this.systemNodeRepository.findSystemNodeByPK(sourceNodeId),
                this.systemNodeRepository.findSystemNodeByPK(targetNodeId),
            ]);

            if (!sourceNode || !targetNode) {
                console.error(`[MERGE_SYSTEM_NODES] Error: One or both system nodes not found`);
                return {status: 404, data: {message: "One or both system nodes not found"}};
            }

            const [movers, stayees] = await Promise.all([
                this.agencyNodeRepository.findAgencyNodes({where: {systemParentNodeId: sourceNodeId}}),
                this.agencyNodeRepository.findAgencyNodes({where: {systemParentNodeId: targetNodeId}}),
            ]);

            console.log(`[MERGE_SYSTEM_NODES] Found ${movers.length} mover(s) and ${stayees.length} stayee(s)`);

            const sequelizeTx = await sequelize.transaction();

            try {
                if (movers.length > 0) {
                    await this.agencyNodeRepository.updateAgencyNode(
                        {systemParentNodeId: targetNodeId},
                        {systemParentNodeId: sourceNodeId},
                        {},
                        sequelizeTx
                    );
                }

                const mergedCoords = [...movers, ...stayees]
                    .filter(n => n.latitude != null && n.longitude != null)
                    .map(n => ({latitude: n.latitude!, longitude: n.longitude!}));
                const centroid = mergedCoords.length > 0 ? getCenter(mergedCoords) : false;
                if (centroid) {
                    await this.systemNodeRepository.updateSystemNode(
                        {latitude: centroid.latitude, longitude: centroid.longitude},
                        {systemNodeId: targetNodeId},
                        {transaction: sequelizeTx}
                    );
                }

                await this.systemNodeRepository.deleteSystemNode(
                    {where: {systemNodeId: sourceNodeId}},
                    sequelizeTx
                );

                const neo4jTx = session.beginTransaction();
                try {
                    if (movers.length > 0 && stayees.length > 0) {
                        for (const mover of movers) {
                            await createWalkEdgesForNewNode(neo4jTx as unknown as Session, mover, stayees);
                        }
                    }

                    if (movers.length > 0) {
                        await setAgencySystemNodeIds(neo4jTx, movers.map(m => m.id), targetNodeId);
                    }

                    await neo4jTx.commit();
                    await sequelizeTx.commit();
                } catch (error: any) {
                    console.error(`[MERGE_SYSTEM_NODES] Neo4j transaction error:`, error);
                    await neo4jTx.rollback();
                    throw error;
                }

                const moverIds = movers.map(m => m.id);
                let patternRefreshError: string | undefined;
                if (moverIds.length > 0) {
                    try {
                        await refreshPatternsForTripsTouchingAgencyNodes(session, moverIds);
                    } catch (e: any) {
                        console.error(`[MERGE_SYSTEM_NODES] Pattern refresh failed:`, e);
                        patternRefreshError = e?.message ?? String(e);
                    }
                }

                console.log(`[MERGE_SYSTEM_NODES] Merge complete`);
                return {
                    status: 200,
                    data: {
                        message: patternRefreshError
                            ? "Nodes merged; pattern refresh failed — run graph sync if needed"
                            : "Nodes merged successfully",
                        affectedAgencyNodes: movers.length,
                        targetSystemNodeId: targetNodeId,
                        ...(patternRefreshError && {patternRefreshError}),
                    },
                };
            } catch (error: any) {
                console.error(`[MERGE_SYSTEM_NODES] Merge failed:`, error);
                if (!(sequelizeTx as any).finished) {
                    await sequelizeTx.rollback();
                }
                return {
                    status: 500,
                    data: {
                        message: "Unable to merge system nodes",
                        error: error.message,
                    },
                };
            }
        } finally {
            await session.close();
        }
    }

    // async displayMapRouteWithIntermediateNodesBetweenPoints(originPoint: Record<string, number>, destinationPoint: Record<string, number>, _sessionToken: string): Promise<Record<string, any>> {

    //     const parallelLinePoints: Array<Record<string, number>> = await findParallelLinePoints(originPoint, destinationPoint);
    //     let nodesInAreaOfInterest: Array<Record<string, any>> = await findNodesOfInterestInArea(Object.values(parallelLinePoints[0]), Object.values(parallelLinePoints[1]), Object.values(parallelLinePoints[2]), Object.values(parallelLinePoints[3]), [])
    //     const routeInfo: Record<string, any> = await getRouteDetailsByOSRM(originPoint, destinationPoint);

    //     const waypointNodes: Array<Record<string, any>> = [];

    //     await Promise.all(nodesInAreaOfInterest.map(async (nodeInArea, i: number) => {
    //         await Promise.all(routeInfo.routes[0].legs[0].steps.map(async (step: any, _routeIndex: number) => {
    //             let subRoutePointsGIS: Array<[number, number]> = step.geometry.coordinates;

    //             let waypointStart: [number, number] = subRoutePointsGIS[0]
    //             let waypointEnd: [number, number] = subRoutePointsGIS[step.geometry.coordinates.length - 1];
    //             waypointNodes.push({'waypointStart': waypointStart, 'waypointEnd': waypointEnd});

    //             let calculatedintermediateNode: Record<string, any> = getDistances(waypointStart, waypointEnd, nodeInArea, subRoutePointsGIS);

    //             if (calculatedintermediateNode.intercepted === true) {
    //                 if (Object.keys(nodesInAreaOfInterest[i]).includes('isWaypoint')) {
    //                     if (nodesInAreaOfInterest[i].distance > calculatedintermediateNode.distance) {
    //                         nodesInAreaOfInterest[i].distance = calculatedintermediateNode.distance;
    //                     }
    //                 } else {
    //                     nodesInAreaOfInterest[i] = {
    //                         'isWaypoint': true,
    //                         'distance': calculatedintermediateNode.distance, ...nodesInAreaOfInterest[i]
    //                     };
    //                 }
    //             }
    //         }));
    //     }));

    //     // const session: SessionDto | null = await this.sessionRepository.findSession({
    //     //     where: {
    //     //         sessionToken: sessionToken
    //     //     },
    //     //     include: [{
    //     //         association: "user"
    //     //     }]
    //     // });
    //     // if (!session) {
    //     //     throw new CustomError("Session not found", 404);
    //     // }

    //     // nodesInAreaOfInterest = formatNodeData(nodesInAreaOfInterest, session.user?.waypointDistance!);
    //     nodesInAreaOfInterest = formatNodeData(nodesInAreaOfInterest, 1609.34);

    //     return {
    //         status: 200,
    //         data: {"intermediateNodes": nodesInAreaOfInterest, "osrmRoute": routeInfo, "GISWaypoints": waypointNodes}
    //     };
    // }

    // async getWaypointDistance(sessionToken: string): Promise<Record<string, any>> {
    //     const session: SessionDto | null = await this.sessionRepository.findSession({
    //         where: {
    //             sessionToken: sessionToken
    //         },
    //         include: [{
    //             association: "user"
    //         }]
    //     });
    //     if (!session) {
    //         throw new CustomError("Session not found", 404);
    //     }
    //     return { status: 200, data: { waypointDistance: session.user?.waypointDistance } };
    // }

    // async setWaypointDistance(waypointDistance: number, sessionToken: string): Promise<Record<string, any>> {
    //     const session: SessionDto | null = await this.sessionRepository.findSession({
    //         where: {
    //             sessionToken: sessionToken
    //         },
    //         include: [{
    //             association: "user"
    //         }]
    //     });
    //     if (!session) {
    //         throw new CustomError("Session not found", 404);
    //     }

    //     await this.userRepository.updateUser({
    //         waypointDistance: waypointDistance
    //     }, {
    //         email: session.user?.email.trim()
    //     });

    //     return { status: 200, data: { message: "Updated successfullt" } }
    // }

    // async displayMapNearestNode(coordinateData: CoordinateDto): Promise<Record<string, any>> {

    //     const smallestDistanceCoordinateData: Record<string, any> = await findNearestNode(coordinateData, undefined, true);

    //     if (smallestDistanceCoordinateData.distance === Infinity) {
    //         throw new CustomError("No Node Found", 404);
    //     }

    //     return {
    //         status: 200, data: {
    //             distance: smallestDistanceCoordinateData.distance,
    //             coordinates: {
    //                 latitude: smallestDistanceCoordinateData.smallestDistanceNode.lat,
    //                 longitude: smallestDistanceCoordinateData.smallestDistanceNode.long
    //             }
    //         }
    //     };
    // }

    // async display511StopsPlatforms(descriptionFilterListStr: string, distance: number): Promise<Record<string, any>> {
    //     // Read file and cache the filters
    //     let stops: Array<Array<any>> = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../", "util", "tempFiles", "stops.json"), 'utf-8'));

    //     if (descriptionFilterListStr !== "ALL") {
    //         let filters = new Set(descriptionFilterListStr.split(",").map(desc => desc.trim()));
    //         // filters = new Set<string>(["AC", "CE", "BA", "CT", "SS", "CM", "CC", "MA", "PE", "SM", "SR", "SA", "SC", "SF"])
    //         // First pre-filter valid stops
    //         stops = stops.filter((stop: any) => filters.has(stop[4]));
    //     }
    //     // Then group filtered stops by name and average their coordinates
    //     const stopsByName = new Map<string, Array<any>>();

    //     // let testStops: Array<any> = [];

    //     // Group valid stops with the same name
    //     for (const stop of stops) {
    //         const stopName: string = stop[2];
    //         const agencyName: string = stop[4];

    //         let normalizedStopName: string = stopName.replace(/\band\b/i, "&");
    //         let reverseStopName: string = normalizedStopName.split("&").map((s: string) => s.trim()).reverse().join(" & ");
    //         if (!stopsByName.has(normalizedStopName.concat(agencyName))
    //             // ){
    //             && !stopsByName.has(reverseStopName.concat(agencyName))) {
    //             stopsByName.set(normalizedStopName.concat(agencyName), []);
    //         }
    //         if (stopsByName.has(normalizedStopName.concat(agencyName))) {
    //             stopsByName.get(normalizedStopName.concat(agencyName))!.push(stop);
    //         } else if (stopsByName.has(reverseStopName.concat(agencyName))) {
    //             stopsByName.get(reverseStopName.concat(agencyName))!.push(stop);
    //         }
    //     }

    //     // Process and average coordinates for stops with same name
    //     const processedStops: Array<any> = [];
    //     for (const [_, sameNameStops] of stopsByName) {
    //         if (sameNameStops.length === 1) {
    //             processedStops.push(sameNameStops[0]);
    //             // testStops.push(sameNameStops[0])

    //         } else {

    //             let longSum = 0;
    //             let latSum = 0;
    //             const count = sameNameStops.length;

    //             // Calculate average coordinates
    //             for (const stop of sameNameStops) {
    //                 longSum += stop[0];
    //                 latSum += stop[1];

    //             }

    //             // Create new averaged stop entry
    //             const averagedStop = [...sameNameStops[0]];
    //             averagedStop[0] = longSum / count;
    //             averagedStop[1] = latSum / count;

    //             processedStops.push(averagedStop);
    //             // testStops.push(averagedStop)
    //         }
    //     }

    //     const groupedStops: Array<Array<any>> = [];
    //     const excluded = new Set<number>();
    //     const stopsLength = processedStops.length;

    //     // Process groups
    //     for (let idxA = 0; idxA < stopsLength; idxA++) {
    //         if (excluded.has(idxA)) continue;

    //         const nearbyStops = new Set<number>([idxA]);
    //         const stopA = processedStops[idxA];
    //         const [longitudeA, latitudeA] = [stopA[0], stopA[1]];

    //         for (let idxB = idxA + 1; idxB < stopsLength; idxB++) {
    //             if (excluded.has(idxB) || nearbyStops.has(idxB)) continue;

    //             const stopB = processedStops[idxB];
    //             if (getDistance(
    //                 {latitude: latitudeA, longitude: longitudeA},
    //                 {latitude: stopB[1], longitude: stopB[0]}
    //             ) <= distance) {
    //                 nearbyStops.add(idxB);
    //             }
    //         }

    //         if (nearbyStops.size > 1) {
    //             let latSum = 0;
    //             let longSum = 0;

    //             let mergedNodeName: Set<string> = new Set<string>();
    //             let mergedNodeAgency: Set<string> = new Set<string>();

    //             const size = nearbyStops.size;

    //             // Batch coordinate calculations
    //             for (const idx of nearbyStops) {
    //                 const stop = processedStops[idx];
    //                 longSum += stop[0];
    //                 latSum += stop[1];

    //                 mergedNodeName = mergedNodeName.add(stop[2]);
    //                 mergedNodeAgency = mergedNodeAgency.add(stop[4])

    //                 excluded.add(idx);
    //             }

    //             groupedStops.push([
    //                 longSum / size,
    //                 latSum / size,
    //                 Array.from(mergedNodeName).join(" || "),
    //                 Array.from(mergedNodeAgency).join(" || ")
    //             ]);
    //         }
    //     }

    //     // Filter remaining stops
    //     const requestedStops = processedStops.filter((_, idx) => !excluded.has(idx));

    //     return {
    //         status: 200,
    //         data: {requestedStops, grouped: groupedStops}
    //     };
    // }

    // async display511Stations(descriptionFilterListStr: string, distanceThreshold: number): Promise<Record<string, any>> {
    //     let stations: Array<Array<any>> = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../", "util", "tempFiles", `stations.json`), 'utf-8'));
    //     // const distanceThreshold: number = 250;

    //     if (descriptionFilterListStr !== "ALL") {
    //         let filters: Array<string> = descriptionFilterListStr.split(",").map(description => description.trim())

    //         stations = stations.filter((station: Array<any>) => {
    //             return filters.includes(station[3]);
    //         });
    //     }

    //     const mergedNodes: Array<Array<any>> = [];
    //     let excludedNodes: Set<number> = new Set<number>();

    //     stations.forEach((nodeA: Array<any>, idxA: number) => {
    //         const [latitudeA, longitudeA, _nameA, _agencyA] = nodeA;

    //         if (!excludedNodes.has(idxA)) {
    //             excludedNodes.add(idxA)
    //             let nodeIndexToGroup: Array<number> = [idxA];

    //             stations.forEach((nodeB: Array<any>, idxB: number) => {
    //                 const [latitudeB, longitudeB, _nameB, _agencyB] = nodeB;

    //                 if (!excludedNodes.has(idxB)
    //                     // && _agencyA !== _agencyB
    //                 ) {

    //                     if (getDistance(
    //                         {latitude: latitudeA, longitude: longitudeA},
    //                         {latitude: latitudeB, longitude: longitudeB}
    //                     ) <= distanceThreshold) {
    //                         nodeIndexToGroup.push(idxB);
    //                         excludedNodes.add(idxB)
    //                     }
    //                 }
    //             });
    //             if (nodeIndexToGroup.length > 1) {
    //                 let avgLatitude: number = 0.0;
    //                 let avgLongitude: number = 0.0;
    //                 let mergedNodeName: Set<string> = new Set<string>();
    //                 let mergedNodeAgency: Set<string> = new Set<string>();

    //                 nodeIndexToGroup.forEach((idx: number, _index: number) => {
    //                     avgLatitude += stations[idx][0];
    //                     avgLongitude += stations[idx][1];
    //                     mergedNodeName = mergedNodeName.add(stations[idx][2]);
    //                     mergedNodeAgency = mergedNodeAgency.add(stations[idx][3])
    //                 });

    //                 avgLatitude /= nodeIndexToGroup.length;
    //                 avgLongitude /= nodeIndexToGroup.length;
    //                 mergedNodes.push([avgLatitude, avgLongitude, Array.from(mergedNodeName).join(" || "), Array.from(mergedNodeAgency).join(" || ")]);

    //             } else {
    //                 mergedNodes.push(stations[nodeIndexToGroup[0]]);
    //             }
    //         }
    //     });

    //     return {
    //         status: 200,
    //         data: {requestedStations: mergedNodes}
    //     };
    // }
}