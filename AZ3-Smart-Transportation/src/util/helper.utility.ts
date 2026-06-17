import dotenv from "dotenv";
import bcrypt from "bcrypt";
import crypto from "crypto";
import http from "http";
import https from "https";
import axios, {AxiosResponse} from "axios";
import {literal, Op, Transaction} from "sequelize";
import {
    AgencyNodeDto,
    Coordinate,
    OperationType,
    RouteLineInput,
    RouteLineResult,
    SystemNodeDto,
    TravelMetricInput,
    TravelMetricResult,
    TravelMode,
    TravelProvider,
    WeekdayPattern
} from "./interface.utility";
import {createReadStream} from "streamifier";
import csvParser from "csv-parser";
import {SystemNodeRepository} from "../database_configuration/repository/systemNode.repository";
import {DateTime, Interval} from "luxon";
import AdmZip from "adm-zip";
import fs from "fs/promises";
import * as fsSync from "fs";
import path from "path";
import {AgencyNode, SystemNode} from "./GTFS/class.utility";
import {getCenter, getDistance} from "geolib";
import {GeolibInputCoordinates} from "geolib/es/types";
import {sequelize} from "../database_configuration/pg.db";
import {Session} from "neo4j-driver";
import {neo4jDriver} from "../database_configuration/neo4j.db";
import {Twilio} from "twilio";
import {MessageInstance} from "twilio/lib/rest/api/v2010/account/message";
import * as turf from "@turf/turf";
import {Feature, MultiPolygon, Polygon, Position} from 'geojson';
import {AgencyNodeRepository} from "../database_configuration/repository/agencyNode.repository";
import {v7} from "uuid";
import {DBSummaryService} from "../service/dbsummary.service";
import ProcessSocket from "./socketProcess.utility";
import {decode as decodePolyline} from "@googlemaps/polyline-codec";
import {AccountRepository} from "../database_configuration/repository/account.repository";
import {refreshPatternsForTripsTouchingAgencyNodes} from "./graphPattern.utility";
import {deleteWalkEdgesFromNodesToOutsiders, setAgencySystemNodeIds} from "./graphNeo4jAgency.utility";
import {CROW_DRIVE_SPEED_MPS, CROW_WALK_SPEED_MPS} from "./shared/travel.constants";

dotenv.config({quiet: true});

// Disable keep-alive so Node v22 does not pool sockets across concurrent
// requests, which causes follow-redirects to pile up error listeners on the
// same socket and trigger MaxListenersExceededWarning.
const localHttpAgent = new http.Agent({keepAlive: false});
const externalHttpsAgent = new https.Agent({keepAlive: false});


/**
 * Sync agency node detachment to Neo4j (canonical schema: agency_nodes, WALK, DRIVE, PATTERN only).
 *
 * @param nodeIds - Every agency node PK moving to the new system. The caller must pass the full set
 *                 (e.g. station + platforms); this helper does not re-fetch child rows from Postgres.
 * @param oldSystemNodeId - Previous system id (for logs); Postgres centroids are updated in the service before this runs.
 * @param newSystemNodeId - Value written to `agency_nodes.system_node_id` in Neo4j for those nodes.
 * @param _newSystemCoords - Optional; kept for backward-compatible call sites (Postgres owns centroid).
 */
export async function detachAgencyNodesFromGraph(
    nodeIds: number[],
    _oldSystemNodeId: string,
    newSystemNodeId: string,
    _newSystemCoords?: { latitude: number; longitude: number }
): Promise<void> {
    if (nodeIds.length === 0) return;

    // console.log(
    //     `[DETACH_AGENCY_NODE] Neo4j: move [${nodeIds.join(",")}] system ${oldSystemNodeId} → ${newSystemNodeId}`
    // );

    const session: Session = neo4jDriver.session({database: "neo4j"});

    try {
        const tx = session.beginTransaction();
        try {
            await deleteWalkEdgesFromNodesToOutsiders(tx, nodeIds);
            await setAgencySystemNodeIds(tx, nodeIds, newSystemNodeId);

            await tx.commit();
        } catch (error) {
            await tx.rollback();
            throw error;
        }

        await refreshPatternsForTripsTouchingAgencyNodes(session, nodeIds);
    } finally {
        await session.close();
    }
}

export async function generatePasswordHash(password: string): Promise<string> {
    try {
        const generatedHash: any = await bcrypt.hash(password, 10);
        return generatedHash.toString();
    } catch (error: any) {
        throw error;
    }
}

export async function comparePasswordHash(loginPassword: string, userPassword: string): Promise<boolean> {
    return await bcrypt.compare(loginPassword, userPassword);
}

export function generateRandomToken(tokenLength: number = 32): string {
    return (crypto.randomBytes(tokenLength)).toString("hex");
}

export function isValidFileHeader(fileBuffer: Buffer, columnsToValidate: Array<string>): boolean {
    const header: Array<string> = fileBuffer.toString().trim().split("\n").slice(0, 1)[0].split(",");
    return !(header.length !== columnsToValidate.length || (header.filter((col_name, index) => columnsToValidate[index] !== col_name.trim())).length !== 0);
}

export function parseCSV(fileBuffer: Buffer): Promise<Array<Record<string, any>>> {
    return new Promise((resolve, reject) => {
        const results: Array<Record<string, any>> = [];
        const bufferStream = createReadStream(fileBuffer);

        bufferStream
            .pipe(csvParser())
            .on('data', (data) => results.push(data))
            .on('end', () => resolve(results))
            .on('error', (error) => reject(error));
    });
}

export async function findAgencyNodesOfInterestInArea(
    polygonBounds: Array<[number, number]>,
    agencyFilterList: Array<string>, nodeTypeFilterList: Array<string>,
    excludeTripLessNodes: boolean, showHubNodes: boolean = false, excludeParentAgencyNodes: boolean = false
): Promise<Array<AgencyNodeDto>> {

    const polygonWKT = `POLYGON((${polygonBounds.map(([lon, lat]) => `${lon} ${lat}`).join(',')}))`;

    let whereConditions = [
        sequelize.literal(`ST_Within(geom, ST_GeomFromText('${polygonWKT}', 4326))`),
        ...(nodeTypeFilterList.length > 0
            ? [{agency_node_type: {[Op.in]: nodeTypeFilterList}}]
            : []),
        ...(agencyFilterList.length > 0
            ? [{agency_account_id: {[Op.in]: agencyFilterList}}]
            : []),
        ...(showHubNodes
            ? [{'$nodeTemplate.priority$': 1}]
            : [])
    ];


    if (excludeTripLessNodes) {
        //     // whereConditions.push(
        //     //     literal(`
        //     //         EXISTS (
        //     //             SELECT 1
        //     //             FROM trip_nodes tn
        //     //             WHERE tn.agency_node_id = "AgencyNode".id
        //     //         )
        //     //     `))
    }

    if (excludeParentAgencyNodes) {
        whereConditions.push(
            literal(`
                NOT EXISTS (
                    SELECT 1
                    FROM agency_nodes an
                    WHERE an.agency_parent_node_id = "AgencyNode".id
                )
            `)
        );
    }
    return await new AgencyNodeRepository().findAgencyNodes({
        //  return await new SystemNodeRepository().findNodes({
        where: {
            [Op.and]: whereConditions
        },
        include: [
            {
                association: "nodeTemplate",
                attributes: ["riderTransitTime", "driverTransitTime", "priority"]
            }
        ]
    });
}

export async function findSystemNodesOfInterestInArea(
    polygonBounds: Array<[number, number]>
    // agencyFilterList: Array<string>, nodeTypeFilterList: Array<string>
): Promise<Array<SystemNodeDto>> {

    const polygonWKT = `POLYGON((${polygonBounds.map(([lon, lat]) => `${lon} ${lat}`).join(',')}))`;


    return await new SystemNodeRepository().findSystemNodes({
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
            exclude: ["serviceCutOffStart", "serviceCutOffEnd", "n2nCalculated"]
        },
        where: sequelize.literal(`ST_Within(geom, ST_GeomFromText('${polygonWKT}', 4326))`),

        // ,
        // include: [
        //     {
        //         association: "childAgencyNodes",
        //         required: false,
        //         where: {
        //             agencyNodeType: {
        //                 [Op.in]: nodeTypeFilterList
        //             },
        //             agencyAccountId: {
        //                 [Op.in]: agencyFilterList.length ? agencyFilterList.map((agencyId: string) => agencyId) : nodeTypeFilterList
        //             },
        //             [Op.and]: [
        //                 literal(`((${lowerLeftCorner[0]} - ${upperLeftCorner[0]}) * ("childAgencyNodes"."longitude" - ${upperLeftCorner[0]})) + ((${lowerLeftCorner[1]} - ${upperLeftCorner[1]}) * ("childAgencyNodes"."latitude" - ${upperLeftCorner[1]})) >= 0`),
        //                 literal(`((${lowerLeftCorner[0]} - ${upperLeftCorner[0]}) * ("childAgencyNodes"."longitude" - ${upperLeftCorner[0]})) + ((${lowerLeftCorner[1]} - ${upperLeftCorner[1]}) * ("childAgencyNodes"."latitude" - ${upperLeftCorner[1]})) <= ((${lowerLeftCorner[0]} - ${upperLeftCorner[0]}) * (${lowerLeftCorner[0]} - ${upperLeftCorner[0]})) + ((${lowerLeftCorner[1]} - ${upperLeftCorner[1]}) * (${lowerLeftCorner[1]} - ${upperLeftCorner[1]}))`),
        //                 literal(`((${upperRightCorner[0]} - ${lowerLeftCorner[0]}) * ("childAgencyNodes"."longitude" - ${lowerLeftCorner[0]})) + ((${upperRightCorner[1]} - ${lowerLeftCorner[1]}) * ("childAgencyNodes"."latitude" - ${lowerLeftCorner[1]})) >= 0`),
        //                 literal(`((${upperRightCorner[0]} - ${lowerLeftCorner[0]}) * ("childAgencyNodes"."longitude" - ${lowerLeftCorner[0]})) + ((${upperRightCorner[1]} - ${lowerLeftCorner[1]}) * ("childAgencyNodes"."latitude" - ${lowerLeftCorner[1]})) <= ((${upperRightCorner[0]} - ${lowerLeftCorner[0]}) * (${upperRightCorner[0]} - ${lowerLeftCorner[0]})) + ((${upperRightCorner[1]} - ${lowerLeftCorner[1]}) * (${upperRightCorner[1]} - ${lowerLeftCorner[1]}))`)
        //             ]
        //         }
        //     }
        // ]
    });
}

export async function findNodesOfInterestInAreaWithinRange(
    routeOriginNode: AgencyNodeDto, routeDestinationNode: AgencyNodeDto,
    nodeTypeFilter: Array<string> = [], routeLineCoordinates: { longitude: number, latitude: number }[]
): Promise<Record<string, any>[]> {

    // console.log(routeLineCoordinates.map(p => `${p!.latitude},${p!.longitude}`).join(", "))

    const parallelLinePoints: {
        longitude: number,
        latitude: number
    }[] = createRouteCorridor(routeLineCoordinates, 500);

    // console.log(parallelLinePoints.map(p => `${p!.latitude},${p!.longitude}`).join(", "))

    let nodesInAreaOfInterest: Array<Record<string, any>> = await findAgencyNodesOfInterestInArea(
        parallelLinePoints.map(boundingBoxPoint => [boundingBoxPoint.longitude, boundingBoxPoint.latitude]),
        [], nodeTypeFilter, true
    );

    // console.log(nodesInAreaOfInterest.length)

    const routeLine = turf.lineString(routeLineCoordinates.map(p => [p.longitude, p.latitude]));

    let accessibleNodes: Array<Record<string, any>> = [];

    for (const node of nodesInAreaOfInterest) {
        if (!node || node.id === routeOriginNode.id || node.id === routeDestinationNode.id) continue;

        const point = turf.point([node.longitude, node.latitude]);
        const snapped = turf.nearestPointOnLine(routeLine, point, {units: "meters"});

        const nearestPoint = {
            longitude: snapped.geometry.coordinates[0],
            latitude: snapped.geometry.coordinates[1]
        };
        // Walking distance using OSRM
        const walkDistance =
            (await getTravelMetric({
                origin: {latitude: node.latitude, longitude: node.longitude},
                destination: nearestPoint,
                mode: "foot",
                provider: "osrm",
                snap: true,
                fallbackPolicy: "crow",
            })).durationSeconds;

        const driveDistanceDurationFromOriginToNode = await getTravelMetric({
            origin: {latitude: routeOriginNode.latitude, longitude: routeOriginNode.longitude},
            destination: {latitude: node.latitude, longitude: node.longitude},
            mode: "car",
            provider: "osrm",
            snap: true,
            fallbackPolicy: "crow",
        });

        // 🔹 NEW: Compute segment bearing and bearing to node
        const segmentStart = routeLine.geometry.coordinates[snapped.properties.index];
        const segmentEnd = routeLine.geometry.coordinates[snapped.properties.index === routeLine.geometry.coordinates.length - 1 ? 1 : snapped.properties.index + 1];

        const segmentBearing = turf.bearing(turf.point(segmentStart), turf.point(segmentEnd));
        const bearingToNode = turf.bearing(
            turf.point([snapped.geometry.coordinates[0], snapped.geometry.coordinates[1]]),
            turf.point([node.longitude, node.latitude])
        );

        function isRightOfLine(segmentBearing: number, bearingToNode: number) {
            let diff = (bearingToNode - segmentBearing + 360) % 360;
            return diff > 0 && diff < 180; // Right-hand side
        }

        const onRightSide = isRightOfLine(segmentBearing, bearingToNode);

        // 🔹 Modified condition: must be close AND on right side
        if (walkDistance != null && walkDistance <= 300 && onRightSide) {
            accessibleNodes.push({
                ...node,
                isWaypoint: true,
                distance: driveDistanceDurationFromOriginToNode.distanceMeters,
                duration: driveDistanceDurationFromOriginToNode.durationSeconds,
                along: snapped.properties.location
            });
        }
    }

    // Sort in travel order
    accessibleNodes.sort((a, b) => {
        // if (a.distance !== b.distance) {
        return a.duration - b.duration;
        // }
        // return a.along - b.along; // compare by along if distance is the same
    });

    return accessibleNodes;
}

/**
 * Creates a buffered convex hull bounding box around a set of route coordinates.
 * @param routeCoordinates - Array of coordinate objects with longitude and latitude.
 * @param bufferDistanceMeters - Buffer distance in meters (default: 1).
 * @param simplifyToleranceMeters
 * @returns Promise resolving to an array of coordinate objects forming the buffered convex hull.
 * @throws Error if convex hull or buffer cannot be created.
 */
export function createRouteCorridor(
    routeCoordinates: Array<{ longitude: number; latitude: number }>,
    bufferDistanceMeters: number = 250,
    simplifyToleranceMeters: number = 0
): Array<{ longitude: number; latitude: number }> {
    if (!routeCoordinates?.length || routeCoordinates.length < 2) {
        throw new Error('At least two coordinates are required to create a buffer');
    }

    const coords: [number, number][] = routeCoordinates.map(({longitude, latitude}) => [longitude, latitude]);
    const line = turf.lineString(coords);

    // buffer distance in km
    const bufferKm = bufferDistanceMeters / 1000;
    const buffered = turf.buffer(line, bufferKm, {
        units: 'kilometers',
        steps: 64
    }) as Feature<Polygon | MultiPolygon>;

    if (!buffered.geometry) throw new Error('Buffer failed');

    let outerRing: [number, number][] = [];

    const geom = buffered.geometry as Polygon | MultiPolygon;

    if (geom.type === 'Polygon') {
        // outer ring only
        outerRing = geom.coordinates[0].map(pos => [pos[0], pos[1]] as [number, number]);
    } else if (geom.type === 'MultiPolygon') {
        // pick the largest polygon by area
        let largest: Position[][] = geom.coordinates[0];
        let maxArea = turf.area(turf.polygon(largest));

        // Cache the polygon creation to avoid recreating it
        for (let i = 0; i < geom.coordinates.length; i++) {
            const poly = geom.coordinates[i];
            const polygonFeature = turf.polygon(poly);
            const area = turf.area(polygonFeature);
            if (area > maxArea) {
                maxArea = area;
                largest = poly;
            }
        }
        outerRing = largest[0].map(pos => [pos[0], pos[1]] as [number, number]);
    } else {
        throw new Error('Unexpected geometry type');
    }

    if (simplifyToleranceMeters > 0) {
        const polygonFeature = turf.polygon([outerRing]);
        const projected = turf.toMercator(polygonFeature);
        const simplified = turf.simplify(projected, {
            tolerance: simplifyToleranceMeters,
            highQuality: true
        });
        const back = turf.toWgs84(simplified) as Feature<Polygon>;
        outerRing = back.geometry.coordinates[0] as [number, number][];
    }

    return outerRing.map(([lon, lat]) => ({longitude: lon, latitude: lat}));
}

export async function getTravelMetric(input: TravelMetricInput): Promise<TravelMetricResult> {
    const provider: TravelProvider = input.provider ?? "osrm";
    const fallbackPolicy = input.fallbackPolicy ?? "crow";
    const mode: TravelMode = input.mode ?? "foot";
    const crowSpeedMps = mode === "car" ? CROW_DRIVE_SPEED_MPS : CROW_WALK_SPEED_MPS;
    const meta = {
        from: {latitude: input.origin.latitude, longitude: input.origin.longitude},
        to: {latitude: input.destination.latitude, longitude: input.destination.longitude},
        providerRequested: provider,
        modeRequested: provider === "crow" ? null : mode,
        fallbackPolicy,
        snapRequested: provider === "osrm" ? (input.snap ?? true) : null,
    };

    if (provider === "crow") {
        const distanceMeters = getDistance(
            {latitude: input.origin.latitude, longitude: input.origin.longitude} as GeolibInputCoordinates,
            {latitude: input.destination.latitude, longitude: input.destination.longitude} as GeolibInputCoordinates
        );
        const durationSeconds = Math.round(distanceMeters / crowSpeedMps);
        const out: TravelMetricResult = {distanceMeters, durationSeconds, providerUsed: "crow", fallbackUsed: false};
        // if (mode === "car") {
        //     console.log("[TRAVEL_METRIC_CAR]", {
        //         ...meta,
        //         providerUsed: out.providerUsed,
        //         fallbackUsed: out.fallbackUsed,
        //         distanceMeters: out.distanceMeters,
        //         durationSeconds: out.durationSeconds,
        //         constantsUsed: {crowSpeedMps, CROW_WALK_SPEED_MPS, CROW_DRIVE_SPEED_MPS},
        //     });
        // }
        return out;
    }

    if (provider === "google") {
        try {
            const apiKey = process.env.GOOGLE_API_KEY;
            if (!apiKey) throw new Error("GOOGLE_API_KEY missing");
            const travelMode = mode === "foot" ? "WALK" : "DRIVE";

            const response = await axios.post(
                "https://routes.googleapis.com/directions/v2:computeRoutes",
                {
                    origin: {location: {latLng: {latitude: input.origin.latitude, longitude: input.origin.longitude}}},
                    destination: {
                        location: {
                            latLng: {
                                latitude: input.destination.latitude,
                                longitude: input.destination.longitude
                            }
                        }
                    },
                    travelMode,
                    ...(travelMode === "DRIVE" && {routingPreference: "TRAFFIC_AWARE"}),
                },
                {
                    headers: {
                        "Content-Type": "application/json",
                        "X-Goog-Api-Key": apiKey,
                        "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
                    },
                    timeout: 8000,
                    maxRedirects: 0,
                    httpsAgent: externalHttpsAgent,
                }
            );
            const route = response?.data?.routes?.[0];
            const distanceMeters = typeof route?.distanceMeters === "number" ? route.distanceMeters : null;
            const duration = route?.duration;
            let durationSeconds: number | null = null;
            if (typeof duration === "string") {
                const m = duration.match(/^(\d+(?:\.\d+)?)s$/);
                if (m) {
                    const n = Number(m[1]);
                    durationSeconds = Number.isFinite(n) ? Math.round(n) : null;
                }
            }
            const out: TravelMetricResult = {
                distanceMeters,
                durationSeconds,
                providerUsed: "google",
                fallbackUsed: false
            };
            // if (mode === "car") {
            //     console.log("[TRAVEL_METRIC_CAR]", {
            //         ...meta,
            //         providerUsed: out.providerUsed,
            //         fallbackUsed: out.fallbackUsed,
            //         distanceMeters: out.distanceMeters,
            //         durationSeconds: out.durationSeconds,
            //     });
            // }
            return out;
        } catch (e: any) {
            if (fallbackPolicy === "crow") {
                const distanceMeters = getDistance(
                    {latitude: input.origin.latitude, longitude: input.origin.longitude} as GeolibInputCoordinates,
                    {
                        latitude: input.destination.latitude,
                        longitude: input.destination.longitude
                    } as GeolibInputCoordinates
                );
                const durationSeconds = Math.round(distanceMeters / crowSpeedMps);
                const out: TravelMetricResult = {
                    distanceMeters,
                    durationSeconds,
                    providerUsed: "crow",
                    fallbackUsed: true
                };
                // if (mode === "car") {
                //     console.log("[TRAVEL_METRIC_CAR]", {
                //         ...meta,
                //         status: "fallback",
                //         error: e?.message ?? String(e),
                //         providerUsed: out.providerUsed,
                //         fallbackUsed: out.fallbackUsed,
                //         distanceMeters: out.distanceMeters,
                //         durationSeconds: out.durationSeconds,
                //         constantsUsed: {crowSpeedMps, CROW_WALK_SPEED_MPS, CROW_DRIVE_SPEED_MPS},
                //     });
                // }
                return out;
            }
            // if (mode === "car") {
            //     console.log("[TRAVEL_METRIC_CAR]", {
            //         ...meta,
            //         status: "error",
            //         error: e?.message ?? String(e),
            //     });
            // }
            throw e;
        }
    }

    // OSRM
    const snap = input.snap ?? true;
    const MAX_RETRIES = 2;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
            const host = process.env.IS_PROD === "true"
                ? mode === "car"
                    ? "https://osrm-driving.az3tech.com"
                    : "https://osrm-walking.az3tech.com"
                : `http://localhost:${mode === "car" ? 5000 : 5001}`;
            const [a, b] = snap
                ? await Promise.all([
                    snapToNearestCoordinate(input.origin.latitude, input.origin.longitude),
                    snapToNearestCoordinate(input.destination.latitude, input.destination.longitude),
                ])
                : [input.origin, input.destination];

            const url = `${host}/route/v1/${mode}/${a.longitude},${a.latitude};${b.longitude},${b.latitude}?geometries=geojson&overview=false&alternatives=false&steps=false`;
            const response: AxiosResponse = await axios.get(url, {
                timeout: 8000,
                maxRedirects: 0,
                ...(host.startsWith("https://") ? {httpsAgent: externalHttpsAgent} : {httpAgent: localHttpAgent}),
            });
            if (response.status !== 200) throw new Error("OSRM non-200");
            const osrmData: any = response.data;
            if (!osrmData?.routes?.length) {
                const out: TravelMetricResult = {
                    distanceMeters: null,
                    durationSeconds: null,
                    providerUsed: "osrm",
                    fallbackUsed: false
                };
                // if (mode === "car") {
                //     console.log("[TRAVEL_METRIC_CAR]", {
                //         ...meta,
                //         providerUsed: out.providerUsed,
                //         fallbackUsed: out.fallbackUsed,
                //         distanceMeters: out.distanceMeters,
                //         durationSeconds: out.durationSeconds,
                //     });
                // }
                return out;
            }
            const out: TravelMetricResult = {
                distanceMeters: osrmData.routes[0].distance ?? null,
                durationSeconds: osrmData.routes[0].duration ?? null,
                providerUsed: "osrm",
                fallbackUsed: false,
            };
            // if (mode === "car") {
            //     console.log("[TRAVEL_METRIC_CAR]", {
            //         ...meta,
            //         providerUsed: out.providerUsed,
            //         fallbackUsed: out.fallbackUsed,
            //         distanceMeters: out.distanceMeters,
            //         durationSeconds: out.durationSeconds,
            //     });
            // }
            return out;
        } catch (error: any) {
            if (attempt < MAX_RETRIES) {
                await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
                continue;
            }
            if (fallbackPolicy === "crow") {
                console.warn(`OSRM fallback used (${mode}) after ${MAX_RETRIES + 1} attempts:`, error?.code || error?.message || error);
                const distanceMeters = getDistance(
                    {latitude: input.origin.latitude, longitude: input.origin.longitude} as GeolibInputCoordinates,
                    {
                        latitude: input.destination.latitude,
                        longitude: input.destination.longitude
                    } as GeolibInputCoordinates
                );
                const durationSeconds = Math.round(distanceMeters / crowSpeedMps);
                const out: TravelMetricResult = {
                    distanceMeters,
                    durationSeconds,
                    providerUsed: "crow",
                    fallbackUsed: true
                };
                // if (mode === "car") {
                //     console.log("[TRAVEL_METRIC_CAR]", {
                //         ...meta,
                //         status: "fallback",
                //         error: error?.message ?? String(error),
                //         providerUsed: out.providerUsed,
                //         fallbackUsed: out.fallbackUsed,
                //         distanceMeters: out.distanceMeters,
                //         durationSeconds: out.durationSeconds,
                //         constantsUsed: {crowSpeedMps, CROW_WALK_SPEED_MPS, CROW_DRIVE_SPEED_MPS},
                //     });
                // }
                return out;
            }
            if (mode === "car") {
                console.log("[TRAVEL_METRIC_CAR]", {
                    ...meta,
                    status: "error",
                    error: error?.message ?? String(error),
                });
            }
            throw error;
        }
    }
    // unreachable
    return {distanceMeters: null, durationSeconds: null, providerUsed: "osrm", fallbackUsed: false};
}

export async function getRouteLine(input: RouteLineInput): Promise<RouteLineResult> {
    const provider = input.provider ?? "osrm";
    const fallbackPolicy = input.fallbackPolicy ?? "none";

    if (provider === "google") {
        try {
            const apiKey = process.env.GOOGLE_API_KEY;
            if (!apiKey) throw new Error("GOOGLE_API_KEY missing");
            const travelMode = input.mode === "foot" ? "WALK" : "DRIVE";

            const response = await axios.post(
                "https://routes.googleapis.com/directions/v2:computeRoutes",
                {
                    origin: {location: {latLng: {latitude: input.origin.latitude, longitude: input.origin.longitude}}},
                    destination: {
                        location: {
                            latLng: {
                                latitude: input.destination.latitude,
                                longitude: input.destination.longitude
                            }
                        }
                    },
                    travelMode,
                    ...(travelMode === "DRIVE" && {routingPreference: "TRAFFIC_AWARE"}),
                },
                {
                    headers: {
                        "Content-Type": "application/json",
                        "X-Goog-Api-Key": apiKey,
                        "X-Goog-FieldMask": "routes.polyline.encodedPolyline",
                    },
                    timeout: 8000,
                    maxRedirects: 0,
                    httpsAgent: externalHttpsAgent,
                }
            );
            const encoded = response?.data?.routes?.[0]?.polyline?.encodedPolyline;
            if (typeof encoded !== "string" || encoded.length === 0) {
                return {providerUsed: "google", coordinates: [], fallbackUsed: false};
            }
            const coordinates = decodePolyline(encoded, 5).map(([lat, lng]) => [lng, lat] as [number, number]);
            return {providerUsed: "google", coordinates, fallbackUsed: false};
        } catch (e: any) {
            if (fallbackPolicy === "crow") {
                return {
                    providerUsed: "google",
                    coordinates: [
                        [input.origin.longitude, input.origin.latitude],
                        [input.destination.longitude, input.destination.latitude],
                    ],
                    fallbackUsed: true,
                };
            }
            throw e;
        }
    }

    // OSRM route line
    const snap = input.snap ?? true;
    const host = process.env.IS_PROD === "true"
        ? input.mode === "car"
            ? "https://osrm-driving.az3tech.com"
            : "https://osrm-walking.az3tech.com"
        : `http://localhost:${input.mode === "car" ? 5000 : 5001}`;
    const a = snap ? await snapToNearestCoordinate(input.origin.latitude, input.origin.longitude) : input.origin;
    const b = snap ? await snapToNearestCoordinate(input.destination.latitude, input.destination.longitude) : input.destination;
    const steps = input.osrm?.steps ?? false;
    const annotations = input.osrm?.annotations ?? false;
    const url = `${host}/route/v1/${input.mode}/${a.longitude},${a.latitude};${b.longitude},${b.latitude}?${steps ? `steps=true&` : ``}${annotations ? `annotations=true&` : ``}overview=full&geometries=geojson`;
    const response = await axios.get(url, {
        timeout: 8000,
        maxRedirects: 0,
        ...(host.startsWith("https://") ? {httpsAgent: externalHttpsAgent} : {httpAgent: localHttpAgent}),
    });
    const coordinates: Array<[number, number]> = response?.data?.routes?.[0]?.geometry?.coordinates ?? [];
    return {providerUsed: "osrm", coordinates, fallbackUsed: false};
}

async function snapToNearestCoordinate(
    latitude: number,
    longitude: number,
    reverseGeoCode: boolean = true,
    maxRetries: number = 3
): Promise<{
    latitude: number;
    longitude: number
}> {
    const fallback = {latitude, longitude};
    let nominatimUrl: string;
    if (reverseGeoCode) {
        nominatimUrl = `http://127.0.0.1:8080/reverse?lat=${latitude}&lon=${longitude}&format=json&addressdetails=0&extratags=0&namedetails=0&zoom=18`;
    } else {
        nominatimUrl = `http://127.0.0.1:8080/search?q=${latitude},${longitude}&limit=1&format=json&addressdetails=0`;
    }

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const response = await axios.get(nominatimUrl, {
                timeout: 5000,
                maxRedirects: 0,
                httpAgent: localHttpAgent,
            });

            if (response.status !== 200) {
                if (attempt === maxRetries) {
                    // console.log(`${nominatimUrl}\n returning original after ${maxRetries} failed attempts\n\n`);
                    return fallback;
                }
                continue;
            }

            const data = response.data;
            let lat: string | undefined;
            let lon: string | undefined;

            if (Array.isArray(data) && data.length > 0 && data[0].lat && data[0].lon) {
                lat = data[0].lat;
                lon = data[0].lon;
            } else if (data.lat && data.lon) {
                lat = data.lat;
                lon = data.lon;
            }

            if (lat && lon) {
                // return fallback;
                return {
                    latitude: Number(lat),
                    longitude: Number(lon)
                };
            }

            if (attempt === maxRetries) {
                // console.log(`${nominatimUrl}\n returning original after ${maxRetries} failed attempts\n\n`);
                return fallback;
            }
        } catch (error) {
            if (attempt === maxRetries) {
                // console.log(`${nominatimUrl}\n returning original after ${maxRetries} failed attempts\n\n`);
                return fallback;
            }
        }

        // console.log(`Some issue happened retrying ${attempt}`);
        // await new Promise(resolve => setTimeout(resolve, 100));
    }

    // console.log(`${nominatimUrl}\n returning original......\n\n`);
    return fallback;
}

export async function reverseGeocodeCoordinates(latitude: number, longitude: number): Promise<string | null> {
    const apiKey = process.env.GOOGLE_API_KEY;
    if (!apiKey) {
        return null;
    }

    try {
        const response = await axios.get(
            "https://maps.googleapis.com/maps/api/geocode/json",
            {
                params: {
                    latlng: `${latitude},${longitude}`,
                    key: apiKey,
                },
                timeout: 8000,
                maxRedirects: 0,
                httpsAgent: externalHttpsAgent,
            }
        );

        const formattedAddress = response?.data?.results?.[0]?.formatted_address;
        if (typeof formattedAddress === "string" && formattedAddress.trim().length > 0) {
            return formattedAddress.trim();
        }
    } catch (error) {
        return null;
    }

    return null;
}

export function normalizeTime(timeString: string): { normalizedTime: string | null; daysPassed: number | null } {

    if (!timeString) {
        return {normalizedTime: null, daysPassed: null};
    }
    // Split the time string and convert each part to a number
    const [hoursStr, minutesStr, , secondsStr = '00']: string[] = timeString.split(':');
    let hours: number = Number(hoursStr);
    let minutes: number = Number(minutesStr);
    let seconds: number = Number(secondsStr);

    // Calculate total minutes and seconds overflow
    minutes += Math.floor(seconds / 60);  // Type: number
    seconds = seconds % 60;  // Type: number

    // Calculate total hours and minutes overflow
    hours += Math.floor(minutes / 60);  // Type: number
    minutes = minutes % 60;  // Type: number

    // Calculate days passed and normalize hours to 24-hour format
    const daysPassed: number = Math.floor(hours / 24);
    hours = hours % 24;

    // Generate the normalized time string
    const normalizedTime: string = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

    // Return an object containing the normalized time and days passed
    return {normalizedTime, daysPassed};
}

export async function findNearestNode(
    coordinateData: Coordinate, agencyNodesToIgnore: Array<number> = [],
    systemNodesToIgnore: Array<string> = [], useGMapApi: boolean = false,
    nodeTypes: Array<string> = ["STOP(AZ3)", "STOP(AGENCY)", "STATION"], isHubSearchNode: boolean = false
): Promise<{ smallestDistance: number, smallestDistanceNode: AgencyNodeDto | undefined }> {
    const smallestDistanceCoordinate: { smallestDistance: number, smallestDistanceNode: AgencyNodeDto | undefined } = {
        smallestDistance: Infinity,
        smallestDistanceNode: undefined,
    };

    // const idConditions: any = {
    //     //     [Op.notIn]: literal(`
    //     //     (SELECT agency_parent_node_id FROM agency_nodes WHERE agency_parent_node_id IS NOT NULL)
    //     // `)
    // };

    // if (nodeToIgnore) {
    //     idConditions[Op.ne] = nodeToIgnore;
    // }
    //
    // console.log(idConditions)

    // console.log(idConditions)
    let filteredNodeList: Array<AgencyNodeDto> = [];
    const nodeList: Array<AgencyNodeDto> =
        //     await new SystemNodeRepository().findSystemNodes({
        //     ...(nodeToIgnore && {
        //         where: {
        //             systemNodeId: {
        //                 [Op.ne]: nodeToIgnore
        //             }
        //         }
        //     })
        // });

        // 1252 1251 4292 6673
        await new AgencyNodeRepository().findAgencyNodes({
            where: {
                agencyNodeType: {
                    [Op.in]: nodeTypes
                },
                ...(isHubSearchNode && {
                    "$nodeTemplate.priority$": 1
                }),
                ...(agencyNodesToIgnore?.length && {
                    id: {
                        [Op.notIn]: agencyNodesToIgnore
                    }
                }),
                ...(systemNodesToIgnore && {
                    systemParentNodeId: {
                        [Op.notIn]: systemNodesToIgnore
                    }
                })
                // id: idConditions
            },
            include: [
                {
                    association: "nodeTemplate",
                    attributes: ["riderTransitTime", "driverTransitTime", "priority"]
                }
            ]
        });
    if (nodeList.length < 1) {
        return smallestDistanceCoordinate;
    }
    // if (useGMapApi) {
    let radius: number = 0
    const systemHubDistance: number = (await new DBSummaryService().getHubNodeDistance()).data.hubNodeDistance;
    do {
        ++radius;
        filteredNodeList = nodeList.filter((node: AgencyNodeDto) => {
            return getDistance(coordinateData as unknown as GeolibInputCoordinates, {
                latitude: node.latitude,
                longitude: node.longitude
            } as GeolibInputCoordinates) <= (isHubSearchNode ? 1609.34 * systemHubDistance : 1609.34 * radius);
        });
    } while (!filteredNodeList.length && radius < 10 && !isHubSearchNode)
    // } else {
    //     filteredNodeList = nodeList;
    // }
    // if (isHubSearchNode) console.log(filteredNodeList)
    if (isHubSearchNode) {
        await Promise.all(filteredNodeList.map(async (node: AgencyNodeDto) => {
            if (node.latitude !== undefined || node.longitude !== undefined) {
                // if (nodeToIgnore && nodeToIgnore == node.systemNodeId) {
                //     return;
                // }
                let distance: number = getDistance(
                    {latitude: node.latitude!, longitude: node.longitude!},
                    {latitude: coordinateData.latitude!, longitude: coordinateData.longitude!}
                );
                if (distance <= smallestDistanceCoordinate.smallestDistance) {
                    smallestDistanceCoordinate.smallestDistance = distance;
                    smallestDistanceCoordinate.smallestDistanceNode = node
                }
            }
        }));

    } else {
        await Promise.all(filteredNodeList.map(async (node: AgencyNodeDto) => {
            if (node.latitude !== undefined || node.longitude !== undefined) {
                // if (nodeToIgnore && nodeToIgnore == node.systemNodeId) {
                //     return;
                // }
                const metric = await getTravelMetric({
                    origin: {latitude: node.latitude!, longitude: node.longitude!},
                    destination: {latitude: coordinateData.latitude!, longitude: coordinateData.longitude!},
                    mode: "foot",
                    provider: useGMapApi ? "google" : "osrm",
                    snap: !useGMapApi,
                    fallbackPolicy: "crow",
                });
                let distance: number = metric.distanceMeters ?? Infinity;
                if (distance <= smallestDistanceCoordinate.smallestDistance) {
                    smallestDistanceCoordinate.smallestDistance = distance;
                    smallestDistanceCoordinate.smallestDistanceNode = node
                }
            }
        }));
    }

    return smallestDistanceCoordinate;
}

export function createWeekdayPattern(pattern: string): WeekdayPattern {
    if (pattern.length !== 7 || !/^[01]+$/.test(pattern)) {
        throw new Error('Invalid pattern: Must be 7 characters of 0s and 1s');
    }
    return {
        monday: pattern[0] === '1',
        tuesday: pattern[1] === '1',
        wednesday: pattern[2] === '1',
        thursday: pattern[3] === '1',
        friday: pattern[4] === '1',
        saturday: pattern[5] === '1',
        sunday: pattern[6] === '1'
    };
}

// Main function to get dates from selected days. And filter out exception dates.
export async function getMatchingDates(serviceId: string, startDate: string, endDate: string, pattern: string, exceptionDatesList: Record<string, Set<string>>): Promise<Array<string>> {
    // Convert input dates to DateTime objects in SF timezone
    const start = DateTime.fromFormat(startDate, "yyyyMMdd", {zone: 'America/Los_Angeles'});
    const end = DateTime.fromFormat(endDate, "yyyyMMdd", {zone: 'America/Los_Angeles'}).plus({days: 1});

    // Validate dates
    if (!start.isValid || !end.isValid) {
        throw new Error('Invalid date format');
    }
    if (end < start) {
        throw new Error('End date must be after start date');
    }

    const weekdayPattern = createWeekdayPattern(pattern);
    const matchingDates: Array<DateTime> = [];

    // Create an interval and iterate through days
    const interval = Interval.fromDateTimes(start, end);
    let current = start;

    while (interval.contains(current)) {
        // Luxon weekday: 1 = Monday, 2 = Tuesday, ..., 7 = Sunday
        const dayChecks: Record<number, keyof WeekdayPattern> = {
            1: 'monday',
            2: 'tuesday',
            3: 'wednesday',
            4: 'thursday',
            5: 'friday',
            6: 'saturday',
            7: 'sunday'
        };

        if (weekdayPattern[dayChecks[current.weekday]]) {
            if (serviceId in exceptionDatesList && exceptionDatesList[serviceId].has(current.toISODate()!)) {
            } else {
                matchingDates.push(current);
            }
        }
        current = current.plus({days: 1});
    }

    return matchingDates.map(d => d.toISODate()).filter(isoDate => isoDate !== null);
}

// Read all data according to Jan's logic and save it in Record. Just that now it is taking agency for which we have to get data.
export async function readAgencyDataToBuffer(agency: string, isGTFS: boolean):
    Promise<{
        agencyData: Record<string, Array<Record<string, any>>>,
        lastUpdatedDate: string
    }> {

    let lastUpdatedDate: string | null = null;
    const agencyFiles: Record<string, Array<Record<string, any>>> = {};

    // Define the allowed file types for processing
    const allowedFileTypes = [
        'agency',
        'calendar',
        'calendar_attributes',
        'calendar_dates',
        'directions',
        'farezone_attributes',
        'fare_attributes',
        'fare_rider_categories',
        'fare_rules',
        'rider_categories',
        'routes',
        'route_attributes',
        'shapes',
        'stops',
        'stop_times',
        'trips'
    ];

    // Helper function to process ZIP entries
    const processZipEntries = async (zip: AdmZip): Promise<void> => {
        for (const entry of zip.getEntries()) {
            if (!entry.entryName.endsWith('.txt')) continue;

            const fileName = entry.entryName.slice(0, -4); // Remove .txt extension
            if (!allowedFileTypes.includes(fileName)) continue;

            const fileBuffer = entry.getData(); // Get a file as Buffer
            agencyFiles[fileName] = await parseCSV(fileBuffer);

            // Update the last modified date
            if (!lastUpdatedDate
                // || entry.header.time > lastUpdatedDate
            ) {
                lastUpdatedDate = entry.header.time.toISOString();
            }
        }
    };

    if (!isGTFS) {
        // Read from local file when isGTFS is false
        const localZipPath = path.join(__dirname, 'tempFiles', 'uploads', `${agency}.zip`);

        if (!fsSync.existsSync(localZipPath)) {
            throw new Error(`Local ZIP file for agency ${agency} not found at ${localZipPath}`);
        }

        try {
            const zipData = fsSync.readFileSync(localZipPath);
            const zip = new AdmZip(zipData);

            // console.log(`[readAgencyDataToBuffer] Processing local ZIP for ${agency} with ${zip.getEntries().length} files`);

            await processZipEntries(zip);

            // Delete the local file after processing to avoid using stale data in future syncs
            fsSync.unlinkSync(localZipPath);
            // console.log(`[readAgencyDataToBuffer] Deleted local ZIP file: ${localZipPath}`);

            return {agencyData: agencyFiles, lastUpdatedDate: lastUpdatedDate || new Date().toISOString()};
        } catch (error: any) {
            throw new Error(`Failed to process local ZIP file for ${agency}: ${error.message}`);
        }
    } else {
        // Download from API when isGTFS is true
        const url = new URL('https://api.511.org/transit/datafeeds');
        url.searchParams.set('api_key', process.env.GTFS_511_API_KEY ?? '');
        url.searchParams.set('operator_id', agency);
        url.searchParams.set('status', 'active');

        const maxRetries = 3;
        let attempt = 0;

        while (attempt < maxRetries) {
            try {
                // Make the API call
                const response = await axios.get<Buffer>(url.toString(), {
                    responseType: 'arraybuffer',
                    validateStatus: status => status === 200,
                });

                // Validate response
                if (!response.data) {
                    throw new Error('No data received from the API');
                }

                // Check rate limits
                const rateLimitRemaining = parseInt(response.headers['ratelimit-remaining'] ?? '0', 10);
                if (rateLimitRemaining <= 0) {
                    throw new Error('Rate limit exceeded. Please try again later.');
                }

                // Process ZIP file
                const zip = new AdmZip(response.data);
                // console.log(`[readAgencyDataToBuffer] Processing API ZIP for ${agency} with ${zip.getEntries().length} files`);

                await processZipEntries(zip);

                return {agencyData: agencyFiles, lastUpdatedDate: lastUpdatedDate || new Date().toDateString()};
            } catch (error: any) {
                attempt++;
                if (attempt >= maxRetries) {
                    throw new Error(`Failed to fetch agency data after ${maxRetries} attempts: ${error.message}`);
                }
            }
        }

        throw new Error('Unexpected error: retry logic failed');
    }
}

// Normalize stop names for grouping
export function normalizeStopName(name: string): string {
    return name
        .toLowerCase()
        .replace(/\band\b/g, '&')
        .split('&')
        .map(part => part.trim())
        .sort()
        .join(' & ');
}

export async function fetchSystemAndAgencyNodesFromDB(): Promise<[SystemNode[], AgencyNode[]]> {

    const systemNodes: SystemNode[] = [];
    const agencyNodes: AgencyNode[] = [];

    let dbSystemNodes: SystemNodeDto[] = await new SystemNodeRepository().findSystemNodes({
        include: [
            {
                association: "childAgencyNodes",
                include: [
                    {
                        association: "nodeTemplate",
                        attributes: ["riderTransitTime"]
                    }
                ]
            }
        ]
    });

    let dbNewlyCreatedAgencyNodes: AgencyNodeDto[] = await new AgencyNodeRepository().findAgencyNodes({
        where: {
            systemParentNodeId: null
        },
        include: [
            {
                association: "nodeTemplate",
                attributes: ["riderTransitTime"]
            }
        ]
    });

    for (const dbSystemNode of dbSystemNodes) {
        let systemNode: SystemNode = new SystemNode(dbSystemNode.latitude!, dbSystemNode.longitude!, dbSystemNode.systemNodeId)
        for (const dbAgencyNode of dbSystemNode.childAgencyNodes ?? []) {
            let agencyNode: AgencyNode = new AgencyNode(
                dbAgencyNode.agencyNodeId, dbAgencyNode.agencyNodeName ?? "",
                dbAgencyNode.description as string ?? null, dbAgencyNode.latitude!, dbAgencyNode.longitude!,
                dbAgencyNode.agencyNodeType ?? "", dbAgencyNode.agencyParentNodeId ?? null,
                dbAgencyNode.systemParentNodeId ?? null, dbAgencyNode.zoneId ?? null,
                dbAgencyNode.id, OperationType.Ignore
            );
            agencyNode.riderTransitTime = dbAgencyNode.nodeTemplate?.riderTransitTime ?? null;
            systemNode.associateAgencyNodeToSystemNode(agencyNode);
            agencyNode.systemParentNode = systemNode;
            agencyNodes.push(agencyNode);
        }
        systemNodes.push(systemNode)
    }
    for (const dbNewlyCreatedAgencyNode of dbNewlyCreatedAgencyNodes) {
        let agencyNode: AgencyNode = new AgencyNode(
            dbNewlyCreatedAgencyNode.agencyNodeId, dbNewlyCreatedAgencyNode.agencyNodeName ?? "",
            dbNewlyCreatedAgencyNode.description as string ?? null, dbNewlyCreatedAgencyNode.latitude!,
            dbNewlyCreatedAgencyNode.longitude!, dbNewlyCreatedAgencyNode.agencyNodeType ?? "",
            dbNewlyCreatedAgencyNode.agencyParentNodeId ?? null,
            dbNewlyCreatedAgencyNode.systemParentNodeId ?? null,
            dbNewlyCreatedAgencyNode.zoneId ?? null, dbNewlyCreatedAgencyNode.id, OperationType.Ignore
        );
        agencyNode.riderTransitTime = dbNewlyCreatedAgencyNode.nodeTemplate?.riderTransitTime ?? null;
        agencyNodes.push(agencyNode);
    }

    for (const agencyNode of agencyNodes) {
        if (agencyNode.agencyParentNodeId) {
            agencyNode.agencyParentNode = agencyNodes.find(agNode => agNode.id === agencyNode.agencyParentNodeId) ?? null
        }
    }

    return [systemNodes, agencyNodes]
}

async function findAgencyNodesWithSameName(agencyNodes: AgencyNode[], systemNodes: SystemNode[]): Promise<Map<string, AgencyNode[]>> {

    const emptyGroups: Set<string> = new Set<string>();
    const groupedNodesByName: Map<string, AgencyNode[]> = new Map<string, AgencyNode[]>();

    for (const agencyNode of agencyNodes) {

        if (agencyNode.agencyNodeType === "STOP(AGENCY)" && agencyNode.agencyParentNodeId === null) {
            const normalizedName = normalizeStopName(agencyNode.agencyNodeName!);

            if (!groupedNodesByName.has(normalizedName)) {
                groupedNodesByName.set(normalizedName, []);
            }
            groupedNodesByName.get(normalizedName)!.push(agencyNode);
        }
    }

    for (let [groupName, finalAgencyNodesGrouped] of groupedNodesByName.entries()) {
        if (finalAgencyNodesGrouped.every(groupedNode => groupedNode.systemParentNode === null)) {

            const centroid: { latitude: number; longitude: number } | false = getCenter(
                finalAgencyNodesGrouped.map((node) => {
                    return {latitude: node.latitude, longitude: node.longitude};
                })
            );

            if (centroid) {
                finalAgencyNodesGrouped = finalAgencyNodesGrouped.filter(nodeFilter => {
                    return getDistance(
                        {latitude: nodeFilter.latitude, longitude: nodeFilter.longitude} as GeolibInputCoordinates,
                        {latitude: centroid.latitude, longitude: centroid.longitude} as GeolibInputCoordinates
                    ) <= 250;
                });

                if (finalAgencyNodesGrouped.length < 2) {
                    emptyGroups.add(groupName)
                } else {

                    const systemNodeCenter: { latitude: number; longitude: number } | false = getCenter(
                        finalAgencyNodesGrouped.map((groupedNode) => {
                            return {latitude: groupedNode.latitude, longitude: groupedNode.longitude};
                        })
                    );
                    if (systemNodeCenter) {
                        const newSystemNode = new SystemNode(
                            systemNodeCenter!.latitude, systemNodeCenter!.longitude, v7(), OperationType.Add
                        );
                        newSystemNode.agencyNodes = finalAgencyNodesGrouped;
                        finalAgencyNodesGrouped.forEach(finalChildNode => {
                            finalChildNode.systemParentNode = newSystemNode;
                            finalChildNode.systemParentNodeId = newSystemNode.systemNodeId;
                            finalChildNode.syncOperationType = OperationType.Update
                        });
                        systemNodes.push(newSystemNode);
                    }
                }
            }
        } else {
            const systemNodeByAgencyNodeNameMap: Map<string, SystemNode> = new Map();
            for (const filteredAgencyNode of finalAgencyNodesGrouped) {
                if (filteredAgencyNode.systemParentNodeId && !systemNodeByAgencyNodeNameMap.has(filteredAgencyNode.systemParentNodeId)) {
                    systemNodeByAgencyNodeNameMap.set(filteredAgencyNode.systemParentNodeId, filteredAgencyNode.systemParentNode!);
                }
            }
            finalAgencyNodesGrouped = finalAgencyNodesGrouped.filter((filteredAgencyNode) => {
                if (!filteredAgencyNode.systemParentNodeId) {
                    let nearestSystemNodeKey: string = "";
                    let nearestSystemNodeDistance: number = Infinity;

                    for (const [systemNodeId, systemNode] of systemNodeByAgencyNodeNameMap) {
                        const distance = getDistance(
                            {
                                latitude: filteredAgencyNode.latitude,
                                longitude: filteredAgencyNode.longitude
                            } as GeolibInputCoordinates,
                            {
                                latitude: systemNode.latitude,
                                longitude: systemNode.longitude
                            } as GeolibInputCoordinates
                        );

                        if (distance < nearestSystemNodeDistance) {
                            nearestSystemNodeKey = systemNodeId;
                            nearestSystemNodeDistance = distance;
                        }
                    }

                    if (nearestSystemNodeKey && nearestSystemNodeDistance <= 250) {
                        const nearestSystemNode = systemNodeByAgencyNodeNameMap.get(nearestSystemNodeKey)!;
                        nearestSystemNode.agencyNodes.push(filteredAgencyNode);
                        filteredAgencyNode.systemParentNodeId = nearestSystemNodeKey;
                        filteredAgencyNode.systemParentNode = nearestSystemNode;
                        filteredAgencyNode.syncOperationType = OperationType.Update;
                        return true;
                    }
                    return false;
                }
                return true;
            });
        }
    }
    emptyGroups.forEach(emptyGroup => {
        groupedNodesByName.delete(emptyGroup);
    })

    return groupedNodesByName;
}

export async function createSystemNodes(agencyNodes: AgencyNode[], systemNodes: SystemNode[]): Promise<void> {
    // find all nodes with the same group name but not very far from each other.
    // (max distance should not be more than 250 m).
    const groupedNodesByName: Map<string, AgencyNode[]> = await findAgencyNodesWithSameName(agencyNodes, systemNodes);

    // Iterate through each node
    for (let agencyNode of agencyNodes) {
        // Make sure that it is not a part of already processed nodes.
        // start with stations if node is station
        if (agencyNode.systemParentNodeId === null && agencyNode.agencyNodeType === "STATION") {
            // if (agencyNode.agencyNodeType === "STATION") {
            // find all of its direct child nodes
            const childNodes: AgencyNode[] = agencyNodes.filter((potentialChildNode: AgencyNode) => {
                return potentialChildNode.agencyParentNodeId === agencyNode.id && potentialChildNode.systemParentNodeId === null;
            });

            // Find other nearby child nodes in radius of 500 m.
            // These also should not be part of any other cluster (station, systemNode) or in the same name stop groups.
            let nearChildNodes: AgencyNode[] = agencyNodes.filter((potentialChildNode: AgencyNode) => {
                return potentialChildNode.agencyParentNodeId === null && potentialChildNode.systemParentNodeId === null &&
                    (!groupedNodesByName.has(normalizeStopName(potentialChildNode.agencyNodeName!)) ||
                        potentialChildNode.syncOperationType === OperationType.Ignore) &&
                    agencyNode.agencyNodeType !== "STATION" &&
                    getDistance(
                        {
                            latitude: potentialChildNode.latitude, longitude: potentialChildNode.longitude
                        } as GeolibInputCoordinates,
                        {
                            latitude: agencyNode.latitude, longitude: agencyNode.longitude
                        } as GeolibInputCoordinates
                    ) <= 500;
            });

            // Further filter nodes which are only in walking distance of 150 m.
            // NOTE: We intentionally use per-destination route calls (via getTravelMetric)
            // to avoid relying on matrix/table APIs.
            const distances: Array<number | null> = await Promise.all(
                nearChildNodes.map(async (childNode) => {
                    const result = await getTravelMetric({
                        origin: {latitude: agencyNode.latitude, longitude: agencyNode.longitude},
                        destination: {latitude: childNode.latitude, longitude: childNode.longitude},
                        mode: "foot",
                        provider: "osrm",
                        snap: true,
                        fallbackPolicy: "crow",
                    });
                    return result.distanceMeters ?? null;
                })
            );
            nearChildNodes = nearChildNodes.filter((_childNode, index) => {
                return distances[index] !== null && distances[index]! <= 150;
            });

            // finally, take centroid of nodes
            const systemNodeCenter: { latitude: number; longitude: number } | false = getCenter(
                [...nearChildNodes, ...childNodes, agencyNode].map((finalNearNode) => {
                    return {latitude: finalNearNode.latitude, longitude: finalNearNode.longitude};
                })
            );

            // [TEMP_LOG] Check for existing system nodes within 500m before creating new one for station
            console.log(`[CREATE_SYSTEM_NODE] Checking for existing system nodes within 500m for station agency node ${agencyNode.id}...`);

            // Find existing system nodes within 500m of the station center or station itself
            const nearbyExistingSystemNodes = systemNodes.filter((existingSystemNode: SystemNode) => {
                // Only consider existing system nodes
                if (existingSystemNode.syncOperationType === OperationType.Add) {
                    return false;
                }

                const distance = getDistance(
                    {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates,
                    {
                        latitude: existingSystemNode.latitude,
                        longitude: existingSystemNode.longitude
                    } as GeolibInputCoordinates
                );

                return distance <= 500;
            });

            if (nearbyExistingSystemNodes.length > 0) {
                // Use the closest existing system node
                const closestSystemNode = nearbyExistingSystemNodes.reduce((closest, current) => {
                    const closestDist = getDistance(
                        {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates,
                        {latitude: closest.latitude, longitude: closest.longitude} as GeolibInputCoordinates
                    );
                    const currentDist = getDistance(
                        {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates,
                        {latitude: current.latitude, longitude: current.longitude} as GeolibInputCoordinates
                    );
                    return currentDist < closestDist ? current : closest;
                });

                const distanceToClosest = getDistance(
                    {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates,
                    {
                        latitude: closestSystemNode.latitude,
                        longitude: closestSystemNode.longitude
                    } as GeolibInputCoordinates
                );

                console.log(`[CREATE_SYSTEM_NODE] ✓ Found existing system node within 500m for station`);
                console.log(`[CREATE_SYSTEM_NODE]   - System Node ID: ${closestSystemNode.systemNodeId}`);
                console.log(`[CREATE_SYSTEM_NODE]   - Distance: ${distanceToClosest}m`);
                console.log(`[CREATE_SYSTEM_NODE]   - Action: USING EXISTING system node for station and its children`);

                // Assign station and its children to existing system node
                [...nearChildNodes, ...childNodes, agencyNode].forEach(finalChildNode => {
                    finalChildNode.systemParentNode = closestSystemNode;
                    finalChildNode.systemParentNodeId = closestSystemNode.systemNodeId;
                    finalChildNode.syncOperationType = OperationType.Update;
                    closestSystemNode.agencyNodes.push(finalChildNode);
                });

                console.log(`[CREATE_SYSTEM_NODE]   - Assigned ${1 + nearChildNodes.length + childNodes.length} node(s) to existing system node`);
            } else if (systemNodeCenter) {
                console.log(`[CREATE_SYSTEM_NODE] ✗ No existing system node found within 500m for station`);
                console.log(`[CREATE_SYSTEM_NODE]   - Action: CREATING NEW system node for station`);

                const newSystemNode = new SystemNode(
                    systemNodeCenter!.latitude, systemNodeCenter!.longitude, v7(), OperationType.Add
                );
                newSystemNode.agencyNodes = [...nearChildNodes, ...childNodes, agencyNode];
                [...nearChildNodes, ...childNodes, agencyNode].forEach(finalChildNode => {
                    finalChildNode.systemParentNode = newSystemNode;
                    finalChildNode.systemParentNodeId = newSystemNode.systemNodeId;
                    finalChildNode.syncOperationType = OperationType.Update
                });
                systemNodes.push(newSystemNode);

                console.log(`[CREATE_SYSTEM_NODE]   - New System Node ID: ${newSystemNode.systemNodeId}`);
            }
        }
    }

    for (const agencyNode of agencyNodes) {
        if (agencyNode.systemParentNodeId === null && ["PLATFORM", "ENTRANCE/EXIT", "GENERIC"].includes(agencyNode.agencyNodeType) && agencyNode.agencyParentNodeId !== null) {
            agencyNode.systemParentNodeId = agencyNode.agencyParentNode?.systemParentNodeId ?? null;
            agencyNode.systemParentNode = agencyNode.agencyParentNode?.systemParentNode ?? null;
            agencyNode.syncOperationType = OperationType.Update
            agencyNode.systemParentNode?.agencyNodes.push(agencyNode);
        }
    }

    // Now we need to group remaining nodes that we consider orphan as they are
    // neither under station nor part of grouped nodes.
    for (const agencyNode of agencyNodes) {

        // Make sure that it is not a part of already processed nodes.
        if (agencyNode.systemParentNodeId === null && agencyNode.agencyParentNodeId === null && !["PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC"].includes(agencyNode.agencyNodeType)) {

            // Find other nearby nodes in radius of 500 m.
            // These also should not be part of any other cluster
            // (station, systemNode, Entrance/Exit, Generic) or in the same name stop groups.
            let nearbyNodes: AgencyNode[] = agencyNodes.filter((potentialNearNode: AgencyNode) => {
                return potentialNearNode.agencyParentNodeId === null && potentialNearNode.systemParentNodeId === null &&
                    (!groupedNodesByName.has(normalizeStopName(potentialNearNode.agencyNodeName!)) || potentialNearNode.syncOperationType === OperationType.Ignore) &&
                    !["PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC"].includes(agencyNode.agencyNodeType) &&
                    agencyNode.id !== potentialNearNode.id &&
                    getDistance(
                        {
                            latitude: potentialNearNode.latitude, longitude: potentialNearNode.longitude
                        } as GeolibInputCoordinates,
                        {
                            latitude: agencyNode.latitude, longitude: agencyNode.longitude
                        } as GeolibInputCoordinates
                    ) <= 500;
            });

            // Further filter nodes which are only in walking distance of 150 m.
            const distances: Array<number | null> = await Promise.all(
                nearbyNodes.map(async (nearNode) => {
                    const result = await getTravelMetric({
                        origin: {latitude: agencyNode.latitude, longitude: agencyNode.longitude},
                        destination: {latitude: nearNode.latitude, longitude: nearNode.longitude},
                        mode: "foot",
                        provider: "osrm",
                        snap: true,
                        fallbackPolicy: "crow",
                    });
                    return result.distanceMeters ?? null;
                })
            );
            nearbyNodes = nearbyNodes.filter((_nearNode, index) => {
                return distances[index] !== null && distances[index]! <= 150;
            });


            // [TEMP_LOG] Check for existing system nodes within 500m before creating new one
            console.log(`[CREATE_SYSTEM_NODE] Checking for existing system nodes within 500m for agency node ${agencyNode.id}...`);

            // Find existing system nodes within 500m
            const nearbyExistingSystemNodes = systemNodes.filter((existingSystemNode: SystemNode) => {
                // Only consider existing system nodes (not newly created ones in this batch)
                if (existingSystemNode.syncOperationType === OperationType.Add) {
                    return false;
                }

                const distance = getDistance(
                    {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates,
                    {
                        latitude: existingSystemNode.latitude,
                        longitude: existingSystemNode.longitude
                    } as GeolibInputCoordinates
                );

                return distance <= 500;
            });

            if (nearbyExistingSystemNodes.length > 0) {
                // Use the closest existing system node
                const closestSystemNode = nearbyExistingSystemNodes.reduce((closest, current) => {
                    const closestDist = getDistance(
                        {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates,
                        {latitude: closest.latitude, longitude: closest.longitude} as GeolibInputCoordinates
                    );
                    const currentDist = getDistance(
                        {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates,
                        {latitude: current.latitude, longitude: current.longitude} as GeolibInputCoordinates
                    );
                    return currentDist < closestDist ? current : closest;
                });

                const distanceToClosest = getDistance(
                    {latitude: agencyNode.latitude, longitude: agencyNode.longitude} as GeolibInputCoordinates,
                    {
                        latitude: closestSystemNode.latitude,
                        longitude: closestSystemNode.longitude
                    } as GeolibInputCoordinates
                );

                console.log(`[CREATE_SYSTEM_NODE] ✓ Found existing system node within 500m`);
                console.log(`[CREATE_SYSTEM_NODE]   - System Node ID: ${closestSystemNode.systemNodeId}`);
                console.log(`[CREATE_SYSTEM_NODE]   - Distance: ${distanceToClosest}m`);
                console.log(`[CREATE_SYSTEM_NODE]   - Action: USING EXISTING system node`);

                // Assign agency node to existing system node
                agencyNode.systemParentNode = closestSystemNode;
                agencyNode.systemParentNodeId = closestSystemNode.systemNodeId;
                agencyNode.syncOperationType = OperationType.Update;
                closestSystemNode.agencyNodes.push(agencyNode);

                // Also assign nearby nodes to the same system node
                nearbyNodes.forEach(nearNode => {
                    nearNode.systemParentNode = closestSystemNode;
                    nearNode.systemParentNodeId = closestSystemNode.systemNodeId;
                    nearNode.syncOperationType = OperationType.Update;
                    closestSystemNode.agencyNodes.push(nearNode);
                });

                console.log(`[CREATE_SYSTEM_NODE]   - Assigned ${1 + nearbyNodes.length} agency node(s) to existing system node`);
            } else {
                console.log(`[CREATE_SYSTEM_NODE] ✗ No existing system node found within 500m`);
                console.log(`[CREATE_SYSTEM_NODE]   - Action: CREATING NEW system node`);

                // finally, take centroid of nodes and create a system node from them.
                const systemNodeCenter: { latitude: number; longitude: number } | false = getCenter(
                    [...nearbyNodes, agencyNode].map((finalNearNode) => {
                        return {latitude: finalNearNode.latitude, longitude: finalNearNode.longitude};
                    })
                );
                if (systemNodeCenter) {
                    const newSystemNode = new SystemNode(
                        systemNodeCenter!.latitude, systemNodeCenter!.longitude, v7(), OperationType.Add
                    );
                    newSystemNode.agencyNodes = [...nearbyNodes, agencyNode];
                    [...nearbyNodes, agencyNode].forEach(finalChildNode => {
                        finalChildNode.systemParentNode = newSystemNode;
                        finalChildNode.systemParentNodeId = newSystemNode.systemNodeId;
                        finalChildNode.syncOperationType = OperationType.Update;
                    });

                    systemNodes.push(newSystemNode);

                    console.log(`[CREATE_SYSTEM_NODE]   - New System Node ID: ${newSystemNode.systemNodeId}`);
                    console.log(`[CREATE_SYSTEM_NODE]   - Assigned ${newSystemNode.agencyNodes.length} agency node(s) to new system node`);
                }
            }
        }
    }

    // Now we need to merge the system nodes.
    // By looking at each node that has a straight line distance of less than or equal 150 m.
    // The system nodes will be merged along with their children, and the center will be calculated again.
    let systemNodesToDelete: Set<string> = new Set<string>();

    // Store merged system nodes separately.
    let mergedSystemNodes: Array<SystemNode> = [];
    let oldMergedNodeCount = mergedSystemNodes.length;

    do {
        // We need a set to make sure that a particular system node has been processed.
        const processedSystemNodes: Set<string> = new Set<string>();
        oldMergedNodeCount = mergedSystemNodes.length;
        mergedSystemNodes = [];
        for (const systemNode of systemNodes) {

            // check if the system node is already processed
            if (!processedSystemNodes.has(systemNode.systemNodeId) && systemNode.syncOperationType === OperationType.Add) {
                // find other system nodes that are in the vicinity of 150 m.
                let nearbySystemNodes: SystemNode[] = systemNodes.filter((potentialNearSystemNode: SystemNode) => {
                    return potentialNearSystemNode.systemNodeId !== systemNode.systemNodeId &&
                        !processedSystemNodes.has(potentialNearSystemNode.systemNodeId) &&
                        getDistance(
                            {
                                latitude: potentialNearSystemNode.latitude, longitude: potentialNearSystemNode.longitude
                            } as GeolibInputCoordinates,
                            {
                                latitude: systemNode.latitude, longitude: systemNode.longitude
                            } as GeolibInputCoordinates
                        ) <= 150;
                });

                if (nearbySystemNodes.length) {
                    const mergedSystemNodeCenter: { latitude: number; longitude: number } | false = getCenter(
                        [...nearbySystemNodes, systemNode].flatMap((nearSystemNode) => {
                            return nearSystemNode.agencyNodes.map(agencyNode => {
                                return {latitude: agencyNode.latitude, longitude: agencyNode.longitude};
                            })
                        })
                    );
                    if (mergedSystemNodeCenter) {
                        const newMergedSystemNode = new SystemNode(
                            mergedSystemNodeCenter.latitude, mergedSystemNodeCenter.longitude, v7(), OperationType.Add
                        );
                        newMergedSystemNode.agencyNodes = [...nearbySystemNodes, systemNode].flatMap((nearSystemNode) => {
                            systemNodesToDelete.add(nearSystemNode.systemNodeId);
                            nearSystemNode.syncOperationType = OperationType.Delete;
                            return nearSystemNode.agencyNodes.map(agencyNode => {
                                agencyNode.systemParentNodeId = newMergedSystemNode.systemNodeId;
                                agencyNode.systemParentNode = newMergedSystemNode;
                                agencyNode.syncOperationType = OperationType.Update
                                return agencyNode
                            })
                        })
                        mergedSystemNodes.push(newMergedSystemNode);
                    }
                } else {
                    mergedSystemNodes.push(systemNode);
                }
                // At last, add to the list of processed system nodes
                [...nearbySystemNodes, systemNode].forEach(sysNode => {
                    processedSystemNodes.add(sysNode.systemNodeId);
                })
            }
        }
        systemNodes = mergedSystemNodes.length ? mergedSystemNodes : systemNodes;
    } while (mergedSystemNodes.length !== oldMergedNodeCount)

    const transaction: Transaction = await sequelize.transaction();
    try {
        await new SystemNodeRepository().batchUpsertSystemNodes(mergedSystemNodes.map((systemNode) => {
                if (systemNode.syncOperationType === OperationType.Add) {
                    return {
                        systemNodeId: systemNode.systemNodeId,
                        longitude: systemNode.longitude,
                        latitude: systemNode.latitude
                    }
                }
                return {};
            }).filter(systemNodeObject => Object.keys(systemNodeObject).length),
            true, ["systemNodeId"], ["latitude", "longitude"], [], transaction
        )

        for (const agencyNode of agencyNodes) {
            if (agencyNode.syncOperationType === OperationType.Update) {
                await new AgencyNodeRepository().updateAgencyNode({
                    systemParentNodeId: agencyNode.systemParentNode?.systemNodeId
                }, {
                    id: agencyNode.id
                }, {
                    ...(transaction ? {transaction} : {}),
                })
            }
        }

        if (systemNodesToDelete.size) {
            await new SystemNodeRepository().deleteSystemNode({
                where: {
                    systemNodeId: {
                        [Op.in]: Array.from(systemNodesToDelete)
                    }
                },
                ...(transaction ? {transaction} : {}),
            })
        }

        await transaction.commit();
    } catch (error: any) {
        // console.log(error)
        await transaction.rollback();
    }
}

export async function determineAgencyNodeType(agencyId: string, locationType: string | null, parentStation: string | null, agencyConfig: any = null): Promise<string> {
    // Construct a unique key
    const key =
        // ${agencyId}_
        `${locationType || ""}_${parentStation ? 'Station ID' : ""}`;
    // const filePath = path.resolve(__dirname, "..", "util", "globalConfig.json");
    //
    // // Read the globalConfig.json file
    if (!agencyConfig) {
        agencyConfig = await getAgencyMeta(false, false, false, false, true);
    }
    // console.log(key, agencyConfig[agencyId][key]);
    // JSON.parse(await fs.readFile(filePath, "utf8"));
    //
    // if (!agencyConfig.mapping) {
    //     throw new Error("Mapping data not found in globalConfig.json");
    // }

    // Check if agency exists in config
    if (!agencyConfig[agencyId]) {
        // console.log(`[determineAgencyNodeType] Agency ${agencyId} not found in config, using default mapping`);
        // Return default node type based on location_type and parent_station
        if (parentStation) {
            return "STOP(AGENCY)"; // Stop with parent station
        } else if (locationType === "1") {
            return "STATION"; // Station/parent station
        } else {
            return "STOP(AGENCY)"; // Default to stop
        }
    }

    // Default to STOP(AGENCY) if no specific mapping matches
    return agencyConfig[agencyId]['mapping'][key] || "STOP(AGENCY)";
}

export async function getAgencyMeta(fetchName: boolean = true, fetchIdentifier: boolean = true, fetchColor: boolean = false, fetchMapping: boolean = false, fetchAgencyType: boolean = false): Promise<any> {
    const configPath = path.resolve(__dirname, "..", "util", "globalConfig.json");
    const fileContent = await fs.readFile(configPath, "utf8");

    // Just cast the JSON structure directly to avoid `unknown`
    const gtfsAgencyConfig = (JSON.parse(fileContent) as {
        agencyList: Record<string, {
            mapping: Record<string, any>;
            color: string;
            isGtfs?: boolean,
            agencyName: string
        }>;
    }).agencyList;

    if (fetchIdentifier && !fetchColor && !fetchMapping && !fetchAgencyType) return Object.keys(gtfsAgencyConfig);

    if (fetchColor && fetchMapping && fetchAgencyType && fetchName) return gtfsAgencyConfig;

    const result: Record<string, any> = {};

    for (const [agency, meta] of Object.entries(gtfsAgencyConfig)) {
        result[agency] = {};
        if (fetchColor) result[agency].color = meta.color;
        if (fetchMapping) result[agency].mapping = meta.mapping;
        if (fetchAgencyType) result[agency].isGtfs = meta.isGtfs;
        if (fetchName) result[agency].agencyName = meta.agencyName;

    }

    return result;
}

export async function searchNoTransferTrip(
    originSystemNode: string,
    destinationSystemNode: string,
    originNodeId: number,
    destinationNodeId: number,
    departureTime: string,
    flexibility: number,
    searchDepth: number,
    anchorOriginToDepthOriginNodeDuration: number | null = null,
    depthDestinationNodeToAnchorDestinationDuration: number | null = null,
    anchorOriginToDepthOriginNodeDistance: number | null = null,
    depthDestinationNodeToAnchorDestinationDistance: number | null = null
): Promise<any> {
    // return [];
    const session: Session = neo4jDriver.session({database: 'neo4j'});
    try {
        const query = `
        // ═══ PRE-COMPUTATION PHASE ═══
        MATCH
          (preEnd)
          (()-[:WALK]-()){0,1}
          (end_:agency_nodes {agency_node_id: toInteger($destinationNodeId)})
        WITH DISTINCT preEnd
        MATCH ()-[dLast:DRIVE]->(preEnd)
        WITH collect(DISTINCT dLast.pattern_id) AS validLastPatterns

        // ═══ FORWARD SEARCH ═══
        MATCH
          (start:agency_nodes {agency_node_id: toInteger($originNodeId)})
          (()-[w0:WALK]-()){0,1}
          (n)
        WITH validLastPatterns, n, w0

        MATCH (n)-[d1:DRIVE]->(m)
        WHERE
          d1.pattern_id IN validLastPatterns AND
          d1.departure_time + duration({minutes: coalesce(d1.departure_flexibility, 0)}) >=
                        datetime($departureTime) + duration({seconds: coalesce($anchorOriginToDepthOriginNodeDuration, 0) + coalesce(w0[0].walk_duration, 0)}) + duration({minutes: coalesce(n.rider_transit_time, 0)}) AND
          d1.departure_time <= datetime($departureTime) + duration({minutes: $flexibility}) + duration({seconds: coalesce($anchorOriginToDepthOriginNodeDuration, 0) + coalesce(w0[0].walk_duration, 0)}) + duration({minutes: coalesce(n.rider_transit_time, 0)})
        WITH
          m,
          d1.trip_id AS targetTripLeg1,
          d1.route_id AS targetRouteLeg1,
          d1.pattern_id AS targetPatternLeg1,
          d1.departure_time AS departureLeg1,
          d1.arrival_time AS tempArrivalLeg1,
          d1.rank AS startRankLeg1,
          d1.trip_date AS tripDateLeg1,
          coalesce($anchorOriginToDepthOriginNodeDuration, 0.0) + coalesce(w0[0].walk_duration, 0.0) AS originWalkDuration,
          coalesce($anchorOriginToDepthOriginNodeDistance, 0.0) + coalesce(w0[0].walk_distance, 0.0) AS originWalkDistance,
          n.agency_node_id AS tripOriginNodeId,
          n.system_node_id AS leg1StartSystemNodeId,
          coalesce(d1.departure_flexibility, 0) AS departureFlexibilityLeg1,
          coalesce(n.rider_transit_time, 0) AS originRiderTransitTime

        MATCH
          (m)
          (()-[d2:DRIVE]->
            ()
            WHERE d2.trip_id = targetTripLeg1 AND d2.rank > startRankLeg1){0, }
          (tripEndNode)
          (()-[wEnd:WALK]-()){0,1}
          (end:agency_nodes {agency_node_id: toInteger($destinationNodeId)})
        WITH
          targetTripLeg1,
          targetRouteLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          leg1StartSystemNodeId,
          tripEndNode,
          CASE
            WHEN size(d2) > 0 THEN last(d2).arrival_time
            ELSE tempArrivalLeg1
          END AS arrivalLeg1,
          CASE
            WHEN size(d2) > 0 THEN last(d2).rank + 1
            ELSE startRankLeg1 + 1
          END AS endRankLeg1,
          coalesce($depthDestinationNodeToAnchorDestinationDuration, 0.0) + coalesce(wEnd[0].walk_duration, 0.0) AS destinationWalkDuration,
          coalesce($depthDestinationNodeToAnchorDestinationDistance, 0.0) + coalesce(wEnd[0].walk_distance, 0.0) AS destinationWalkDistance,
          (CASE
            WHEN tripOriginNodeId = toInteger($originNodeId) THEN 0
            ELSE 1
          END) +
          (CASE
            WHEN tripEndNode.agency_node_id = toInteger($destinationNodeId) THEN 0
            ELSE 2
          END) AS originDestinationPairSelected,
          departureFlexibilityLeg1,
          CASE
            WHEN departureFlexibilityLeg1 = 0 THEN duration('PT0S')
            WHEN departureLeg1 >= datetime($departureTime) THEN duration('PT0S')
            ELSE duration.between(departureLeg1, datetime($departureTime))
          END AS departureDelayLeg1,
          originRiderTransitTime

        WITH
          targetRouteLeg1,
          departureLeg1,
          targetTripLeg1,
          targetPatternLeg1,
          startRankLeg1,
          tripDateLeg1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          tripEndNode,
          arrivalLeg1,
          endRankLeg1,
          destinationWalkDuration,
          destinationWalkDistance,
          originDestinationPairSelected,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          arrivalLeg1 + departureDelayLeg1 AS adjustedArrivalLeg1,
          leg1StartSystemNodeId,
          tripEndNode.system_node_id AS leg1EndSystemNodeId,
          originRiderTransitTime
        WHERE
          adjustedArrivalLeg1 > departureLeg1 AND
          leg1StartSystemNodeId <> leg1EndSystemNodeId

        WITH
          targetRouteLeg1,
          departureLeg1,
          targetTripLeg1,
          targetPatternLeg1,
          startRankLeg1,
          tripDateLeg1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          tripEndNode,
          arrivalLeg1,
          endRankLeg1,
          destinationWalkDuration,
          destinationWalkDistance,
          originDestinationPairSelected,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          originRiderTransitTime

        // ═══ DEDUP ═══
        ORDER BY
          targetRouteLeg1 ASC,
          departureLeg1 ASC,
          (endRankLeg1 - startRankLeg1) ASC,
          (duration.between(departureLeg1, adjustedArrivalLeg1).seconds +
            originWalkDuration + destinationWalkDuration) ASC
        WITH
          targetRouteLeg1,
          departureLeg1,
          head(collect(targetTripLeg1)) AS targetTripLeg1,
          head(collect(targetPatternLeg1)) AS targetPatternLeg1,
          head(collect(startRankLeg1)) AS startRankLeg1,
          head(collect(tripDateLeg1)) AS tripDateLeg1,
          head(collect(originWalkDuration)) AS originWalkDuration,
          head(collect(originWalkDistance)) AS originWalkDistance,
          head(collect(tripOriginNodeId)) AS tripOriginNodeId,
          head(collect(tripEndNode)) AS tripEndNode,
          head(collect(arrivalLeg1)) AS arrivalLeg1,
          head(collect(endRankLeg1)) AS endRankLeg1,
          head(collect(destinationWalkDuration)) AS destinationWalkDuration,
          head(collect(destinationWalkDistance)) AS destinationWalkDistance,
          head(collect(originDestinationPairSelected)) AS originDestinationPairSelected,
          head(collect(departureFlexibilityLeg1)) AS departureFlexibilityLeg1,
          head(collect(departureDelayLeg1)) AS departureDelayLeg1,
          head(collect(adjustedArrivalLeg1)) AS adjustedArrivalLeg1,
          head(collect(originRiderTransitTime)) AS originRiderTransitTime,
          head(collect(coalesce(tripEndNode.rider_transit_time, 0))) AS destinationRiderTransitTime

        RETURN
          [targetTripLeg1] AS tripIDs,
          [targetPatternLeg1] AS patternIDs,
          [targetRouteLeg1] AS routeIDs,
          [] AS transferStops,
                    [] AS transferWalkDurations,
          [] AS transferWalkDistances,
          [toString(departureLeg1), toString(arrivalLeg1)] AS originalDepartureArrivalDateTimes,
          [
            toString(departureLeg1 + departureDelayLeg1),
            toString(adjustedArrivalLeg1)
          ] AS adjustedDepartureArrivalDateTimes,
          [departureDelayLeg1] AS addedDelay,
          [startRankLeg1, endRankLeg1] AS stopRanks,
          "Primary" AS tripClassification,
          [0] AS transferTime,
          [
            round(duration.between(departureLeg1 + departureDelayLeg1, adjustedArrivalLeg1).seconds / 60.0 * 100) / 100
          ] AS legTime,
          $searchDepth AS combination,
          [
            round(originWalkDuration / 60.0 * 100) / 100,
            round(destinationWalkDuration / 60.0 * 100) / 100
          ] AS walkDurations,
          [
            round(originWalkDistance * 100) / 100,
            round(destinationWalkDistance * 100) / 100
          ] AS walkDistances,
          originDestinationPairSelected,
          [toInteger($originNodeId), toInteger($destinationNodeId)] AS riderSelectedAgencyNodes,
          toString(departureLeg1 - duration({minutes: originRiderTransitTime}) -duration({seconds :coalesce(originWalkDuration) }) ) AS originalDepartureTime,
          toString(adjustedArrivalLeg1 + duration({minutes: destinationRiderTransitTime}) + duration({seconds: coalesce(destinationWalkDuration, 0)})  ) AS originalArrivalTime
        `;

        const params = {
            departureTime,
            flexibility,
            originSystemNode,
            destinationSystemNode,
            originNodeId,
            destinationNodeId,
            searchDepth,
            anchorOriginToDepthOriginNodeDuration,
            depthDestinationNodeToAnchorDestinationDuration,
            anchorOriginToDepthOriginNodeDistance,
            depthDestinationNodeToAnchorDestinationDistance
        };

        // console.log('searchNoTransferTrip params:', params);

        const result = await session.run(query, params);
        return result.records.map(record => record.toObject());
    } catch (err: any) {
        console.log("searchNoTransferTrip error:", err);
        return [];
    } finally {
        await session.close();
    }
}

export async function searchOneTransferTrip(
    originSystemNode: string,
    destinationSystemNode: string,
    originNodeId: number,
    destinationNodeId: number,
    departureTime: string,
    flexibility: number,
    searchDepth: number,
    maxTransferWaitTime: number,
    anchorOriginToDepthOriginNodeDuration: number | null = null,
    depthDestinationNodeToAnchorDestinationDuration: number | null = null,
    anchorOriginToDepthOriginNodeDistance: number | null = null,
    depthDestinationNodeToAnchorDestinationDistance: number | null = null
): Promise<any> {
    // return [];
    const session: Session = neo4jDriver.session({database: 'neo4j'});
    try {
        const query = `
        // ═══ PRE-COMPUTATION PHASE ═══
        MATCH
          (preEnd)
          (()-[:WALK]-()){0,1}
          (end_:agency_nodes {agency_node_id: toInteger($destinationNodeId)})
        WITH DISTINCT preEnd
        MATCH ()-[dLast:DRIVE]->(preEnd)
        WITH collect(DISTINCT dLast.pattern_id) AS validLastPatterns

        MATCH (leg2Entry)-[dL:DRIVE]->()
        WHERE dL.pattern_id IN validLastPatterns
        WITH DISTINCT validLastPatterns, leg2Entry
        MATCH (pw)(()-[:WALK]-()){1,1}(leg2Entry)
        WITH DISTINCT validLastPatterns, pw
        MATCH ()-[dM:DRIVE]->(pw)
        WITH validLastPatterns, collect(DISTINCT dM.pattern_id) AS validFirstPatterns

        // ═══ FORWARD SEARCH — LEG 1 ═══
        MATCH
          (start:agency_nodes {agency_node_id: toInteger($originNodeId)})
          (()-[w0:WALK]-()){0,1}
          (n)
        WITH validLastPatterns, validFirstPatterns, n, w0, coalesce(n.rider_transit_time, 0) AS originRiderTransitTime

        MATCH (n)-[d1:DRIVE]->(m)
        WHERE
          d1.pattern_id IN validFirstPatterns AND
          d1.departure_time + duration({minutes: coalesce(d1.departure_flexibility, 0)}) >=
                        datetime($departureTime) + duration({seconds: coalesce($anchorOriginToDepthOriginNodeDuration, 0) + coalesce(w0[0].walk_duration, 0)}) + duration({minutes: coalesce(n.rider_transit_time, 0)}) AND
          d1.departure_time <= datetime($departureTime) + duration({minutes: $flexibility}) + duration({seconds: coalesce($anchorOriginToDepthOriginNodeDuration, 0) + coalesce(w0[0].walk_duration, 0)}) + duration({minutes: coalesce(n.rider_transit_time, 0)})
        WITH
          validLastPatterns,
          m,
          d1.trip_id AS targetTripLeg1,
          d1.route_id AS targetRouteLeg1,
          d1.arrival_time AS tempArrivalLeg1,
          d1.pattern_id AS targetPatternLeg1,
          d1.departure_time AS departureLeg1,
          d1.rank AS startRankLeg1,
          d1.trip_date AS tripDateLeg1,
          coalesce($anchorOriginToDepthOriginNodeDuration, 0.0) + coalesce(w0[0].walk_duration, 0.0) AS originWalkDuration,
          coalesce($anchorOriginToDepthOriginNodeDistance, 0.0) + coalesce(w0[0].walk_distance, 0.0) AS originWalkDistance,
          n.agency_node_id AS tripOriginNodeId,
          n.system_node_id AS leg1StartSystemNodeId,
          coalesce(d1.departure_flexibility, 0) AS departureFlexibilityLeg1,
          originRiderTransitTime

        MATCH
          (m)
          (()-[d2:DRIVE]->
            ()
            WHERE d2.trip_id = targetTripLeg1 AND d2.rank > startRankLeg1){0, }
          (preWalk1)
        WITH
          validLastPatterns,
          preWalk1,
          targetTripLeg1,
          targetRouteLeg1,
          leg1StartSystemNodeId,
          CASE
            WHEN size(d2) > 0 THEN last(d2).arrival_time
            ELSE tempArrivalLeg1
          END AS arrivalLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          CASE
            WHEN size(d2) > 0 THEN last(d2).rank + 1
            ELSE startRankLeg1 + 1
          END AS endRankLeg1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          CASE
            WHEN departureFlexibilityLeg1 = 0 THEN duration('PT0S')
            WHEN departureLeg1 >= datetime($departureTime) THEN duration('PT0S')
            ELSE duration.between(departureLeg1, datetime($departureTime))
          END AS departureDelayLeg1,
          originRiderTransitTime

        WITH
          validLastPatterns,
          preWalk1,
          targetTripLeg1,
          targetRouteLeg1,
          arrivalLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          arrivalLeg1 + departureDelayLeg1 AS adjustedArrivalLeg1,
          leg1StartSystemNodeId,
          originRiderTransitTime
        WHERE
          adjustedArrivalLeg1 > departureLeg1 AND
          leg1StartSystemNodeId <> preWalk1.system_node_id

        // ═══ TRANSFER 1 ═══
        MATCH (preWalk1)(()-[w1:WALK]-()){1,1}(n1)
        WITH
          validLastPatterns,
          targetRouteLeg1,
          n1,
          targetTripLeg1,
          arrivalLeg1,
          targetPatternLeg1,
          w1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          n1.agency_node_id AS transferStop1,
          n1.system_node_id AS leg2StartSystemNodeId,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          coalesce(preWalk1.rider_transit_time, 0) + coalesce(n1.rider_transit_time, 0) AS transferRiderTransitDuration1,
          coalesce(w1[0].walk_duration, 0) AS intermediateWalkDuration1,
          coalesce(w1[0].walk_distance, 0) AS intermediateWalkDistance1,
          originRiderTransitTime

        // ═══ FORWARD SEARCH — LEG 2 ═══
        MATCH (n1)-[d3:DRIVE]->(m2)
        WHERE
          d3.pattern_id IN validLastPatterns AND
          d3.departure_time + duration({minutes: coalesce(d3.departure_flexibility, 0)}) >=
                        adjustedArrivalLeg1 + duration({seconds: intermediateWalkDuration1}) + duration({minutes: transferRiderTransitDuration1}) AND
                    d3.departure_time <= adjustedArrivalLeg1 + duration({minutes: $maxTransferWaitTime}) + duration({minutes: transferRiderTransitDuration1}) AND
          d3.pattern_id <> targetPatternLeg1 AND
          d3.route_id <> targetRouteLeg1
        WITH
          m2,
          d3.trip_id AS targetTripLeg2,
          d3.route_id AS targetRouteLeg2,
          d3.pattern_id AS targetPatternLeg2,
          d3.departure_time AS departureLeg2,
          d3.arrival_time AS tempArrivalLeg2,
          d3.rank AS startRankLeg2,
          d3.trip_date AS tripDateLeg2,
          leg2StartSystemNodeId,
          targetTripLeg1,
          targetRouteLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          arrivalLeg1,
          transferStop1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          transferRiderTransitDuration1,
          coalesce(d3.departure_flexibility, 0) AS departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          originRiderTransitTime

        MATCH
          (m2)
          (()-[d4:DRIVE]->
            ()
            WHERE d4.trip_id = targetTripLeg2 AND d4.rank > startRankLeg2){0, }
          (tripEndNode)
          (()-[wEnd:WALK]-()){0,1}
          (end:agency_nodes {agency_node_id: toInteger($destinationNodeId)})
        WITH
          targetTripLeg1,
          targetTripLeg2,
          targetPatternLeg1,
          targetPatternLeg2,
          targetRouteLeg1,
          targetRouteLeg2,
          departureLeg1,
          departureLeg2,
          startRankLeg1,
          endRankLeg1,
          startRankLeg2,
          tripDateLeg1,
          tripDateLeg2,
          arrivalLeg1,
          transferStop1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          leg2StartSystemNodeId,
          tripEndNode,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          CASE
            WHEN size(d4) > 0 THEN last(d4).arrival_time
            ELSE tempArrivalLeg2
          END AS arrivalLeg2,
          CASE
            WHEN size(d4) > 0 THEN last(d4).rank + 1
            ELSE startRankLeg2 + 1
          END AS endRankLeg2,
          coalesce($depthDestinationNodeToAnchorDestinationDuration, 0.0) + coalesce(wEnd[0].walk_duration, 0.0) AS destinationWalkDuration,
          coalesce($depthDestinationNodeToAnchorDestinationDistance, 0.0) + coalesce(wEnd[0].walk_distance, 0.0) AS destinationWalkDistance,
          (CASE
            WHEN tripOriginNodeId = toInteger($originNodeId) THEN 0
            ELSE 1
          END) +
          (CASE
            WHEN tripEndNode.agency_node_id = toInteger($destinationNodeId) THEN 0
            ELSE 2
          END) AS originDestinationPairSelected,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
                    transferRiderTransitDuration1,
          departureFlexibilityLeg2,
          CASE
            WHEN departureFlexibilityLeg2 = 0 THEN duration('PT0S')
                        WHEN departureLeg2 >= adjustedArrivalLeg1 + duration({seconds: intermediateWalkDuration1}) + duration({minutes: transferRiderTransitDuration1}) THEN duration('PT0S')
                        ELSE duration.between(departureLeg2, adjustedArrivalLeg1 + duration({seconds: intermediateWalkDuration1}) + duration({minutes: transferRiderTransitDuration1}))
          END AS departureDelayLeg2,
          originRiderTransitTime

        WITH
          targetTripLeg1,
          targetTripLeg2,
          targetPatternLeg1,
          targetPatternLeg2,
          targetRouteLeg1,
          targetRouteLeg2,
          departureLeg1,
          departureLeg2,
          startRankLeg1,
          endRankLeg1,
          startRankLeg2,
          tripDateLeg1,
          tripDateLeg2,
          arrivalLeg1,
          transferStop1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          leg2StartSystemNodeId,
          tripEndNode,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          arrivalLeg2,
          endRankLeg2,
          destinationWalkDuration,
          destinationWalkDistance,
          originDestinationPairSelected,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          departureFlexibilityLeg2,
          departureDelayLeg2,
          arrivalLeg2 + departureDelayLeg2 AS adjustedArrivalLeg2,
          tripEndNode.system_node_id AS leg2EndSystemNodeId,
          originRiderTransitTime
        WHERE
          adjustedArrivalLeg2 > departureLeg2 AND
          leg2StartSystemNodeId <> leg2EndSystemNodeId

        WITH
          targetTripLeg1,
          targetTripLeg2,
          targetPatternLeg1,
          targetPatternLeg2,
          targetRouteLeg1,
          targetRouteLeg2,
          departureLeg1,
          departureLeg2,
          startRankLeg1,
          endRankLeg1,
          startRankLeg2,
          tripDateLeg1,
          tripDateLeg2,
          arrivalLeg1,
          transferStop1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          tripEndNode,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          arrivalLeg2,
          endRankLeg2,
          destinationWalkDuration,
          destinationWalkDistance,
          originDestinationPairSelected,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          departureFlexibilityLeg2,
          departureDelayLeg2,
          adjustedArrivalLeg2,
          originRiderTransitTime

        // ═══ DEDUP ═══
        ORDER BY
          targetRouteLeg1 ASC,
          departureLeg1 ASC,
          (endRankLeg1 - startRankLeg1) ASC,
          targetRouteLeg2 ASC,
          departureLeg2 ASC,
          (endRankLeg2 - startRankLeg2) ASC,
          (duration.between(departureLeg1, adjustedArrivalLeg2).seconds +
            originWalkDuration + destinationWalkDuration) ASC
        WITH
          targetRouteLeg1,
          departureLeg1,
          targetRouteLeg2,
          head(collect(targetTripLeg1)) AS targetTripLeg1,
          head(collect(targetTripLeg2)) AS targetTripLeg2,
          head(collect(targetPatternLeg1)) AS targetPatternLeg1,
          head(collect(targetPatternLeg2)) AS targetPatternLeg2,
          head(collect(departureLeg2)) AS departureLeg2,
          head(collect(startRankLeg1)) AS startRankLeg1,
          head(collect(endRankLeg1)) AS endRankLeg1,
          head(collect(startRankLeg2)) AS startRankLeg2,
          head(collect(endRankLeg2)) AS endRankLeg2,
          head(collect(tripDateLeg1)) AS tripDateLeg1,
          head(collect(tripDateLeg2)) AS tripDateLeg2,
          head(collect(arrivalLeg1)) AS arrivalLeg1,
          head(collect(arrivalLeg2)) AS arrivalLeg2,
          head(collect(originWalkDuration)) AS originWalkDuration,
          head(collect(originWalkDistance)) AS originWalkDistance,
          head(collect(destinationWalkDuration)) AS destinationWalkDuration,
          head(collect(destinationWalkDistance)) AS destinationWalkDistance,
          head(collect(transferStop1)) AS transferStop1,
          head(collect(tripOriginNodeId)) AS tripOriginNodeId,
          head(collect(tripEndNode)) AS tripEndNode,
          head(collect(intermediateWalkDuration1)) AS intermediateWalkDuration1,
          head(collect(intermediateWalkDistance1)) AS intermediateWalkDistance1,
          head(collect(originDestinationPairSelected)) AS originDestinationPairSelected,
          head(collect(departureFlexibilityLeg1)) AS departureFlexibilityLeg1,
          head(collect(departureDelayLeg1)) AS departureDelayLeg1,
          head(collect(adjustedArrivalLeg1)) AS adjustedArrivalLeg1,
          head(collect(departureFlexibilityLeg2)) AS departureFlexibilityLeg2,
          head(collect(departureDelayLeg2)) AS departureDelayLeg2,
          head(collect(adjustedArrivalLeg2)) AS adjustedArrivalLeg2,
          head(collect(originRiderTransitTime)) AS originRiderTransitTime,
          head(collect(coalesce(tripEndNode.rider_transit_time, 0))) AS destinationRiderTransitTime

        RETURN
          [targetTripLeg1, targetTripLeg2] AS tripIDs,
          [targetPatternLeg1, targetPatternLeg2] AS patternIDs,
          [targetRouteLeg1, targetRouteLeg2] AS routeIDs,
          [transferStop1] AS transferStops,
                    [
                        round(intermediateWalkDuration1 / 60.0 * 100) / 100
                    ] AS transferWalkDurations,
          [
            round(intermediateWalkDistance1 * 100) / 100
          ] AS transferWalkDistances,
          [
            toString(departureLeg1),
            toString(arrivalLeg1),
            toString(departureLeg2),
            toString(arrivalLeg2)
          ] AS originalDepartureArrivalDateTimes,
          [
            toString(departureLeg1 + departureDelayLeg1),
            toString(adjustedArrivalLeg1),
            toString(departureLeg2 + departureDelayLeg2),
            toString(adjustedArrivalLeg2)
          ] AS adjustedDepartureArrivalDateTimes,
          [departureDelayLeg1, departureDelayLeg2] AS addedDelay,
          [startRankLeg1, endRankLeg1, startRankLeg2, endRankLeg2] AS stopRanks,
          "Secondary" AS tripClassification,
          [
            0,
            round(duration.between(adjustedArrivalLeg1, departureLeg2 + departureDelayLeg2).seconds / 60.0 * 100) / 100
          ] AS transferTime,
          [
            round(duration.between(departureLeg1 + departureDelayLeg1, adjustedArrivalLeg1).seconds / 60.0 * 100) / 100,
            round(duration.between(departureLeg2 + departureDelayLeg2, adjustedArrivalLeg2).seconds / 60.0 * 100) / 100
          ] AS legTime,
          $searchDepth AS combination,
          [
            round(originWalkDuration / 60.0 * 100) / 100,
            round(destinationWalkDuration / 60.0 * 100) / 100
          ] AS walkDurations,
          [
            round(originWalkDistance * 100) / 100,
            round(destinationWalkDistance * 100) / 100
          ] AS walkDistances,
          originDestinationPairSelected,
          [toInteger($originNodeId), toInteger($destinationNodeId)] AS riderSelectedAgencyNodes,
          toString(departureLeg1 - duration({minutes: originRiderTransitTime})   -duration({seconds :coalesce(originWalkDuration) }) ) AS originalDepartureTime,
          toString(adjustedArrivalLeg2 + duration({minutes: destinationRiderTransitTime}) + duration({seconds: coalesce(destinationWalkDuration, 0)}) ) AS originalArrivalTime
        `;

        const params = {
            departureTime,
            flexibility,
            originSystemNode,
            destinationSystemNode,
            originNodeId,
            destinationNodeId,
            maxTransferWaitTime,
            searchDepth,
            anchorOriginToDepthOriginNodeDuration,
            depthDestinationNodeToAnchorDestinationDuration,
            anchorOriginToDepthOriginNodeDistance,
            depthDestinationNodeToAnchorDestinationDistance
        };

        // Build the fully-interpolated query string for debugging
        // const debugQuery = query
        //     .replace(/\$departureTime/g, JSON.stringify(params.departureTime))
        //     .replace(/\$flexibility/g, String(params.flexibility))
        //     .replace(/\$originSystemNode/g, JSON.stringify(params.originSystemNode))
        //     .replace(/\$destinationSystemNode/g, JSON.stringify(params.destinationSystemNode))
        //     .replace(/\$originNodeId/g, String(params.originNodeId))
        //     .replace(/\$destinationNodeId/g, String(params.destinationNodeId))
        //     .replace(/\$maxTransferWaitTime/g, String(params.maxTransferWaitTime))
        //     .replace(/\$searchDepth/g, String(params.searchDepth))
        //     .replace(/\$anchorOriginToDepthOriginNodeDuration/g, String(params.anchorOriginToDepthOriginNodeDuration ?? 0))
        //     .replace(/\$depthDestinationNodeToAnchorDestinationDuration/g, String(params.depthDestinationNodeToAnchorDestinationDuration ?? 0))
        //     .replace(/\$anchorOriginToDepthOriginNodeDistance/g, String(params.anchorOriginToDepthOriginNodeDistance ?? 0))
        //     .replace(/\$depthDestinationNodeToAnchorDestinationDistance/g, String(params.depthDestinationNodeToAnchorDestinationDistance ?? 0));

        // console.log("========== searchOneTransferTrip FULL QUERY WITH VALUES ==========");
        // console.log(debugQuery);
        // console.log("===================================================================");

        const result = await session.run(query, params);
        return result.records.map(record => record.toObject());
    } catch (err: any) {
        console.log("searchOneTransferTrip error:", err);
        return [];
    } finally {
        await session.close();
    }
}

export async function searchTwoTransferTrip(
    originSystemNode: string,
    destinationSystemNode: string,
    originNodeId: number,
    destinationNodeId: number,
    departureTime: string,
    flexibility: number,
    searchDepth: number,
    maxTransferWaitTime: number,
    anchorOriginToDepthOriginNodeDuration: number | null = null,
    depthDestinationNodeToAnchorDestinationDuration: number | null = null,
    anchorOriginToDepthOriginNodeDistance: number | null = null,
    depthDestinationNodeToAnchorDestinationDistance: number | null = null
): Promise<any> {
    // return [];
    const session: Session = neo4jDriver.session({database: 'neo4j'});
    try {
        const query = `
        // ═══ PRE-COMPUTATION PHASE ═══
        MATCH
          (preEnd)
          (()-[:WALK]-()){0,1}
          (end_:agency_nodes {agency_node_id: toInteger($destinationNodeId)})
        WITH DISTINCT preEnd
        MATCH ()-[dLast:DRIVE]->(preEnd)
        WITH collect(DISTINCT dLast.pattern_id) AS validLastPatterns

        MATCH (leg3Entry)-[dL:DRIVE]->()
        WHERE dL.pattern_id IN validLastPatterns
        WITH DISTINCT validLastPatterns, leg3Entry
        MATCH (pw)(()-[:WALK]-()){1,1}(leg3Entry)
        WITH DISTINCT validLastPatterns, pw
        MATCH ()-[dM:DRIVE]->(pw)
        WITH validLastPatterns, collect(DISTINCT dM.pattern_id) AS validMiddlePatterns

        // ═══ FORWARD SEARCH — LEG 1 ═══
        MATCH
          (start:agency_nodes {agency_node_id: toInteger($originNodeId)})
          (()-[w0:WALK]-()){0,1}
          (n)
        WITH validLastPatterns, validMiddlePatterns, n, w0, coalesce(n.rider_transit_time, 0) AS originRiderTransitTime

        MATCH (n)-[d1:DRIVE]->(m)
        WHERE
          d1.departure_time + duration({minutes: coalesce(d1.departure_flexibility, 0)}) >=
                        datetime($departureTime) + duration({seconds: coalesce($anchorOriginToDepthOriginNodeDuration, 0) + coalesce(w0[0].walk_duration, 0)}) + duration({minutes: coalesce(n.rider_transit_time, 0)}) AND
          d1.departure_time <= datetime($departureTime) + duration({minutes: $flexibility}) + duration({seconds: coalesce($anchorOriginToDepthOriginNodeDuration, 0) + coalesce(w0[0].walk_duration, 0)}) + duration({minutes: coalesce(n.rider_transit_time, 0)})
        WITH
          validLastPatterns,
          validMiddlePatterns,
          m,
          d1.trip_id AS targetTripLeg1,
          d1.route_id AS targetRouteLeg1,
          d1.arrival_time AS tempArrivalLeg1,
          d1.pattern_id AS targetPatternLeg1,
          d1.departure_time AS departureLeg1,
          d1.rank AS startRankLeg1,
          d1.trip_date AS tripDateLeg1,
          coalesce($anchorOriginToDepthOriginNodeDuration, 0.0) + coalesce(w0[0].walk_duration, 0.0) AS originWalkDuration,
          coalesce($anchorOriginToDepthOriginNodeDistance, 0.0) + coalesce(w0[0].walk_distance, 0.0) AS originWalkDistance,
          n.agency_node_id AS tripOriginNodeId,
          n.system_node_id AS leg1StartSystemNodeId,
          coalesce(d1.departure_flexibility, 0) AS departureFlexibilityLeg1,
          originRiderTransitTime

        MATCH
          (m)
          (()-[d2:DRIVE]->
            ()
            WHERE d2.trip_id = targetTripLeg1 AND d2.rank > startRankLeg1){0, }
          (preWalk1)
        WITH
          validLastPatterns,
          validMiddlePatterns,
          preWalk1,
          targetTripLeg1,
          targetRouteLeg1,
          leg1StartSystemNodeId,
          CASE
            WHEN size(d2) > 0 THEN last(d2).arrival_time
            ELSE tempArrivalLeg1
          END AS arrivalLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          CASE
            WHEN size(d2) > 0 THEN last(d2).rank + 1
            ELSE startRankLeg1 + 1
          END AS endRankLeg1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          CASE
            WHEN departureFlexibilityLeg1 = 0 THEN duration('PT0S')
            WHEN departureLeg1 >= datetime($departureTime) THEN duration('PT0S')
            ELSE duration.between(departureLeg1, datetime($departureTime))
          END AS departureDelayLeg1,
          originRiderTransitTime

        WITH
          validLastPatterns,
          validMiddlePatterns,
          preWalk1,
          targetTripLeg1,
          targetRouteLeg1,
          arrivalLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          arrivalLeg1 + departureDelayLeg1 AS adjustedArrivalLeg1,
          leg1StartSystemNodeId,
          originRiderTransitTime
        WHERE
          adjustedArrivalLeg1 > departureLeg1 AND
          leg1StartSystemNodeId <> preWalk1.system_node_id

        // ═══ TRANSFER 1 ═══
        MATCH (preWalk1)(()-[w1:WALK]-()){1,1}(n1)
        WITH
          validLastPatterns,
          validMiddlePatterns,
          n1,
          targetTripLeg1,
          targetRouteLeg1,
          arrivalLeg1,
          targetPatternLeg1,
          w1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          n1.agency_node_id AS transferStop1,
          n1.system_node_id AS leg2StartSystemNodeId,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          coalesce(preWalk1.rider_transit_time, 0) + coalesce(n1.rider_transit_time, 0) AS transferRiderTransitDuration1,
          coalesce(w1[0].walk_duration, 0) AS intermediateWalkDuration1,
          coalesce(w1[0].walk_distance, 0) AS intermediateWalkDistance1,
          originRiderTransitTime

        // ═══ FORWARD SEARCH — LEG 2 ═══
        MATCH (n1)-[d3:DRIVE]->(m2)
        WHERE
          d3.pattern_id IN validMiddlePatterns AND
          d3.departure_time + duration({minutes: coalesce(d3.departure_flexibility, 0)}) >=
                        adjustedArrivalLeg1 + duration({seconds: intermediateWalkDuration1}) + duration({minutes: transferRiderTransitDuration1}) AND
                    d3.departure_time <= adjustedArrivalLeg1 + duration({minutes: $maxTransferWaitTime}) + duration({minutes: transferRiderTransitDuration1}) AND
          d3.pattern_id <> targetPatternLeg1 AND
          d3.route_id <> targetRouteLeg1
        WITH
          validLastPatterns,
          m2,
          d3.trip_id AS targetTripLeg2,
          d3.arrival_time AS tempArrivalLeg2,
          d3.pattern_id AS targetPatternLeg2,
          d3.route_id AS targetRouteLeg2,
          d3.departure_time AS departureLeg2,
          d3.rank AS startRankLeg2,
          d3.trip_date AS tripDateLeg2,
          leg2StartSystemNodeId,
          targetTripLeg1,
          targetRouteLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          arrivalLeg1,
          transferStop1,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          transferRiderTransitDuration1,
          coalesce(d3.departure_flexibility, 0) AS departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          originRiderTransitTime

        MATCH
          (m2)
          (()-[d4:DRIVE]->
            ()
            WHERE d4.trip_id = targetTripLeg2 AND d4.rank > startRankLeg2){0, }
          (preWalk2)
        WITH
          validLastPatterns,
          preWalk2,
          targetTripLeg2,
          targetRouteLeg2,
          leg2StartSystemNodeId,
          CASE
            WHEN size(d4) > 0 THEN last(d4).arrival_time
            ELSE tempArrivalLeg2
          END AS arrivalLeg2,
          targetPatternLeg2,
          departureLeg2,
          startRankLeg2,
          tripDateLeg2,
          targetTripLeg1,
          targetRouteLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          arrivalLeg1,
          transferStop1,
          CASE
            WHEN size(d4) > 0 THEN last(d4).rank + 1
            ELSE startRankLeg2 + 1
          END AS endRankLeg2,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
                    transferRiderTransitDuration1,
          departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          CASE
            WHEN departureFlexibilityLeg2 = 0 THEN duration('PT0S')
                        WHEN departureLeg2 >= adjustedArrivalLeg1 + duration({seconds: intermediateWalkDuration1}) + duration({minutes: transferRiderTransitDuration1}) THEN duration('PT0S')
                        ELSE duration.between(departureLeg2, adjustedArrivalLeg1 + duration({seconds: intermediateWalkDuration1}) + duration({minutes: transferRiderTransitDuration1}))
          END AS departureDelayLeg2,
          originRiderTransitTime

        WITH
          validLastPatterns,
          preWalk2,
          targetTripLeg2,
          targetRouteLeg2,
          arrivalLeg2,
          targetPatternLeg2,
          departureLeg2,
          startRankLeg2,
          tripDateLeg2,
          targetTripLeg1,
          targetRouteLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          arrivalLeg1,
          transferStop1,
          endRankLeg2,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          departureDelayLeg2,
          leg2StartSystemNodeId,
          arrivalLeg2 + departureDelayLeg2 AS adjustedArrivalLeg2,
          originRiderTransitTime
        WHERE
          adjustedArrivalLeg2 > departureLeg2 AND
          leg2StartSystemNodeId <> preWalk2.system_node_id

        // ═══ TRANSFER 2 ═══
        MATCH (preWalk2)(()-[w2:WALK]-()){1,1}(n2)
        WITH
          validLastPatterns,
          n2,
          targetTripLeg2,
          targetRouteLeg2,
          arrivalLeg2,
          targetPatternLeg2,
          departureLeg2,
          startRankLeg2,
          tripDateLeg2,
          targetTripLeg1,
          targetRouteLeg1,
          targetPatternLeg1,
          departureLeg1,
          startRankLeg1,
          tripDateLeg1,
          endRankLeg1,
          endRankLeg2,
          arrivalLeg1,
          transferStop1,
          n2.agency_node_id AS transferStop2,
          n2.system_node_id AS leg3StartSystemNodeId,
          coalesce(preWalk2.rider_transit_time, 0) + coalesce(n2.rider_transit_time, 0) AS transferRiderTransitDuration2,
          coalesce(w2[0].walk_duration, 0) AS intermediateWalkDuration2,
          coalesce(w2[0].walk_distance, 0) AS intermediateWalkDistance2,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          departureDelayLeg2,
          adjustedArrivalLeg2,
          originRiderTransitTime

        // ═══ FORWARD SEARCH — LEG 3 ═══
        MATCH (n2)-[d5:DRIVE]->(m3)
        WHERE
          d5.pattern_id IN validLastPatterns AND
          d5.departure_time + duration({minutes: coalesce(d5.departure_flexibility, 0)}) >=
                        adjustedArrivalLeg2 + duration({seconds: intermediateWalkDuration2}) + duration({minutes: transferRiderTransitDuration2}) AND
                    d5.departure_time <= adjustedArrivalLeg2 + duration({minutes: $maxTransferWaitTime}) + duration({minutes: transferRiderTransitDuration2}) AND
          d5.pattern_id <> targetPatternLeg1 AND
          d5.pattern_id <> targetPatternLeg2 AND
          d5.route_id <> targetRouteLeg1 AND
          d5.route_id <> targetRouteLeg2
        WITH
          m3,
          d5.trip_id AS targetTripLeg3,
          d5.pattern_id AS targetPatternLeg3,
          d5.departure_time AS departureLeg3,
          d5.arrival_time AS tempArrivalLeg3,
          d5.rank AS startRankLeg3,
          d5.trip_date AS tripDateLeg3,
          d5.route_id AS targetRouteLeg3,
          leg3StartSystemNodeId,
          targetTripLeg1,
          targetRouteLeg1,
          targetTripLeg2,
          targetRouteLeg2,
          targetPatternLeg1,
          targetPatternLeg2,
          departureLeg1,
          departureLeg2,
          startRankLeg1,
          endRankLeg1,
          startRankLeg2,
          endRankLeg2,
          tripDateLeg1,
          tripDateLeg2,
          arrivalLeg1,
          arrivalLeg2,
          transferStop1,
          transferStop2,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          departureDelayLeg2,
          adjustedArrivalLeg2,
          transferRiderTransitDuration2,
          coalesce(d5.departure_flexibility, 0) AS departureFlexibilityLeg3,
          intermediateWalkDuration2,
          intermediateWalkDistance2,
          originRiderTransitTime

        MATCH
          (m3)
          (()-[d6:DRIVE]->
            ()
            WHERE d6.trip_id = targetTripLeg3 AND d6.rank > startRankLeg3){0, }
          (tripEndNode)
          (()-[wEnd:WALK]-()){0,1}
          (end:agency_nodes {agency_node_id: toInteger($destinationNodeId)})
        WITH
          targetTripLeg1,
          targetTripLeg2,
          targetTripLeg3,
          targetRouteLeg1,
          targetRouteLeg2,
          targetRouteLeg3,
          targetPatternLeg1,
          targetPatternLeg2,
          targetPatternLeg3,
          departureLeg1,
          departureLeg2,
          departureLeg3,
          startRankLeg1,
          endRankLeg1,
          startRankLeg2,
          endRankLeg2,
          startRankLeg3,
          tripDateLeg1,
          tripDateLeg2,
          tripDateLeg3,
          arrivalLeg1,
          arrivalLeg2,
          transferStop1,
          transferStop2,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          leg3StartSystemNodeId,
          tripEndNode,
          CASE
            WHEN size(d6) > 0 THEN last(d6).arrival_time
            ELSE tempArrivalLeg3
          END AS arrivalLeg3,
          CASE
            WHEN size(d6) > 0 THEN last(d6).rank + 1
            ELSE startRankLeg3 + 1
          END AS endRankLeg3,
          coalesce($depthDestinationNodeToAnchorDestinationDuration, 0.0) + coalesce(wEnd[0].walk_duration, 0.0) AS destinationWalkDuration,
          coalesce($depthDestinationNodeToAnchorDestinationDistance, 0.0) + coalesce(wEnd[0].walk_distance, 0.0) AS destinationWalkDistance,
          (CASE
            WHEN tripOriginNodeId = toInteger($originNodeId) THEN 0
            ELSE 1
          END) +
          (CASE
            WHEN tripEndNode.agency_node_id = toInteger($destinationNodeId) THEN 0
            ELSE 2
          END) AS originDestinationPairSelected,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          departureDelayLeg2,
          adjustedArrivalLeg2,
          departureFlexibilityLeg3,
                    transferRiderTransitDuration2,
          intermediateWalkDuration2,
          intermediateWalkDistance2,
          CASE
            WHEN departureFlexibilityLeg3 = 0 THEN duration('PT0S')
                        WHEN departureLeg3 >= adjustedArrivalLeg2 + duration({seconds: intermediateWalkDuration2}) + duration({minutes: transferRiderTransitDuration2}) THEN duration('PT0S')
                        ELSE duration.between(departureLeg3, adjustedArrivalLeg2 + duration({seconds: intermediateWalkDuration2}) + duration({minutes: transferRiderTransitDuration2}))
          END AS departureDelayLeg3,
          originRiderTransitTime

        WITH
          targetTripLeg1,
          targetTripLeg2,
          targetTripLeg3,
          targetRouteLeg1,
          targetRouteLeg2,
          targetRouteLeg3,
          targetPatternLeg1,
          targetPatternLeg2,
          targetPatternLeg3,
          departureLeg1,
          departureLeg2,
          departureLeg3,
          startRankLeg1,
          endRankLeg1,
          startRankLeg2,
          endRankLeg2,
          startRankLeg3,
          tripDateLeg1,
          tripDateLeg2,
          tripDateLeg3,
          arrivalLeg1,
          arrivalLeg2,
          transferStop1,
          transferStop2,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          tripEndNode,
          arrivalLeg3,
          endRankLeg3,
          destinationWalkDuration,
          destinationWalkDistance,
          originDestinationPairSelected,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          departureDelayLeg2,
          adjustedArrivalLeg2,
          departureFlexibilityLeg3,
          intermediateWalkDuration2,
          intermediateWalkDistance2,
          departureDelayLeg3,
          arrivalLeg3 + departureDelayLeg3 AS adjustedArrivalLeg3,
          leg3StartSystemNodeId,
          tripEndNode.system_node_id AS leg3EndSystemNodeId,
          originRiderTransitTime
        WHERE
          adjustedArrivalLeg3 > departureLeg3 AND
          leg3StartSystemNodeId <> leg3EndSystemNodeId

        WITH
          targetTripLeg1,
          targetTripLeg2,
          targetTripLeg3,
          targetRouteLeg1,
          targetRouteLeg2,
          targetRouteLeg3,
          targetPatternLeg1,
          targetPatternLeg2,
          targetPatternLeg3,
          departureLeg1,
          departureLeg2,
          departureLeg3,
          startRankLeg1,
          endRankLeg1,
          startRankLeg2,
          endRankLeg2,
          startRankLeg3,
          tripDateLeg1,
          tripDateLeg2,
          tripDateLeg3,
          arrivalLeg1,
          arrivalLeg2,
          transferStop1,
          transferStop2,
          originWalkDuration,
          originWalkDistance,
          tripOriginNodeId,
          tripEndNode,
          arrivalLeg3,
          endRankLeg3,
          destinationWalkDuration,
          destinationWalkDistance,
          originDestinationPairSelected,
          departureFlexibilityLeg1,
          departureDelayLeg1,
          adjustedArrivalLeg1,
          departureFlexibilityLeg2,
          intermediateWalkDuration1,
          intermediateWalkDistance1,
          departureDelayLeg2,
          adjustedArrivalLeg2,
          departureFlexibilityLeg3,
          intermediateWalkDuration2,
          intermediateWalkDistance2,
          departureDelayLeg3,
          adjustedArrivalLeg3,
          originRiderTransitTime

        // ═══ DEDUP ═══
        ORDER BY
          targetRouteLeg1 ASC,
          departureLeg1 ASC,
          (endRankLeg1 - startRankLeg1) ASC,
          targetRouteLeg2 ASC,
          departureLeg2 ASC,
          (endRankLeg2 - startRankLeg2) ASC,
          targetRouteLeg3 ASC,
          departureLeg3 ASC,
          (endRankLeg3 - startRankLeg3) ASC,
          (duration.between(departureLeg1, adjustedArrivalLeg3).seconds +
            originWalkDuration + destinationWalkDuration) ASC
        WITH
          targetRouteLeg1,
          departureLeg1,
          targetRouteLeg2,
          targetRouteLeg3,
          head(collect(targetTripLeg1)) AS targetTripLeg1,
          head(collect(targetTripLeg2)) AS targetTripLeg2,
          head(collect(targetTripLeg3)) AS targetTripLeg3,
          head(collect(targetPatternLeg1)) AS targetPatternLeg1,
          head(collect(targetPatternLeg2)) AS targetPatternLeg2,
          head(collect(targetPatternLeg3)) AS targetPatternLeg3,
          head(collect(departureLeg2)) AS departureLeg2,
          head(collect(departureLeg3)) AS departureLeg3,
          head(collect(startRankLeg1)) AS startRankLeg1,
          head(collect(endRankLeg1)) AS endRankLeg1,
          head(collect(startRankLeg2)) AS startRankLeg2,
          head(collect(endRankLeg2)) AS endRankLeg2,
          head(collect(startRankLeg3)) AS startRankLeg3,
          head(collect(endRankLeg3)) AS endRankLeg3,
          head(collect(tripDateLeg1)) AS tripDateLeg1,
          head(collect(tripDateLeg2)) AS tripDateLeg2,
          head(collect(tripDateLeg3)) AS tripDateLeg3,
          head(collect(arrivalLeg1)) AS arrivalLeg1,
          head(collect(arrivalLeg2)) AS arrivalLeg2,
          head(collect(arrivalLeg3)) AS arrivalLeg3,
          head(collect(adjustedArrivalLeg1)) AS adjustedArrivalLeg1,
          head(collect(adjustedArrivalLeg2)) AS adjustedArrivalLeg2,
          head(collect(adjustedArrivalLeg3)) AS adjustedArrivalLeg3,
          head(collect(originWalkDuration)) AS originWalkDuration,
          head(collect(originWalkDistance)) AS originWalkDistance,
          head(collect(destinationWalkDuration)) AS destinationWalkDuration,
          head(collect(destinationWalkDistance)) AS destinationWalkDistance,
          head(collect(tripOriginNodeId)) AS tripOriginNodeId,
          head(collect(tripEndNode)) AS tripEndNode,
          head(collect(transferStop1)) AS transferStop1,
          head(collect(transferStop2)) AS transferStop2,
          head(collect(intermediateWalkDuration1)) AS intermediateWalkDuration1,
          head(collect(intermediateWalkDistance1)) AS intermediateWalkDistance1,
          head(collect(intermediateWalkDuration2)) AS intermediateWalkDuration2,
          head(collect(intermediateWalkDistance2)) AS intermediateWalkDistance2,
          head(collect(originDestinationPairSelected)) AS originDestinationPairSelected,
          head(collect(departureFlexibilityLeg1)) AS departureFlexibilityLeg1,
          head(collect(departureDelayLeg1)) AS departureDelayLeg1,
          head(collect(departureFlexibilityLeg2)) AS departureFlexibilityLeg2,
          head(collect(departureDelayLeg2)) AS departureDelayLeg2,
          head(collect(departureFlexibilityLeg3)) AS departureFlexibilityLeg3,
          head(collect(departureDelayLeg3)) AS departureDelayLeg3,
          head(collect(originRiderTransitTime)) AS originRiderTransitTime,
          head(collect(coalesce(tripEndNode.rider_transit_time, 0))) AS destinationRiderTransitTime

        RETURN
          [targetTripLeg1, targetTripLeg2, targetTripLeg3] AS tripIDs,
          [targetPatternLeg1, targetPatternLeg2, targetPatternLeg3] AS patternIDs,
          [targetRouteLeg1, targetRouteLeg2, targetRouteLeg3] AS routeIDs,
          [transferStop1, transferStop2] AS transferStops,
                    [
                        round(intermediateWalkDuration1 / 60.0 * 100) / 100,
                        round(intermediateWalkDuration2 / 60.0 * 100) / 100
                    ] AS transferWalkDurations,
          [
            round(intermediateWalkDistance1 * 100) / 100,
            round(intermediateWalkDistance2 * 100) / 100
          ] AS transferWalkDistances,
          [
            toString(departureLeg1),
            toString(arrivalLeg1),
            toString(departureLeg2),
            toString(arrivalLeg2),
            toString(departureLeg3),
            toString(arrivalLeg3)
          ] AS originalDepartureArrivalDateTimes,
          [
            toString(departureLeg1 + departureDelayLeg1),
            toString(adjustedArrivalLeg1),
            toString(departureLeg2 + departureDelayLeg2),
            toString(adjustedArrivalLeg2),
            toString(departureLeg3 + departureDelayLeg3),
            toString(adjustedArrivalLeg3)
          ] AS adjustedDepartureArrivalDateTimes,
          [departureDelayLeg1, departureDelayLeg2, departureDelayLeg3] AS addedDelay,
          [
            startRankLeg1, endRankLeg1,
            startRankLeg2, endRankLeg2,
            startRankLeg3, endRankLeg3
          ] AS stopRanks,
          "Tertiary" AS tripClassification,
          [
            0,
            round(duration.between(adjustedArrivalLeg1, departureLeg2 + departureDelayLeg2).seconds / 60.0 * 100) / 100,
            round(duration.between(adjustedArrivalLeg2, departureLeg3 + departureDelayLeg3).seconds / 60.0 * 100) / 100
          ] AS transferTime,
          [
            round(duration.between(departureLeg1 + departureDelayLeg1, adjustedArrivalLeg1).seconds / 60.0 * 100) / 100,
            round(duration.between(departureLeg2 + departureDelayLeg2, adjustedArrivalLeg2).seconds / 60.0 * 100) / 100,
            round(duration.between(departureLeg3 + departureDelayLeg3, adjustedArrivalLeg3).seconds / 60.0 * 100) / 100
          ] AS legTime,
          $searchDepth AS combination,
          [
            round(originWalkDuration / 60.0 * 100) / 100,
            round(destinationWalkDuration / 60.0 * 100) / 100
          ] AS walkDurations,
          [
            round(originWalkDistance * 100) / 100,
            round(destinationWalkDistance * 100) / 100
          ] AS walkDistances,
          originDestinationPairSelected,
          [toInteger($originNodeId), toInteger($destinationNodeId)] AS riderSelectedAgencyNodes,
          toString(departureLeg1 - duration({minutes: originRiderTransitTime})  -duration({seconds :coalesce(originWalkDuration) }) ) AS originalDepartureTime,
          toString(adjustedArrivalLeg3 + duration({minutes: destinationRiderTransitTime}) + duration({seconds: coalesce(destinationWalkDuration, 0)})) AS originalArrivalTime
        `;

        const params = {
            departureTime,
            flexibility,
            originSystemNode,
            destinationSystemNode,
            originNodeId,
            destinationNodeId,
            maxTransferWaitTime,
            searchDepth,
            anchorOriginToDepthOriginNodeDuration,
            depthDestinationNodeToAnchorDestinationDuration,
            anchorOriginToDepthOriginNodeDistance,
            depthDestinationNodeToAnchorDestinationDistance
        };

        // console.log('searchTwoTransferTrip params:', params);

        const result = await session.run(query, params);
        return result.records.map(record => record.toObject());
    } catch (err: any) {
        console.log("searchTwoTransferTrip error:", err);
        return [];
    } finally {
        await session.close();
    }
}

export function cleanDuplicateCoordinates(coordinates: Array<[number, number]>): Array<[number, number]> {
    if (coordinates.length < 2) {
        return coordinates;
    }
    const filteredCoordinates: Array<[number, number]> = [coordinates[0]];
    let lastCoordinate = coordinates[0];

    for (let i = 1; i < coordinates.length; i++) {
        const current = coordinates[i];
        if (current[0] !== lastCoordinate[0] || current[1] !== lastCoordinate[1]) {
            filteredCoordinates.push(current);
            lastCoordinate = current;
        }
    }
    return filteredCoordinates;
}

export async function getAgencyNames(gtfsOnly: boolean = false): Promise<any> {

    // let gtfsAgencyConfig: Record<string, any> = JSON.parse(
    //     await fs.readFile(path.resolve(__dirname, "..", "util", "globalConfig.json"), 'utf8')
    // );
    //
    // // Ensure the key exists and is an array
    // if (!("agencyList" in gtfsAgencyConfig)
    //     // || !Object.keys(gtfsAgencyConfig["agencyList"]).length
    // ) {
    //     throw new CustomError("List not found or invalid", 500);
    // }

    let agencyMeta = await getAgencyMeta(false, true, false, false, true);
    if (gtfsOnly) {
        return Object.entries(agencyMeta)
            .filter(([_, meta]: [string, any]) => meta.isGtfs)
            .map(([key]) => key);
    }
    return Object.entries(agencyMeta).map(([key]) => key);
}

export async function findSmsCapableUsNumberTwilio(): Promise<string | null> {
    try {
        // Initialize Twilio client
        const client = new Twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);

        // List all incoming phone numbers without the phoneNumber filter
        const numbers = await client.incomingPhoneNumbers.list({limit: 20});

        // Filter for US numbers (starting with +1) and SMS capability
        for (const number of numbers) {
            if (number.phoneNumber.startsWith('+1') && number.capabilities.sms) {
                return number.phoneNumber;
            }
        }
        return null;
    } catch (error) {
        return null;
    }
}

export async function sendSmsTwilio(toNumber: string, fromNumber: string, message: string): Promise<string | null> {
    try {
        const client: Twilio = new Twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);

        const result: MessageInstance = await client.messages.create({
            body: message,
            to: toNumber,
            from: fromNumber,
            statusCallback: "https://admin.az3tech.com/sms-status-callback"
        });
        if (result.sid) {
            return result.sid
        }
        return null;
    } catch (error) {
        return null
    }
}

function getTwilioVerifyClient(): Twilio {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!accountSid || !authToken) {
        throw new Error("Twilio credentials are not configured");
    }
    return new Twilio(accountSid, authToken);
}

function getTwilioVerifyServiceSid(): string {
    const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;
    if (!serviceSid) {
        throw new Error("Twilio Verify service SID is not configured");
    }
    return serviceSid;
}

// function logTwilioVerifyError(action: "send" | "check", request: Record<string, unknown>, error: any): void {
//     console.error(`[Twilio Verify] ${action} error`, {
//         request,
//         response: {
//             message: error?.message,
//             code: error?.code,
//             status: error?.status,
//             moreInfo: error?.moreInfo,
//             details: error?.details,
//         },
//     });
// }

export async function sendTwilioVerifyOtp(toNumber: string): Promise<void> {
    const serviceSid = getTwilioVerifyServiceSid();
    const request = {serviceSid, to: toNumber, channel: "sms"};
    console.log("[Twilio Verify] send request", request);

    try {
        const client = getTwilioVerifyClient();
        const verification = await client.verify.v2
            .services(serviceSid)
            .verifications
            .create({to: toNumber, channel: "sms"});

        // console.log("[Twilio Verify] send response", {
        //     sid: verification.sid,
        //     serviceSid: verification.serviceSid,
        //     accountSid: verification.accountSid,
        //     to: verification.to,
        //     channel: verification.channel,
        //     status: verification.status,
        //     valid: verification.valid,
        //     dateCreated: verification.dateCreated,
        //     dateUpdated: verification.dateUpdated,
        // });

        if (verification.status !== "pending") {
            throw new Error("Failed to send verification code");
        }
    } catch (error: any) {
        // logTwilioVerifyError("send", request, error);
        throw error;
    }
}

export async function checkTwilioVerifyOtp(toNumber: string, code: string): Promise<boolean> {
    const serviceSid = getTwilioVerifyServiceSid();
    const request = {serviceSid, to: toNumber, code};
    console.log("[Twilio Verify] check request", request);

    try {
        const client = getTwilioVerifyClient();
        const check = await client.verify.v2
            .services(serviceSid)
            .verificationChecks
            .create({to: toNumber, code});

        // console.log("[Twilio Verify] check response", {
        //     sid: check.sid,
        //     serviceSid: check.serviceSid,
        //     accountSid: check.accountSid,
        //     to: check.to,
        //     channel: check.channel,
        //     status: check.status,
        //     valid: check.valid,
        //     dateCreated: check.dateCreated,
        //     dateUpdated: check.dateUpdated,
        // });

        return check.status === "approved";
    } catch (error: any) {
        // logTwilioVerifyError("check", request, error);
        throw error;
    }
}

export async function getSmsMessage(): Promise<string> {
    const filePath: string = path.resolve(__dirname, "globalConfig.json");
    let globalConfig: Record<string, any> = JSON.parse(await fs.readFile(filePath, "utf8"));
    if (!("invitationMessage" in globalConfig)) {
        globalConfig.invitationMessage = "";
        await fs.writeFile(filePath, JSON.stringify(globalConfig, null, 2), "utf8");
        return "";
    }
    return globalConfig.invitationMessage
}

const GLOBAL_CONFIG_PATH: string = path.resolve(__dirname, "globalConfig.json");

function readGlobalConfigFile(): Record<string, any> {
    return JSON.parse(fsSync.readFileSync(GLOBAL_CONFIG_PATH, "utf8"));
}

function writeGlobalConfigFile(config: Record<string, any>): void {
    fsSync.writeFileSync(GLOBAL_CONFIG_PATH, JSON.stringify(config, null, 2), "utf8");
}

export function getGlobalConfigValueSync<T>(key: string, defaultValue: T): T {
    const config = readGlobalConfigFile();

    if (!(key in config) || config[key] === undefined || config[key] === null || config[key] === "") {
        return defaultValue;
    }

    return config[key] as T;
}

export function setGlobalConfigValueSync<T>(key: string, value: T): void {
    const config = readGlobalConfigFile();
    config[key] = value;
    writeGlobalConfigFile(config);
}

export async function getGlobalConfigValue<T>(key: string, defaultValue: T): Promise<T> {
    const config: Record<string, any> = JSON.parse(await fs.readFile(GLOBAL_CONFIG_PATH, "utf8"));

    if (!(key in config) || config[key] === undefined || config[key] === null || config[key] === "") {
        await setGlobalConfigValue(key, defaultValue);
        return defaultValue;
    }

    return config[key] as T;
}

export async function setGlobalConfigValue<T>(key: string, value: T): Promise<void> {
    const config: Record<string, any> = JSON.parse(await fs.readFile(GLOBAL_CONFIG_PATH, "utf8"));
    config[key] = value;
    await fs.writeFile(GLOBAL_CONFIG_PATH, JSON.stringify(config, null, 2), "utf8");
}

export function cleanAndValidateUSMobileNumber(input: string): string | null {
    const trimmed = input.trim();
    if (!trimmed.startsWith('+1') && !trimmed.startsWith('+92')) {
        return null;
    }

    const cleaned = trimmed.replace(/[^+0-9]/g, '');

    if (cleaned.startsWith('+92')) {
        let nationalNumber = cleaned.slice(3);
        if (nationalNumber.startsWith('0')) {
            nationalNumber = nationalNumber.slice(1);
        }

        const pkRegex = /^3[0-9]{9}$/;
        if (!pkRegex.test(nationalNumber)) {
            return null;
        }

        return `+92${nationalNumber}`;
    }

    const validateRegex = /^\+1([2-9][0-9]{2})([2-9][0-9]{2})([0-9]{4})$/;
    const match = cleaned.match(validateRegex);

    if (!match) {
        return null;
    }

    const areaCode = match[1];
    const prefix = match[2];
    const subscriber = match[3];

    const reservedN11 = ['211', '311', '411', '511', '611', '711', '811', '911'];
    if (reservedN11.includes(areaCode)) {
        return null;
    }

    if (prefix === '555' && subscriber.startsWith('01')) {
        return null;
    }

    return cleaned;
}

export async function dbSyncAfterUnfreeze() {
    const dBSync = getGlobalConfigValueSync<boolean>("dBSync", false);

    // Check if dBSync is already true (sync already done today)
    if (dBSync) {
        //console.log("[dbSyncAfterUnfreeze] ⏭️  dBSync is true, sync already completed today. Skipping unfreeze sync.");
        return;
    }

    // Check if another sync process is already running
    if (await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) {
        //console.log("[dbSyncAfterUnfreeze] ⏭️  511Process already running, skipping.");
        return;
    }

    if (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")) {
        // console.log("[dbSyncAfterUnfreeze] ⏭️  graphSyncProcess already running, skipping.");
        return;
    }

    // console.log("[dbSyncAfterUnfreeze] ✅ Starting sync for GTFS agencies only (dBSync = false)");
    let utilProcessFile = process.env.IS_PROD === 'true' ? "dbGtfsSync.process.js" : "dbGtfsSync.process.ts";

    //console.log(`[dbSyncAfterUnfreeze] 📊 Syncing ${gtfsAgencies.length} GTFS agencies:`, gtfsAgencies);

    ProcessSocket.getInstance().forkProcess(10,
        path.join(__dirname, "process", utilProcessFile),
        "511Process", "",
        JSON.stringify(
            {
                agenciesList: await getAgencyNames(true),
                isGTFS: true
            }
        )
    );

    // Wait for GTFS sync to complete
    do {
        await new Promise(resolve => setTimeout(resolve, 5000));
    } while ((await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) || (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")))

    //console.log("[dbSyncAfterUnfreeze] ✅ GTFS sync completed successfully");

    // Now sync to graph database
    // console.log("[dbSyncAfterUnfreeze] 🔄 Starting graph database sync...");
    const graphUtilProcessFile = process.env.IS_PROD === 'true' ? "graphSync.process.js" : "graphSync.process.ts";
    ProcessSocket.getInstance().forkProcess(4,
        path.join(__dirname, "process", graphUtilProcessFile),
        "graphSyncProcess", "", '{"tripId": null}'
    );

    // Wait for graph sync to complete
    do {
        await new Promise(resolve => setTimeout(resolve, 5000));
    } while ((await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")))

    //  console.log("[dbSyncAfterUnfreeze] ✅ Graph database sync completed successfully");
    // console.log("[dbSyncAfterUnfreeze] ✅ Unfreeze sync operations completed - dBSync flag set to true");
}

export async function getAgencyLogos(): Promise<Record<string, string | null>> {
    return (
        await new AccountRepository().findAccounts({
            attributes: ["accountId"],
            include: [{association: "agencyAccount", attributes: ["agencyLogo"]}],
        })
    ).reduce((acc, account) => {
        acc[account.accountId] = account.agencyAccount?.agencyLogo ?? null;
        return acc;
    }, {} as Record<string, string | null>);
}

export async function fetchAgencyNodeWithSystemParent(agencyNodeId: number): Promise<AgencyNodeDto | null> {
    const agencyNodeRepository = new AgencyNodeRepository();
    return await agencyNodeRepository.findAgencyNodeByPK(
        agencyNodeId,
        ["id", "agencyNodeId", "latitude", "longitude", "systemParentNodeId", "agencyNodeType"]
    );
}

export async function fetchSiblingAgencyNodes(systemNodeId: string, excludeNodeId: number): Promise<AgencyNodeDto[]> {
    const agencyNodeRepository = new AgencyNodeRepository();
    return await agencyNodeRepository.findAgencyNodes({
        where: {
            systemParentNodeId: systemNodeId,
            id: {
                [Op.ne]: excludeNodeId
            },
            // Match merge behavior: walk edges should be created to all other agency nodes
            // under the same system. Neo4j MATCH will naturally skip nodes that were never
            // inserted into `:agency_nodes` by the graph sync.
        },
        attributes: ["id", "agencyNodeId", "latitude", "longitude"]
    });
}

export async function createWalkEdgesForNewNode(
    session: Session,
    newNode: AgencyNodeDto,
    siblingNodes: AgencyNodeDto[]
): Promise<void> {
    if (siblingNodes.length === 0) return;

    const walks: Array<{ source_agency_node_id: number; dest_agency_node_id: number; walk_duration: number }> = [];
    for (const sibling of siblingNodes) {
        const metric = await getTravelMetric({
            origin: {latitude: newNode.latitude!, longitude: newNode.longitude!},
            destination: {latitude: sibling.latitude!, longitude: sibling.longitude!},
            mode: "foot",
            provider: "osrm",
            snap: true,
            fallbackPolicy: "crow",
        });
        const walk_duration = metric.durationSeconds ?? 0;
        walks.push({
            source_agency_node_id: newNode.id,
            dest_agency_node_id: sibling.id,
            walk_duration,
        });
    }

    await session.run(
        `UNWIND $walks AS walk
         MATCH (a1:agency_nodes {agency_node_id: toInteger(walk.source_agency_node_id)})
         MATCH (a2:agency_nodes {agency_node_id: toInteger(walk.dest_agency_node_id)})
         MERGE (a1)-[r:WALK]-(a2)
         SET r.walk_duration = walk.walk_duration`,
        {walks}
    );
}

/**
 * Recomputes system node lat/lon in PostgresSQL from the geographic centroid of its agency children.
 * createSystemNodes() sets an initial centroid when a cluster is formed; this runs after adds/removes
 * so the parent row stays aligned with all current children. Neo4j has no system_nodes — graph uses
 * agency_nodes.system_node_id only.
 *
 * @param systemNodeId
 * @param _session Optional Neo4j session kept for call-site compatibility; unused.
 */
export async function relocateSystemNodeCentroid(systemNodeId: string, _session?: Session): Promise<void> {
    const agencyNodes = await new AgencyNodeRepository().findAgencyNodes({
        where: {systemParentNodeId: systemNodeId},
    });

    if (agencyNodes.length === 0) {
        console.warn(`[RELOCATE_SYSTEM_NODE] No agency nodes for ${systemNodeId}; skip centroid update`);
        return;
    }

    const centroid = getCenter(
        agencyNodes.map(node => ({latitude: node.latitude!, longitude: node.longitude!}))
    );
    if (!centroid) {
        console.error(`[RELOCATE_SYSTEM_NODE] Centroid failed for ${systemNodeId}`);
        return;
    }

    await new SystemNodeRepository().updateSystemNode(
        {latitude: centroid.latitude, longitude: centroid.longitude},
        {systemNodeId}
    );
}

export async function syncAgencyNodeToGraph(agencyNodeId: number): Promise<void> {
    const session = neo4jDriver.session({database: "neo4j"});
    try {
        const agencyNode = await fetchAgencyNodeWithSystemParent(agencyNodeId);
        if (!agencyNode?.systemParentNodeId) {
            console.warn(`[GRAPH_SYNC] Agency node ${agencyNodeId} missing or has no system parent — skip`);
            return;
        }

        await session.run(
            `MERGE (a:agency_nodes {agency_node_id: toInteger($id)})
             SET a.system_node_id = $systemNodeId`,
            {id: agencyNode.id, systemNodeId: agencyNode.systemParentNodeId}
        );

        const siblings = await fetchSiblingAgencyNodes(agencyNode.systemParentNodeId, agencyNode.id);
        await createWalkEdgesForNewNode(session, agencyNode, siblings);
    } catch (error: any) {
        console.error(`[GRAPH_SYNC] syncAgencyNodeToGraph(${agencyNodeId}):`, error);
        throw error;
    } finally {
        await session.close();
    }
}