import React, {useEffect, useRef, useState} from "react";
import {Col, Modal, Row} from "antd";
import "./styles.css";
import mapboxgl from "mapbox-gl";

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_TOKEN;

const TripOptionsListMap = ({visible, onCancel, baseData, requestData}) => {
    const mapContainer = useRef(null);
    const [shouldRenderMap, setShouldRenderMap] = useState(false);
    const [markers, setMarkers] = useState({origin: null, destination: null});
    const [tripDetail, setTripDetail] = useState({});
    const [mapInstance, setMapInstance] = useState(null);
    const [center, setCenter] = useState([-122.11, 37.99]);
    const [zoom, setZoom] = useState(10);

    function getRandomColor() {
        const min = 50;
        const max = 140;
        const r = Math.floor(Math.random() * (max - min + 1)) + min;
        const g = Math.floor(Math.random() * (max - min + 1)) + min;
        const b = Math.floor(Math.random() * (max - min + 1)) + min;
        return `rgb(${r},${g},${b})`;
    }

    const [uniqueColors, setUniqueColors] = useState([]);

    useEffect(() => {
        if (baseData && baseData.osrmTripsList) {
            // Generate a unique color for each trip option
            const colors = baseData.osrmTripsList.map(() => getRandomColor());
            setUniqueColors(colors);
        }
    }, [baseData]);

    useEffect(() => {
        if (visible) {
            const timer = setTimeout(() => {
                setShouldRenderMap(true);
            }, 200);
            return () => clearTimeout(timer);
        } else {
            setShouldRenderMap(false);
        }
    }, [visible]);

    const handleZoom = (map) => {
        const newZoom = map.getZoom();
        setZoom(newZoom);
    };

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

    const drawTrips = () => {
        if (mapInstance && baseData && baseData.osrmTripsList) {
            const normalizeCoordinates = (coordinates) => {
                if (!Array.isArray(coordinates)) return [];
                return coordinates
                    .map((coord) => {
                        if (!Array.isArray(coord) || coord.length < 2) return null;
                        const lng = Number(coord[0]);
                        const lat = Number(coord[1]);
                        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
                        return [lng, lat];
                    })
                    .filter(Boolean);
            };

            const bounds = new mapboxgl.LngLatBounds();
            baseData.osrmTripsList.forEach((trip, index) => {
                const coordinates = normalizeCoordinates(trip.osrmTrip);
                if (coordinates.length < 2) return;
                const tripId = `trip${index}`;
                coordinates.forEach((coord) => bounds.extend(coord));

                if (mapInstance.getLayer(tripId)) {
                    mapInstance.removeLayer(tripId);
                    mapInstance.removeSource(tripId);
                }

                mapInstance.addSource(tripId, {
                    type: "geojson",
                    data: {
                        type: "Feature",
                        properties: {},
                        geometry: {
                            type: "LineString",
                            coordinates: coordinates,
                        },
                    },
                });

                mapInstance.addLayer({
                    id: tripId,
                    type: "line",
                    source: tripId,
                    layout: {
                        "line-join": "round",
                        "line-cap": "round",
                    },
                    paint: {
                        "line-color": uniqueColors[index],
                        "line-width": 3,
                    },
                });
            });
            if (!bounds.isEmpty()) {
                mapInstance.fitBounds(bounds, {padding: 20});
            }
        }
    };

    const addOriginAndDestinationMarkers = () => {
        if (!requestData) return;

        const originLongitude = Number(requestData?.queryParams?.originLongitude);
        const originLatitude = Number(requestData?.queryParams?.originLatitude);
        const destinationLongitude = Number(
            requestData?.queryParams?.destinationLongitude,
        );
        const destinationLatitude = Number(
            requestData?.queryParams?.destinationLatitude,
        );

        if (
            !Number.isFinite(originLongitude) ||
            !Number.isFinite(originLatitude) ||
            !Number.isFinite(destinationLongitude) ||
            !Number.isFinite(destinationLatitude)
        ) {
            return;
        }

        if (markers.origin) {
            markers.origin.remove();
        }
        if (markers.destination) {
            markers.destination.remove();
        }

        const originMarker = new mapboxgl.Marker({color: "red"})
            .setLngLat([originLongitude, originLatitude])
            .addTo(mapInstance);

        const destinationMarker = new mapboxgl.Marker({color: "green"})
            .setLngLat([destinationLongitude, destinationLatitude])
            .addTo(mapInstance);

        setMarkers({
            origin: originMarker,
            destination: destinationMarker,
        });
    };

    useEffect(() => {
        if (mapInstance && baseData && baseData.osrmTripsList) {
            drawTrips();
            addOriginAndDestinationMarkers();
        }
    }, [mapInstance, baseData, requestData]);

    return (
        <Modal
            title="All Trips Option Display"
            open={visible}
            onCancel={onCancel}
            width="70vw"
            footer={null}
            styles={{
                body: {
                    height: "80vh",
                },
            }}
        >
            <div
                style={{
                    height: "100%",
                    width: "100%",
                    position: "relative",
                }}
            >
                {shouldRenderMap && (
                    <>
                        <div ref={mapContainer} style={{height: "95%", width: "100%"}}/>
                        <div
                            style={{
                                position: "absolute",
                                top: "10px",
                                right: "10px",
                                backgroundColor: "white",
                                padding: "10px",
                                zIndex: 1,
                            }}
                        >
                            <div className="map-key">
                                <h3>Searched Trips Options</h3>
                                <ul className="ul-custom">
                                    {baseData?.osrmTripsList.map((trip, index) => (
                                        <div key={index} className="marginbot">
                                            <li className="">
                                                <Row>
                                                    <Col
                                                        span={4}
                                                        style={{
                                                            display: "flex",
                                                            alignItems: "center",
                                                            justifyContent: "center",
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                height: "15px",
                                                                width: "15px",
                                                                backgroundColor: uniqueColors[index],
                                                            }}
                                                        ></div>
                                                    </Col>
                                                    <Col span={20}>{` ${trip.tripOptionNumber}`}</Col>
                                                </Row>
                                            </li>
                                        </div>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
};

export default TripOptionsListMap;
