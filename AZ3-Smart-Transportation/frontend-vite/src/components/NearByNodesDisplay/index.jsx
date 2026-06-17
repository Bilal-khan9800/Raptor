import React, {useCallback, useEffect, useRef, useState} from 'react'
import mapboxgl from 'mapbox-gl'
import {Modal} from 'antd'
import axios from '../../utils/axios'
import './styles.css'

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_TOKEN

const SFO_COORDINATES = [-122.379, 37.6213]

const NearByNodesDisplay = ({
                                visible,
                                onClose,
                                onSelectLocation,
                                selectTarget,
                                initialCoordinates
                            }) => {
    const mapContainerRef = useRef(null)
    const mapRef = useRef(null)
    const isSnappingRef = useRef(false)
    const [centerCoords, setCenterCoords] = useState(
        initialCoordinates || SFO_COORDINATES
    )
    const [agencies, setAgencies] = useState({})
    const [agencyNodes, setAgencyNodes] = useState([])
    const [address, setAddress] = useState('')
    const [lastSnappedNodeId, setLastSnappedNodeId] = useState(null)
    const [snappedNode, setSnappedNode] = useState(null)
    const [hasMoved, setHasMoved] = useState(false)
    const [primaryNode, setPrimaryNode] = useState(null)
    const [primaryAddress, setPrimaryAddress] = useState('')

    // Reset state when modal opens with different target
    useEffect(() => {
        if (visible) {
            setPrimaryNode(null)
            setPrimaryAddress('')
            setSnappedNode(null)
            setLastSnappedNodeId(null)
            setHasMoved(false)
            setAgencyNodes([])
            setAddress('')

            if (initialCoordinates) {
                setCenterCoords(initialCoordinates)
            } else {
                // Try to get user's location
                if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                        (position) => {
                            const userCoords = [position.coords.longitude, position.coords.latitude]
                            setCenterCoords(userCoords)
                            // If map is already initialized, fly to user location
                            if (mapRef.current) {
                                mapRef.current.flyTo({
                                    center: userCoords,
                                    zoom: 17,
                                    speed: 2.5,
                                    essential: true
                                })
                            }
                        },
                        (error) => {
                            console.warn("Geolocation failed or denied:", error)
                            setCenterCoords(SFO_COORDINATES)
                        },
                        {enableHighAccuracy: true}
                    )
                } else {
                    setCenterCoords(SFO_COORDINATES)
                }
            }

            if (mapRef.current && mapRef.current.getSource('nodes')) {
                mapRef.current.getSource('nodes').setData({
                    type: 'FeatureCollection',
                    features: []
                })
            }
        }
    }, [visible, selectTarget, initialCoordinates])

    const reverseGeocode = async (lng, lat) => {
        try {
            const response = await axios.get(
                `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json`,
                {
                    params: {access_token: mapboxgl.accessToken},
                    withCredentials: false
                }
            )
            const addressResult =
                response.data?.features?.[0]?.place_name || 'Unknown location'
            setAddress(addressResult)
            return addressResult
        } catch {
            const fallbackAddress = 'Unable to fetch address'
            setAddress(fallbackAddress)
            return fallbackAddress
        }
    }

    function haversine(coord1, coord2) {
        const R = 6371000
        const toRad = (angle) => (angle * Math.PI) / 180
        const dLat = toRad(coord2.lat - coord1.lat)
        const dLon = toRad(coord2.lng - coord1.lng)
        const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(coord1.lat)) *
            Math.cos(toRad(coord2.lat)) *
            Math.sin(dLon / 2) ** 2
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    }

    useEffect(() => {
        const fetchAgencies = async () => {
            try {
                const response = await axios.get(
                    `/api/agency/meta/list`,
                    {params: {showAll: true}}
                )
                if (response.status === 200) {
                    setAgencies(response.data.agencyAccountNameList)
                }
            } catch {
                // Handle error silently
            }
        }
        fetchAgencies()
    }, [])

    const getAgencyCodes = () => Object.keys(agencies).join(',')

    const getColorForAgency = (agencyAccountId) => {
        const palette = [
            '#1f77b4',
            '#ff7f0e',
            '#2ca02c',
            '#d62728',
            '#9467bd',
            '#8c564b',
            '#e377c2',
            '#7f7f7f',
            '#bcbd22',
            '#17becf'
        ]
        if (!agencyAccountId) return '#333'
        let hash = 0
        const str = String(agencyAccountId)
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) - hash) + str.charCodeAt(i)
            hash |= 0
        }
        const idx = Math.abs(hash) % palette.length
        return palette[idx]
    }

    const convertNodesToGeoJSON = (nodes) => {
        return {
            type: 'FeatureCollection',
            features: nodes.map((node) => ({
                type: 'Feature',
                properties: {
                    id: node.nodeId,
                    agencyNodeName: node.agencyNodeName,
                    agencyNodeId: node.agencyNodeId,
                    agencyAccountId: node.agencyAccountId,
                    systemParentNodeId: node.systemParentNodeId,
                    color: getColorForAgency(node.agencyAccountId)
                },
                geometry: {
                    type: 'Point',
                    coordinates: [node.longitude, node.latitude]
                }
            }))
        }
    }

    const fetchNodesInArea = useCallback(async () => {
        const map = mapRef.current
        if (!map) return

        const bounds = map.getBounds()
        const corners = [
            bounds.getNorthWest(),
            bounds.getSouthWest(),
            bounds.getNorthEast(),
            bounds.getSouthEast()
        ]

        const params = {
            upperLeftCorner: `${corners[0].lng},${corners[0].lat}`,
            lowerLeftCorner: `${corners[1].lng},${corners[1].lat}`,
            upperRightCorner: `${corners[2].lng},${corners[2].lat}`,
            lowerRightCorner: `${corners[3].lng},${corners[3].lat}`,
            agencies: getAgencyCodes(),
            nodeTypes: 'STATION,PLATFORM,STOP(AGENCY),STOP(AZ3)',
            excludeParentAgencyNodes: true
        }

        try {
            const response = await axios.get(`/api/map/node/all/display`, {params})

            let nodes = response.data.agencyNodesInArea || []

            setAgencyNodes(nodes)

            const geojson = convertNodesToGeoJSON(nodes)
            if (map.getSource('nodes')) {
                map.getSource('nodes').setData(geojson)
            } else {
                map.addSource('nodes', {
                    type: 'geojson',
                    data: geojson,
                    cluster: true,
                    clusterMaxZoom: 14,
                    clusterRadius: 50
                })

                map.addLayer({
                    id: 'clusters',
                    type: 'circle',
                    source: 'nodes',
                    filter: ['has', 'point_count'],
                    paint: {
                        'circle-color': '#51bbd6',
                        'circle-radius': ['step', ['get', 'point_count'], 20, 10, 30, 30, 40]
                    }
                })

                map.addLayer({
                    id: 'cluster-count',
                    type: 'symbol',
                    source: 'nodes',
                    filter: ['has', 'point_count'],
                    layout: {
                        'text-field': '{point_count_abbreviated}',
                        'text-size': 12
                    }
                })

                map.addLayer({
                    id: 'unclustered-point',
                    type: 'circle',
                    source: 'nodes',
                    filter: ['!', ['has', 'point_count']],
                    paint: {
                        'circle-color': ['coalesce', ['get', 'color'], '#333'],
                        'circle-radius': 8,
                        'circle-stroke-width': 1,
                        'circle-stroke-color': '#fff'
                    }
                })

                map.on('click', 'clusters', (e) => {
                    const features = map.queryRenderedFeatures(e.point, {
                        layers: ['clusters']
                    })
                    const clusterId = features[0].properties.cluster_id
                    map.getSource('nodes').getClusterExpansionZoom(clusterId, (err, zoom) => {
                        if (err) return
                        map.easeTo({
                            center: features[0].geometry.coordinates,
                            zoom
                        })
                    })
                })

                map.on('mouseenter', 'clusters', () => {
                    map.getCanvas().style.cursor = 'pointer'
                })
                map.on('mouseleave', 'clusters', () => {
                    map.getCanvas().style.cursor = ''
                })

                map.on('click', 'unclustered-point', (e) => {
                    const coordinates = e.features[0].geometry.coordinates.slice()
                    const properties = e.features[0].properties

                    const clickedNode = agencyNodes.find(
                        (n) => n.nodeId === properties.id
                    )
                    if (clickedNode) {
                        isSnappingRef.current = true
                        setLastSnappedNodeId(clickedNode.nodeId)
                        setSnappedNode(clickedNode)
                        map.flyTo({
                            center: [clickedNode.longitude, clickedNode.latitude],
                            zoom: map.getZoom(),
                            speed: 0.8,
                            curve: 1
                        })
                        reverseGeocode(clickedNode.longitude, clickedNode.latitude)
                        setCenterCoords([clickedNode.longitude, clickedNode.latitude])

                        setTimeout(() => {
                            isSnappingRef.current = false
                        }, 800)
                    }
                })

                map.on('mouseenter', 'unclustered-point', () => {
                    map.getCanvas().style.cursor = 'pointer'
                })
                map.on('mouseleave', 'unclustered-point', () => {
                    map.getCanvas().style.cursor = ''
                })
            }

            const center = map.getCenter()
            const lngLat = {lng: center.lng, lat: center.lat}

            if (!nodes.length) {
                setLastSnappedNodeId(null)
                setCenterCoords([lngLat.lng, lngLat.lat])
                reverseGeocode(lngLat.lng, lngLat.lat)
                return
            }

            const nodesWithDistance = nodes.map((node) => ({
                ...node,
                distance: haversine(lngLat, {
                    lng: node.longitude,
                    lat: node.latitude
                })
            }))

            const closestNode = nodesWithDistance.reduce((min, curr) =>
                curr.distance < min.distance ? curr : min
            )

            if (closestNode.distance < 100) {
                if (lastSnappedNodeId !== closestNode.nodeId) {
                    isSnappingRef.current = true
                    setLastSnappedNodeId(closestNode.nodeId)
                    map.flyTo({
                        center: [closestNode.longitude, closestNode.latitude],
                        zoom: map.getZoom(),
                        speed: 0.8,
                        curve: 1
                    })
                    reverseGeocode(closestNode.longitude, closestNode.latitude)
                    setCenterCoords([closestNode.longitude, closestNode.latitude])
                    setTimeout(() => (isSnappingRef.current = false), 800)
                }
                setSnappedNode(closestNode)
            } else {
                setLastSnappedNodeId(null)
                setSnappedNode(null)
                setCenterCoords([lngLat.lng, lngLat.lat])
                reverseGeocode(lngLat.lng, lngLat.lat)
            }
        } catch (error) {
            // Handle error silently
        }
    }, [agencies])

    const handleSubmitLocation = () => {
        if (!snappedNode) return

        // Immediately call onSelectLocation with primary node and auxiliary as null
        if (onSelectLocation) {
            onSelectLocation(
                {
                    primary: {
                        ...snappedNode,
                        address: address,
                        lat: snappedNode.latitude,
                        lng: snappedNode.longitude
                    },
                    auxiliary: {
                        lat: null,
                        lng: null,
                        address: null
                    }
                },
                selectTarget
            )
        }
        onClose()
    }


    useEffect(() => {
        if (!visible || !mapContainerRef.current) return

        const map = new mapboxgl.Map({
            container: mapContainerRef.current,
            style: 'mapbox://styles/mapbox/streets-v11',
            center: centerCoords,
            zoom: 13
        })

        // Add geolocate control to the map.
        map.addControl(
            new mapboxgl.GeolocateControl({
                positionOptions: {
                    enableHighAccuracy: true
                },
                trackUserLocation: true,
                showUserHeading: true,
                showAccuracyCircle: false,
                fitBoundsOptions: {
                    maxZoom: 17
                }
            }),
            'top-left'
        );

        mapRef.current = map

        const resizeObserver = new ResizeObserver(() => {
            if (mapRef.current && visible) {
                mapRef.current.resize()
            }
        })

        resizeObserver.observe(mapContainerRef.current)

        map.on('load', () => {
            fetchNodesInArea()

            map.on('click', (e) => {
                const {lng, lat} = e.lngLat
                const clickedCoord = [lng, lat]
                setCenterCoords(clickedCoord)
                map.easeTo({
                    center: clickedCoord,
                    zoom: map.getZoom(),
                    speed: 0.8,
                    curve: 1
                })
                reverseGeocode(lng, lat)

                if (!agencyNodes.length) {
                    setSnappedNode(null)
                    return
                }

                const nodesWithDistance = agencyNodes.map((node) => ({
                    ...node,
                    distance: haversine(
                        {lng, lat},
                        {
                            lng: node.longitude,
                            lat: node.latitude
                        }
                    )
                }))

                const closestNode = nodesWithDistance.reduce((min, curr) =>
                    curr.distance < min.distance ? curr : min
                )

                if (closestNode.distance < 100) {
                    isSnappingRef.current = true
                    setLastSnappedNodeId(closestNode.nodeId)
                    setSnappedNode(closestNode)
                    map.flyTo({
                        center: [closestNode.longitude, closestNode.latitude],
                        zoom: map.getZoom(),
                        speed: 0.8,
                        curve: 1
                    })
                    reverseGeocode(closestNode.longitude, closestNode.latitude)
                    setCenterCoords([closestNode.longitude, closestNode.latitude])
                    setTimeout(() => {
                        isSnappingRef.current = false
                    }, 800)
                } else {
                    setSnappedNode(null)
                    setLastSnappedNodeId(null)
                }
            })
        })

        map.on('move', () => {
            const center = map.getCenter()
            setHasMoved(true)
            setCenterCoords([center.lng, center.lat])
        })

        let moveEndTimeout
        map.on('dragend', () => {
            clearTimeout(moveEndTimeout)
            moveEndTimeout = setTimeout(() => {
                if (!isSnappingRef.current) {
                    fetchNodesInArea()
                }
            }, 500)
        })

        return () => {
            resizeObserver.disconnect()
            if (mapRef.current) {
                mapRef.current.remove()
                mapRef.current = null
            }
        }
    }, [visible, initialCoordinates, fetchNodesInArea])

    return (
        <Modal
            open={visible}
            onCancel={onClose}
            title={`Select ${selectTarget === 'origin' ? 'Origin' : 'Destination'
            } Location`}
            footer={null}
            width="50%"
            style={{top: 20}}
        >
            <div style={{position: 'relative', height: '500px'}}>
                <div ref={mapContainerRef} style={{height: '100%', width: '100%'}}/>
                <div className="map-marker-center">
                    <div
                        className="address-popup"
                        style={{
                            marginTop: snappedNode ? '-70px' : '-50px',
                            display: hasMoved ? 'block' : 'none'
                        }}
                    >
                        {snappedNode ? (
                            <div>
                                {address} - (<strong>{snappedNode.agencyNodeName}</strong>)
                            </div>
                        ) : (
                            <div>{address}</div>
                        )}
                    </div>
                </div>
            </div>
            <div style={{textAlign: 'right', marginTop: '12px'}}>
                <button
                    className="text-white py-3 px-6 border rounded-md bg-green-600"
                    onClick={handleSubmitLocation}
                    disabled={!snappedNode}
                >
                    Select {selectTarget === 'origin' ? 'Origin' : 'Destination'} Node
                </button>
            </div>
        </Modal>
    )
}

export default NearByNodesDisplay

