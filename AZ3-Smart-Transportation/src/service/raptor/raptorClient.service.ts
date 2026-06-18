import axios from "axios";

export interface RaptorNearestStop {
    stop_id: string;
    name: string;
    agency_id: string;
    lat: number;
    lon: number;
    distance_m: number;
    walk_seconds: number;
}

export interface RaptorLeg {
    type: "transit" | "walk";
    mode?: string;
    trip_id?: string;
    gtfs_trip_id?: string;
    operator?: string;
    route_id?: string;
    route_name?: string;
    agency_id?: string;
    from_stop_id: string;
    to_stop_id: string;
    departure_time: number;
    arrival_time: number;
    departure_time_hms: string;
    arrival_time_hms: string;
    delay_seconds?: number;
    shape_id?: string;
}

export interface RaptorJourney {
    arrival_time: number;
    arrival_time_hms: string;
    num_transfers: number;
    source_stop_id: string;
    target_stop_id: string;
    legs: RaptorLeg[];
}

export interface Az3RaptorSearchRequest {
    source_stop_id?: string | null;
    target_stop_id?: string | null;
    source_lat?: number | null;
    source_lon?: number | null;
    target_lat?: number | null;
    target_lon?: number | null;
    departure_time: string;
    window_before_sec?: number;
    window_after_sec?: number;
    max_results?: number;
}

export interface Az3RaptorSearchResponse {
    source_stop_id: string;
    target_stop_id: string;
    departure_time: string;
    journeys: RaptorJourney[];
}

export class RaptorClientService {
    private readonly baseUrl: string;

    constructor(baseUrl?: string) {
        this.baseUrl = (baseUrl || process.env.RAPTOR_SERVICE_URL || "http://127.0.0.1:5003").replace(/\/$/, "");
    }

    async healthCheck(): Promise<{ data_loaded: boolean; stops: number }> {
        const {data} = await axios.get(`${this.baseUrl}/api/az3/health`, {timeout: 5000});
        return data;
    }

    async findNearestStops(
        lat: number,
        lon: number,
        limit = 5,
        maxWalkM?: number
    ): Promise<RaptorNearestStop[]> {
        const params: Record<string, number> = {lat, lon, limit};
        if (maxWalkM != null && Number.isFinite(maxWalkM)) {
            params.max_walk_m = maxWalkM;
        }
        const {data} = await axios.get(`${this.baseUrl}/api/az3/nearest-stops`, {
            params,
            timeout: 15000,
        });
        return data.stops ?? [];
    }

    async getStop(stopId: string): Promise<{stop_id: string; lat: number; lon: number; name: string} | null> {
        try {
            const {data} = await axios.get(`${this.baseUrl}/api/az3/stop/${encodeURIComponent(stopId)}`, {
                timeout: 10000,
            });
            if (!Number.isFinite(data?.lat) || !Number.isFinite(data?.lon)) return null;
            return {
                stop_id: data.stop_id ?? stopId,
                lat: data.lat,
                lon: data.lon,
                name: data.name ?? stopId,
            };
        } catch {
            return null;
        }
    }

    async getLegGeometry(
        fromStopId: string,
        toStopId: string,
        shapeId?: string | null
    ): Promise<Array<[number, number]>> {
        try {
            const params: Record<string, string> = {
                from_stop_id: fromStopId,
                to_stop_id: toStopId,
            };
            if (shapeId) params.shape_id = shapeId;

            const {data} = await axios.get(`${this.baseUrl}/api/az3/leg-geometry`, {
                params,
                timeout: 15000,
            });
            const coords = data?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) return [];

            return coords
                .map((c: unknown) => {
                    if (!Array.isArray(c) || c.length < 2) return null;
                    const lng = Number(c[0]);
                    const lat = Number(c[1]);
                    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
                    return [lng, lat] as [number, number];
                })
                .filter((c): c is [number, number] => c != null);
        } catch {
            return [];
        }
    }

    async searchJourneys(request: Az3RaptorSearchRequest): Promise<Az3RaptorSearchResponse> {
        const {data} = await axios.post(`${this.baseUrl}/api/az3/search`, request, {timeout: 120000});
        return data;
    }
}
