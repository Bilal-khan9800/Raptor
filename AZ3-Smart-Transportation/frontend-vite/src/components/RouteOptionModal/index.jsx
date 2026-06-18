import React, {useEffect, useRef, useState} from "react";
import {Checkbox, Modal} from "antd";
import "./styles.css";
import {toast} from "react-toastify";
import axios from "../../utils/axios";
import mapboxgl from "mapbox-gl";
import originIcon from "../../assets/icons/red-marker.png";
import destinationIcon from "../../assets/icons/green-marker.png";

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_TOKEN;

const TripOptionModal = ({
                             visible,
                             onCancel,
                             tripOption,
                             requestData,
                             showNodeSelectionMarkers = true,
                             showCompleteDriverTripsToggle = true,
                         }) => {
    const mapContainer = useRef(null);
    const [shouldRenderMap, setShouldRenderMap] = useState(false);
    const [showCompleteDriverTrips, setShowCompleteDriverTrips] = useState(false);
    const [markers, setMarkers] = useState({origin: null, destination: null});
    const [potentialMarkers, setPotentialMarkers] = useState([]);
    const [tripDetail, setTripDetail] = useState({});
    const [mapInstance, setMapInstance] = useState(null);
    const [center, setCenter] = useState([-122.11, 37.99]);
    const [zoom, setZoom] = useState(10);
    const nodeSelectionPopupRef = useRef(null);
    const nodeSelectionLayerHandlersRef = useRef({});

    // Trip colors centralized for maintainability
    const legKeyFromIndex = (index) => {
        if (index === 0) return "primary";
        if (index === 1) return "secondary";
        if (index === 2) return "tertiary";
        return `leg${index}`;
    };

    const EXTRA_LEG_COLORS = [
        "#FF8800",
        "#8800FF",
        "#00FFFF",
        "#FF00FF",
        "#888800",
        "#008888",
    ];

    const tripColors = {
        primary: "#00FF00",
        secondary: "#0000FF",
        tertiary: "#FF0000",
        secondaryToTertiaryWalk: "#000000",
        primaryToSecondaryWalk: "#000000",
        riderOriginWalk: "#000000",
        riderDestinationWalk: "#000000",
    };

    const colorForLegKey = (legKey) => {
        if (tripColors[legKey]) return tripColors[legKey];
        const match = /^leg(\d+)$/.exec(legKey);
        if (match) {
            const idx = Number(match[1]) - 3;
            return EXTRA_LEG_COLORS[idx % EXTRA_LEG_COLORS.length];
        }
        return "#000000";
    };

    const collectMapSegments = (detail) => {
        if (!detail || typeof detail !== "object") return [];

        const segments = [];
        if (Array.isArray(detail.transitLegs) && detail.transitLegs.length > 0) {
            detail.transitLegs.forEach((coords, index) => {
                segments.push({
                    id: `${legKeyFromIndex(index)}-trip`,
                    data: coords,
                    color: colorForLegKey(legKeyFromIndex(index)),
                    dashed: false,
                });
            });
        } else {
            for (let i = 0; i < 32; i++) {
                const key = legKeyFromIndex(i);
                const coords = detail[key];
                if (!coords) break;
                segments.push({
                    id: `${key}-trip`,
                    data: coords,
                    color: colorForLegKey(key),
                    dashed: false,
                });
            }
        }

        if (Array.isArray(detail.transferWalks) && detail.transferWalks.length > 0) {
            detail.transferWalks.forEach((coords, index) => {
                segments.push({
                    id: `transfer-walk-${index}-trip`,
                    data: coords,
                    color: "#000000",
                    dashed: true,
                });
            });
        } else {
            ["primaryToSecondaryWalk", "secondaryToTertiaryWalk"].forEach((key) => {
                if (detail[key]) {
                    segments.push({
                        id: `${key}-trip`,
                        data: detail[key],
                        color: "#000000",
                        dashed: true,
                    });
                }
            });
        }

        if (detail.riderOriginWalk) {
            segments.push({
                id: "riderOriginWalk-trip",
                data: detail.riderOriginWalk,
                color: "#000000",
                dashed: true,
            });
        }
        if (detail.riderDestinationWalk) {
            segments.push({
                id: "riderDestinationWalk-trip",
                data: detail.riderDestinationWalk,
                color: "#000000",
                dashed: true,
            });
        }

        return segments;
    };

    useEffect(() => {
        if (visible) {
            const timer = setTimeout(() => setShouldRenderMap(true), 200);
            return () => clearTimeout(timer);
        } else {
            setShouldRenderMap(false);
        }
    }, [visible]);

    const handleZoom = (map) => setZoom(map.getZoom());
    const handleMove = (map) => {
        const newCenter = map.getCenter();
        setCenter([newCenter.lng, newCenter.lat]);
    };

    useEffect(() => {
        if (!mapContainer.current || !shouldRenderMap) return;

        const map = new mapboxgl.Map({
            container: mapContainer.current,
            style: "mapbox://styles/mapbox/streets-v12",
            center: center,
            zoom: zoom,
        });

        map.on("load", () => {
            setMapInstance(map);
            map.on("zoomend", () => handleZoom(map));
            map.on("moveend", () => handleMove(map));
        });

        return () => map.remove();
    }, [shouldRenderMap]);

    const geocodeAddress = async (addressText) => {
        const apiKey = import.meta.env.VITE_GOOGLE_API_KEY;
        const query = String(addressText || "").trim();
        if (!apiKey || !query) return null;

        try {
            const queryString = new URLSearchParams({
                address: query,
                key: apiKey,
            }).toString();

            const response = await fetch(
                `https://maps.googleapis.com/maps/api/geocode/json?${queryString}`,
            );
            const payload = await response.json();
            const firstResult = payload?.results?.[0];
            const location = firstResult?.geometry?.location;

            const longitude = Number(location?.lng);
            const latitude = Number(location?.lat);
            if (!Number.isFinite(longitude) || !Number.isFinite(latitude))
                return null;

            return {latitude, longitude};
        } catch (_error) {
            return null;
        }
    };

    const fetchTripDetails = async () => {
        if (!tripOption) return;

        const originLatitude = Number(requestData?.queryParams?.originLatitude);
        const originLongitude = Number(requestData?.queryParams?.originLongitude);
        const destinationLatitude = Number(
            requestData?.queryParams?.destinationLatitude,
        );
        const destinationLongitude = Number(
            requestData?.queryParams?.destinationLongitude,
        );

        let riderOriginCoordinates =
            Number.isFinite(originLatitude) && Number.isFinite(originLongitude)
                ? {latitude: originLatitude, longitude: originLongitude}
                : null;

        let riderDestinationCoordinates =
            Number.isFinite(destinationLatitude) &&
            Number.isFinite(destinationLongitude)
                ? {latitude: destinationLatitude, longitude: destinationLongitude}
                : null;

        const rawSearchBasis = requestData?.queryParams?.searchBasis;
        const numericSearchBasis = Number(rawSearchBasis);
        const isAddressSearch =
            rawSearchBasis === "Address" ||
            rawSearchBasis === 0 ||
            (!Number.isNaN(numericSearchBasis) && numericSearchBasis === 0);

        if (isAddressSearch) {
            if (!riderOriginCoordinates && requestData?.riderOriginAddress) {
                riderOriginCoordinates = await geocodeAddress(
                    requestData.riderOriginAddress,
                );
            }
            if (
                !riderDestinationCoordinates &&
                requestData?.riderDestinationAddress
            ) {
                riderDestinationCoordinates = await geocodeAddress(
                    requestData.riderDestinationAddress,
                );
            }
        }

        const payload = {
            ...tripOption,
            renderDriverTrip: showCompleteDriverTrips,
            searchBasis: requestData?.queryParams?.searchBasis,
            riderOriginNode:
                tripOption?.riderOriginNode ?? requestData?.riderOriginNode ?? null,
            riderDestinationNode:
                tripOption?.riderDestinationNode ??
                requestData?.riderDestinationNode ??
                null,
            riderOriginCoordinates,
            riderDestinationCoordinates,
        };
        try {
            const response = await axios.post(
                `/api/map/trip/display/section`,
                payload,
            );
            if (response.status === 200) {
                setTripDetail(response?.data?.tripOptionOsrmDetails || {});
            }
        } catch (error) {
            toast.error(
                error.response?.data?.message || "Failed to fetch trip details",
            );
        }
    };

    useEffect(() => {
        if (visible) fetchTripDetails();
    }, [tripOption, showCompleteDriverTrips, visible]);

    const handleShowCompleteDriverTripsChange = (e) => {
        setShowCompleteDriverTrips(e.target.checked);
    };

    const drawTrips = () => {
        if (!mapInstance || !tripDetail) return;

        const normalizeCoordinates = (coordinates) => {
            if (!Array.isArray(coordinates)) return [];
            return coordinates
                .map((coordinate) => {
                    if (!Array.isArray(coordinate) || coordinate.length < 2) return null;
                    const lng = Number(coordinate[0]);
                    const lat = Number(coordinate[1]);
                    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
                    return [lng, lat];
                })
                .filter(Boolean);
        };

        const segments = collectMapSegments(tripDetail);
        const bounds = new mapboxgl.LngLatBounds();
        let hasTrips = false;

        segments.forEach(({id: tripId, data, color, dashed}) => {
            const tripData = normalizeCoordinates(data);

            if (mapInstance.getLayer(tripId)) {
                mapInstance.removeLayer(tripId);
            }
            if (mapInstance.getSource(tripId)) {
                mapInstance.removeSource(tripId);
            }

            if (tripData.length >= 2) {
                hasTrips = true;

                const lineStringData = {
                    type: "Feature",
                    properties: {},
                    geometry: {type: "LineString", coordinates: tripData},
                };

                mapInstance.addSource(tripId, {
                    type: "geojson",
                    data: lineStringData,
                });
                mapInstance.addLayer({
                    id: tripId,
                    type: "line",
                    source: tripId,
                    layout: {"line-join": "round", "line-cap": "round"},
                    paint: {
                        "line-color": color,
                        "line-width": 4,
                        ...(dashed && {"line-dasharray": [1, 1]}),
                    },
                });

                tripData.forEach((coordinate) => bounds.extend(coordinate));
            }
        });

        if (hasTrips && !bounds.isEmpty()) {
            mapInstance.fitBounds(bounds, {padding: 50});
        }
    };

    const createMarkerElement = (iconUrl) => {
        const el = document.createElement("div");
        el.style.backgroundImage = `url(${iconUrl})`;
        el.style.width = "25px";
        el.style.height = "25px";
        el.style.backgroundSize = "100%";
        return el;
    };

    const createNodeMarkerElement = (color, badge) => {
        // Keep one fixed-size marker box so all badges share identical map anchoring.
        // Circle size changes inside that box: Hub > Station > Primary.
        const sizeByBadge = {H: 32, S: 26, P: 22};
        const fontSizeByBadge = {H: 13, S: 12, P: 11};
        const zIndexByBadge = {H: 1, S: 2, P: 3};
        const circleSize = sizeByBadge[badge] ?? 22;
        const fontSize = fontSizeByBadge[badge] ?? 11;

        const wrapper = document.createElement("div");
        wrapper.style.width = "36px";
        wrapper.style.height = "36px";
        wrapper.style.position = "relative";
        wrapper.style.zIndex = String(zIndexByBadge[badge] ?? 0);
        wrapper.style.display = "flex";
        wrapper.style.alignItems = "center";
        wrapper.style.justifyContent = "center";
        wrapper.style.pointerEvents = "auto";

        const circle = document.createElement("div");
        circle.textContent = badge;
        circle.style.backgroundColor = color;
        circle.style.width = `${circleSize}px`;
        circle.style.height = `${circleSize}px`;
        circle.style.borderRadius = "50%";
        circle.style.border = "2px solid #ffffff";
        circle.style.boxShadow = "0 0 4px rgba(0,0,0,0.35)";
        circle.style.display = "flex";
        circle.style.alignItems = "center";
        circle.style.justifyContent = "center";
        circle.style.fontSize = `${fontSize}px`;
        circle.style.fontWeight = "700";
        circle.style.color = badge === "H" ? "#111111" : "#ffffff";
        circle.style.fontFamily = "sans-serif";
        circle.style.lineHeight = `${circleSize}px`;
        circle.style.paddingTop = "5px";

        wrapper.appendChild(circle);
        return wrapper;
    };

    const readCoordinate = (node) => {
        const latitude = Number(node?.latitude);
        const longitude = Number(node?.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
        return [longitude, latitude];
    };

    const addOriginAndDestinationMarkers = () => {
        if (!mapInstance || !tripDetail) return;

        const orderedSegments = collectMapSegments(tripDetail).map((segment) => segment.data);

        // Find the first coordinate of the entire trip (origin)
        let originCoord = null;
        for (const segData of orderedSegments) {
            if (segData && segData.length > 0) {
                originCoord = segData[0];
                break;
            }
        }

        // Find the last coordinate of the entire trip (destination)
        let destinationCoord = null;
        for (const segData of [...orderedSegments].reverse()) {
            if (segData && segData.length > 0) {
                destinationCoord = segData[segData.length - 1];
                break;
            }
        }

        if (markers.origin) markers.origin.remove();
        if (markers.destination) markers.destination.remove();

        const newMarkers = {origin: null, destination: null};

        if (originCoord) {
            newMarkers.origin = new mapboxgl.Marker({
                element: createMarkerElement(originIcon),
            })
                .setLngLat(originCoord)
                .addTo(mapInstance);
        }

        if (destinationCoord) {
            newMarkers.destination = new mapboxgl.Marker({
                element: createMarkerElement(destinationIcon),
            })
                .setLngLat(destinationCoord)
                .addTo(mapInstance);
        }

        setMarkers(newMarkers);
    };

    const addPotentialNodeMarkers = () => {
        // Remove existing potential markers
        potentialMarkers.forEach((marker) => marker.remove());
        setPotentialMarkers([]);

        if (!tripOption) return;

        const newPotentialMarkers = [];

        const legs = [];
        if (Array.isArray(tripOption.transitLegs) && tripOption.transitLegs.length > 0) {
            tripOption.transitLegs.forEach((leg) => legs.push(leg));
        } else {
            for (let i = 0; i < 32; i++) {
                const key = legKeyFromIndex(i);
                const leg = tripOption[key];
                if (!leg) break;
                legs.push(leg);
            }
        }

        legs.forEach((leg) => {
            if (leg && leg.tripNodes) {
                // Add markers for POTENTIAL nodes only
                leg.tripNodes.forEach((node) => {
                    if (node.status === "POTENTIAL" && node.latitude && node.longitude) {
                        // Create a blue marker for potential nodes
                        const el = document.createElement("div");
                        el.style.backgroundColor = "#1890ff";
                        el.style.width = "12px";
                        el.style.height = "12px";
                        el.style.borderRadius = "50%";
                        el.style.border = "2px solid white";
                        el.style.boxShadow = "0 0 4px rgba(0,0,0,0.3)";

                        const marker = new mapboxgl.Marker({element: el})
                            .setLngLat([node.longitude, node.latitude])
                            .setPopup(
                                new mapboxgl.Popup({offset: 15}).setHTML(`
                    <div style="padding: 5px;">
                      <strong>Potential Node</strong><br/>
                      <small>Rank: ${node.rank}</small><br/>
                      <small>${node.agencyNode?.agencyNodeName || "Node " + node.agencyNodeId}</small>
                    </div>
                  `),
                            )
                            .addTo(mapInstance);

                        newPotentialMarkers.push(marker);
                    }
                });
            }
        });

        setPotentialMarkers(newPotentialMarkers);
    };

    const addNodeSelectionMarkers = () => {
        const sourceId = "node-selection-source";
        const layerId = "node-selection-layer";

        if (!mapInstance) return;

        if (nodeSelectionLayerHandlersRef.current[layerId]) {
            const handlers = nodeSelectionLayerHandlersRef.current[layerId];
            mapInstance.off("click", layerId, handlers.onClick);
            mapInstance.off("mouseenter", layerId, handlers.onEnter);
            mapInstance.off("mouseleave", layerId, handlers.onLeave);
            delete nodeSelectionLayerHandlersRef.current[layerId];
        }

        if (mapInstance.getLayer(layerId)) {
            mapInstance.removeLayer(layerId);
        }
        if (mapInstance.getSource(sourceId)) {
            mapInstance.removeSource(sourceId);
        }

        if (nodeSelectionPopupRef.current) {
            nodeSelectionPopupRef.current.remove();
            nodeSelectionPopupRef.current = null;
        }

        if (!requestData || !showNodeSelectionMarkers) return;

        const originPinColor = "#dc2626";
        const destinationPinColor = "#16a34a";
        const icons = [
            {id: "ns-pin-origin-stop", color: originPinColor, badge: "O"},
            {id: "ns-pin-dest-stop", color: destinationPinColor, badge: "D"},
        ];

        // Slightly larger than origin PNG markers; badge text sized for legibility
        const pinImgW = 32;
        const pinImgH = 33;

        icons.forEach(({id, color, badge}) => {
            if (mapInstance.hasImage(id)) return;
            const svg = `<svg width="${pinImgW}" height="${pinImgH}" viewBox="0 0 48 50" fill="none" xmlns="http://www.w3.org/2000/svg">
        <ellipse cx="24" cy="44" rx="16" ry="6" fill="${color}" stroke="#ffffff" stroke-width="1.5" opacity="0.75"/>
        <path d="M24 4C14.059 4 6 12.059 6 22C6 35.5 24 44 24 44C24 44 42 35.5 42 22C42 12.059 33.941 4 24 4Z" fill="${color}" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="24" cy="22" r="7.5" fill="#ffffff"/>
        <text x="24" y="26" font-family="sans-serif" font-size="13" font-weight="bold" fill="${color}" text-anchor="middle">${badge}</text>
      </svg>`;
            const img = new Image(pinImgW, pinImgH);
            img.onload = () => {
                if (!mapInstance.hasImage(id)) mapInstance.addImage(id, img);
            };
            img.src =
                "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        });

        const resolveNearestStop = (side) => {
            if (side === "origin") {
                return (
                    requestData?.originNearestStation ??
                    requestData?.originPrimaryNode ??
                    null
                );
            }
            return (
                requestData?.destinationNearestStation ??
                requestData?.destinationPrimaryNode ??
                null
            );
        };

        const allNodeSpecs = [
            {
                side: "origin",
                role: "stop",
                label: "Nearest origin stop",
                node: resolveNearestStop("origin"),
            },
            {
                side: "dest",
                role: "stop",
                label: "Nearest destination stop",
                node: resolveNearestStop("destination"),
            },
        ];

        const features = [];
        allNodeSpecs.forEach((spec) => {
            const coord = readCoordinate(spec.node);
            if (!coord) return;
            features.push({
                type: "Feature",
                geometry: {type: "Point", coordinates: coord},
                properties: {
                    iconId: `ns-pin-${spec.side}-stop`,
                    label: spec.label,
                    nodeName:
                        spec.node?.agencyNodeName ||
                        spec.node?.description ||
                        "Transit stop",
                    az3Id: String(spec.node?.id ?? "N/A"),
                    agencyNodeId: String(spec.node?.agencyNodeId ?? "N/A"),
                },
            });
        });

        if (features.length === 0) return;

        mapInstance.addSource(sourceId, {
            type: "geojson",
            data: {type: "FeatureCollection", features}
        });

        mapInstance.addLayer({
            id: layerId,
            type: "symbol",
            source: sourceId,
            layout: {
                "icon-image": ["get", "iconId"],
                "icon-size": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    10,
                    0.48,
                    14,
                    0.76,
                    18,
                    1.02,
                ],
                "icon-allow-overlap": true,
                "icon-ignore-placement": true,
                "icon-anchor": "bottom",
            },
        });

        const showPopup = (event) => {
            const feature = event?.features?.[0];
            if (!feature) return;
            const coordinates = feature.geometry?.coordinates;
            const props = feature.properties || {};
            const popupHtml = `
        <div style="padding:4px 6px;min-width:170px;">
          <div style="font-weight:700;margin-bottom:4px;">${props.label || "Selected node"}</div>
          <div>${props.nodeName || "Selected node"}</div>
          <div style="font-size:11px;color:#666;margin-top:4px;">AZ3 ID: ${props.az3Id || "N/A"} | Agency ID: ${props.agencyNodeId || "N/A"}</div>
        </div>
      `;
            if (nodeSelectionPopupRef.current) {
                nodeSelectionPopupRef.current.remove();
            }
            // Offset popup slightly above the pin
            nodeSelectionPopupRef.current = new mapboxgl.Popup({offset: [0, -22]})
                .setLngLat(coordinates)
                .setHTML(popupHtml)
                .addTo(mapInstance);
        };

        const onClick = (event) => showPopup(event);
        const onEnter = () => {
            mapInstance.getCanvas().style.cursor = "pointer";
        };
        const onLeave = () => {
            mapInstance.getCanvas().style.cursor = "";
        };

        nodeSelectionLayerHandlersRef.current[layerId] = {onClick, onEnter, onLeave};

        mapInstance.on("click", layerId, onClick);
        mapInstance.on("mouseenter", layerId, onEnter);
        mapInstance.on("mouseleave", layerId, onLeave);
    };

    useEffect(() => {
        if (mapInstance && tripDetail) {
            drawTrips();
            addOriginAndDestinationMarkers();
            addPotentialNodeMarkers();
            addNodeSelectionMarkers();
        }
    }, [
        mapInstance,
        tripDetail,
        requestData,
        tripOption,
        showNodeSelectionMarkers,
    ]);

    return (
        <Modal
            title="Map Display"
            open={visible}
            onCancel={onCancel}
            width="70vw"
            footer={null}
            styles={{body: {height: "80vh"}}}
        >
            <div style={{marginBottom: "10px"}}>
                {showCompleteDriverTripsToggle && (
                    <Checkbox
                        checked={showCompleteDriverTrips}
                        onChange={handleShowCompleteDriverTripsChange}
                    >
                        Show Complete Driver Trips
                    </Checkbox>
                )}
            </div>
            <div style={{height: "100%", width: "100%", position: "relative"}}>
                {shouldRenderMap && (
                    <>
                        <div ref={mapContainer} style={{height: "95%", width: "100%"}}/>
                        <div
                            style={{
                                position: "absolute",
                                top: 0,
                                right: 0,
                                backgroundColor: "rgba(255, 255, 255, 0.8)",
                                padding: "5px",
                                margin: "12px",
                                borderRadius: "5px",
                                boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
                            }}
                        >
                            <h4>Trips Labels</h4>
                            <div>
                <span
                    style={{
                        height: "12px",
                        width: "18px",
                        backgroundColor: tripColors.primary,
                        display: "inline-block",
                        marginRight: "8px",
                    }}
                ></span>
                                Primary
                            </div>
                            <div>
                <span
                    style={{
                        height: "12px",
                        width: "18px",
                        backgroundColor: tripColors.secondary,
                        display: "inline-block",
                        marginRight: "8px",
                    }}
                ></span>
                                Secondary
                            </div>
                            <div>
                <span
                    style={{
                        height: "12px",
                        width: "18px",
                        backgroundColor: tripColors.tertiary,
                        display: "inline-block",
                        marginRight: "8px",
                    }}
                ></span>
                                Tertiary
                            </div>
                            <div>
                                <img
                                    src={originIcon}
                                    alt="Origin"
                                    style={{height: "25px", width: "25px", marginRight: "8px"}}
                                />
                                Origin
                            </div>
                            <div>
                                <img
                                    src={destinationIcon}
                                    alt="Destination"
                                    style={{height: "25px", width: "25px", marginRight: "8px"}}
                                />
                                Destination
                            </div>
                            <div>
                <span
                    style={{
                        // height: "12px",
                        width: "18px",
                        backgroundColor: "#000000",
                        display: "inline-block",
                        marginRight: "8px",
                        borderTop: "2px dashed #000",
                        borderBottom: "2px dashed #000",
                        background:
                            "repeating-linear-gradient(90deg, #000 0, #000 4px, transparent 4px, transparent 8px)",
                        height: "3px",
                        marginTop: "5px",
                    }}
                ></span>
                                Walk
                            </div>
                            <div style={{marginTop: "8px", fontWeight: 600}}>
                                Nearest transit stops
                            </div>
                            <div>
                <span
                    style={{
                        height: "12px",
                        width: "18px",
                        backgroundColor: "#dc2626",
                        display: "inline-block",
                        marginRight: "8px",
                    }}
                ></span>
                                Nearest origin stop
                            </div>
                            <div>
                <span
                    style={{
                        height: "12px",
                        width: "18px",
                        backgroundColor: "#16a34a",
                        display: "inline-block",
                        marginRight: "8px",
                    }}
                ></span>
                                Nearest destination stop
                            </div>
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
};

export default TripOptionModal;
