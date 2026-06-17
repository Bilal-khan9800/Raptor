export interface Coordinate {
    latitude: number;
    longitude: number;
}

export type TravelMode = "car" | "foot";
export type TravelProvider = "osrm" | "google" | "crow";
type NonCrowTravelProvider = Exclude<TravelProvider, "crow">;

export type TravelMetricInput = {
        origin: Coordinate;
        destination: Coordinate;
        provider: "crow";
        mode?: TravelMode;
        snap?: boolean;
        fallbackPolicy?: "none" | "crow";
    }
    | {
    origin: Coordinate;
    destination: Coordinate;
    mode: TravelMode;
    provider?: NonCrowTravelProvider;
    snap?: boolean;
    fallbackPolicy?: "none" | "crow";
};

export type TravelMetricResult = {
    distanceMeters: number | null;
    durationSeconds: number | null;
    providerUsed: TravelProvider;
    fallbackUsed: boolean;
};

export type RouteLineInput = {
    origin: Coordinate;
    destination: Coordinate;
    mode: TravelMode;
    provider?: Exclude<TravelProvider, "crow">;
    snap?: boolean;
    fallbackPolicy?: "none" | "crow";
    osrm?: { steps?: boolean; annotations?: boolean };
};

export type RouteLineResult = {
    providerUsed: Exclude<TravelProvider, "crow">;
    coordinates: Array<[number, number]>;
    fallbackUsed: boolean;
};

export interface FlexRouteRequestBody {
    origin: Coordinate;
    destination: Coordinate;
    originAddress: string;
    destinationAddress: string;
    sessionToken?: string;
    startDepartureTime: string;
    endDepartureTime: string;
    tripDate: string;
    flexibility: number;
}

export type WeekdayPattern = {
    monday: boolean;
    tuesday: boolean;
    wednesday: boolean;
    thursday: boolean;
    friday: boolean;
    saturday: boolean;
    sunday: boolean;
};
