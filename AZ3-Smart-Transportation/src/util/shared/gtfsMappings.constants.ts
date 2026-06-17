export const routeTypeMapping: Record<number, string> = {
    0: "TRAM_STREETCAR_RAIL(LIGHT)",
    1: "SUBWAY_METRO",
    2: "RAIL(LONG)",
    3: "BUS(LONG)",
    4: "FERRY",
    5: "TRAM",
    6: "LIFT(AERIAL)",
    7: "FUNICULAR",
    11: "TROLLEYBUS",
    12: "MONORAIL"
}

export const paymentMethodMapping: Record<string, string> = {
    "0": "ON_BOARD",
    "1": "BEFORE_BOARD",
};

export const transferMethodMapping: Record<string, string> = {
    "0": "NO_TRANSFER",
    "1": "TRANSFER_ONCE",
    "2": "TRANSFER_TWICE",
    "": "UNLIMITED_TRANSFERS"
};

export const category: Record<number, string> = {
    1: "INTERREGIONAL OR INTERCITY",
    2: "REGIONAL",
    3: "LOCAL",
    4: "COMMUNITY",
    5: "CONNECTOR"
}

export const subCategory: Record<number, string> = {
    101: "INTERREGIONAL OR INTERCITY",
    201: "REGIONAL ALL DAY",
    202: "REGIONAL PEAK",
    203: "REGIONAL OWL",
    301: "LOCAL ALL DAY",
    302: "LOCAL PEAK",
    303: "LOCAL OWL",
    401: "COMMUNITY ALL DAY",
    402: "COMMUNITY SPECIAL",
    403: "COMMUNITY ONDEMAND",
    501: "FIRST LAST MILE CONNECTOR"
}

export const runningWay: Record<number, string> = {
    1: "FULLY/PRIMARILY DEDICATED",
    2: "LIMITED DEDICATED: HIGHWAY/HOV",
    3: "LIMITED DEDICATED: LOCAL ROADWAY",
    4: "SHARED, WITH SIGNAL PRIORITY",
    5: "SHARED, NO PRIORITY"
}
