import React, {useCallback, useEffect, useRef, useState} from 'react'
import {useLocation, useNavigate} from 'react-router-dom'
import axios from '../../utils/axios'
import mapboxgl from 'mapbox-gl'
import {App, Button, Collapse, Input} from 'antd'
import {SearchOutlined} from '@ant-design/icons'
import DynamicNodesTable from '../../components/DynamicNodesTable'
import DynamicMapKey from '../../components/DynamicMapKey'
import AddAgencyNodeModal from '../../components/AddAgencyNodeModal'
import {loadAgencyNodeIcon} from '@utils/iconLoader.js'
import 'mapbox-gl/dist/mapbox-gl.css'
import './styles.css'

// Set Mapbox access token
if (import.meta.env.VITE_MAPBOX_TOKEN) {
    mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_TOKEN
}

// Custom draggable hook
const useDraggable = () => {
    const [position, setPosition] = useState({x: 0, y: 0})
    const [isDragging, setIsDragging] = useState(false)
    const [dragStart, setDragStart] = useState({x: 0, y: 0})

    const handleMouseDown = (e) => {
        setIsDragging(true)
        setDragStart({
            x: e.clientX - position.x,
            y: e.clientY - position.y
        })
        e.preventDefault()
    }

    const handleMouseMove = (e) => {
        if (isDragging) {
            setPosition({
                x: e.clientX - dragStart.x,
                y: e.clientY - dragStart.y
            })
        }
    }

    const handleMouseUp = () => {
        setIsDragging(false)
    }

    useEffect(() => {
        if (isDragging) {
            document.addEventListener('mousemove', handleMouseMove)
            document.addEventListener('mouseup', handleMouseUp)
            return () => {
                document.removeEventListener('mousemove', handleMouseMove)
                document.removeEventListener('mouseup', handleMouseUp)
            }
        }
    }, [isDragging, dragStart])

    return {
        position,
        isDragging,
        handleMouseDown
    }
}

const NodesMap = () => {
    const navigate = useNavigate()
    const location = useLocation()
    const {message: messageApi} = App.useApp()
    const mapContainer = useRef(null)
    const map = useRef(null)
    const {position, isDragging, handleMouseDown} = useDraggable()

    // Store navigation payload
    const [navData, setNavData] = useState(location.state || {})
    const initialAgency = navData.agencyAccountId
    const initialLon = navData.longitude
    const initialLat = navData.latitude

    // Full list of possible node types
    const allNodeTypes = ['PLATFORM', 'STATION', 'STOP(AGENCY)', 'STOP(AZ3)', 'SYSTEM_NODE']
    const defaultNodeTypes = ['STOP(AGENCY)', 'STOP(AZ3)', 'PLATFORM', 'SYSTEM_NODE']

    // State management
    const [markers, setMarkers] = useState([])
    const [systemNodes, setSystemNodes] = useState([])
    const [totalAgencyNodesCount, setTotalAgencyNodesCount] = useState(0)
    const [retrievedAgencyNodes, setRetrievedAgencyNodes] = useState(0)
    const [totalSystemNodesCount, setTotalSystemNodesCount] = useState(0)
    const [retrievedSystemNodes, setRetrievedSystemNodes] = useState(0)

    // Display values for the count table
    const [totalAgencyCountDisplay, setTotalAgencyCountDisplay] = useState("0")
    const [retrievedAgencyNodesDisplay, setRetrievedAgencyNodesDisplay] = useState("0")
    const [totalSystemCountDisplay, setTotalSystemCountDisplay] = useState("0")
    const [retrievedSystemNodesDisplay, setRetrievedSystemNodesDisplay] = useState("0")

    // Node interaction states
    const [startNode, setStartNode] = useState(null)
    const startNodeRef = useRef(startNode)
    const [mergeStartNode, setMergeStartNode] = useState(null)
    const mergeStartNodeRef = useRef(mergeStartNode)
    const [currentMarker, setCurrentMarker] = useState(null)
    const [isModalVisible, setModalVisibility] = useState(false)
    const [isServiceModalVisible, setServiceModalVisibility] = useState(false)
    const [selectedNodeId, setSelectedNodeId] = useState(null)
    const [mergeTimestamp, setMergeTimestamp] = useState(null)
    const connectionLinesDataRef = useRef(null)
    const [isAddNodeModalVisible, setAddNodeModalVisibility] = useState(false)
    const [newNodeCoordinates, setNewNodeCoordinates] = useState(null)
    const [checkedAgencies, setCheckedAgencies] = useState(initialAgency ? [initialAgency] : [])
    const [mapInstance, setMapInstance] = useState(null)
    // Initialize active node types: if navigated from agency list, use default subset; otherwise show none by default
    const [activeNodeTypes, setActiveNodeTypes] = useState(initialAgency ? defaultNodeTypes : [])
    const [agencies, setAgencies] = useState({})
    const [showHubNodes, setShowHubNodes] = useState(false)
    const [center, setCenter] = useState([-112.074, 33.4484])
    const [zoom, setZoom] = useState(10)
    const [agenciesList, setAgenciesList] = useState([])
    const [geojsonData, setGeojsonData] = useState(null)

    // Node search state
    const [searchNodeId, setSearchNodeId] = useState('')
    const [isSearching, setIsSearching] = useState(false)

    // Clear history state on mount
    useEffect(() => {
        if (location.state) {
            window.history.replaceState(null, '', window.location.pathname)
        }
    }, [])

    // Update refs when state changes
    useEffect(() => {
        startNodeRef.current = startNode
    }, [startNode])

    useEffect(() => {
        mergeStartNodeRef.current = mergeStartNode
    }, [mergeStartNode])

    // Ref to ensure initial centering only happens once
    const hasInitialCentering = useRef(false)
    const mapInitialized = useRef(false)
    const {Panel} = Collapse

    // Check login
    useEffect(() => {
        const checkLogin = async () => {
            try {
                const response = await axios.get(`/api/session/isauthenticated`)
                if (response.status === 200 && !response.data.isAuthenticated) {
                    navigate('/')
                }
            } catch (error) {
                navigate('/')
            }
        }
        checkLogin()
    }, [navigate])

    // Fetch agencies
    useEffect(() => {
        const fetchAgencies = async () => {
            try {
                const response = await axios.get(
                    `/api/agency/meta/list`,
                    {params: {showAll: true, fetchColor: true}}
                )
                if (response.status === 200) {
                    const data = response.data.agencyAccountNameList || {}
                    const colorMapping = Object.fromEntries(
                        Object.entries(data)
                            .map(([name, meta]) => [name, meta?.color])
                            .filter(([, color]) => typeof color === 'string')
                    )
                    setAgencies(colorMapping)
                    setAgenciesList(Object.keys(data))
                }
            } catch (error) {
                console.error('Error fetching agencies:', error)
            }
        }
        fetchAgencies()
    }, [])

    // Update display values when counts change
    useEffect(() => {
        setTotalAgencyCountDisplay(totalAgencyNodesCount.toString())
        setRetrievedAgencyNodesDisplay(retrievedAgencyNodes.toString())
        setTotalSystemCountDisplay(totalSystemNodesCount.toString())
        setRetrievedSystemNodesDisplay(retrievedSystemNodes.toString())
    }, [totalAgencyNodesCount, retrievedAgencyNodes, totalSystemNodesCount, retrievedSystemNodes])

    // Convert markers and systemNodes to GeoJSON format
    useEffect(() => {
        const agencyNodeFeatures = markers.map((marker) => ({
            type: "Feature",
            properties: {
                ...marker,
                cluster: false,
                nodeType: marker.agencyNodeType,
                agencyAccountId: marker.agencyAccountId,
            },
            geometry: {
                type: "Point",
                coordinates: [marker.longitude, marker.latitude],
            },
        }));

        const systemNodeFeatures = systemNodes.map((node) => ({
            type: "Feature",
            properties: {
                ...node,
                cluster: false,
                nodeType: "SYSTEM_NODE",
            },
            geometry: {
                type: "Point",
                coordinates: [node.longitude, node.latitude],
            },
        }));

        const systemNodeChildren = systemNodes.flatMap((systemNode) => {
            return systemNode["childAgencyNodes"].flatMap((childNode) => ({
                type: "Feature",
                properties: {
                    ...childNode,
                    cluster: false,
                    nodeType: childNode.agencyNodeType,
                    agencyAccountId: childNode.agencyAccountId,
                    parentSystemNodeId: systemNode.systemNodeId,
                },
                geometry: {
                    type: "Point",
                    coordinates: [childNode.longitude, childNode.latitude],
                },
            }));
        });

        // Create connection lines between system nodes and their child agency nodes
        const connectionLineFeatures = systemNodes.flatMap((systemNode) =>
            systemNode["childAgencyNodes"].map((childNode) => ({
                type: "Feature",
                properties: {
                    parentSystemNodeId: systemNode.systemNodeId,
                    childAgencyNodeId: childNode.agencyNodeId,
                },
                geometry: {
                    type: "LineString",
                    coordinates: [
                        [systemNode.longitude, systemNode.latitude],
                        [childNode.longitude, childNode.latitude],
                    ],
                },
            }))
        );

        const finalData = {
            type: "FeatureCollection",
            features: [
                ...agencyNodeFeatures,
                ...systemNodeFeatures,
                ...systemNodeChildren,
            ],
        };

        const allConnectionLinesData = {
            type: "FeatureCollection",
            features: connectionLineFeatures,
        };

        setGeojsonData(finalData);
        connectionLinesDataRef.current = allConnectionLinesData;
    }, [markers, systemNodes]);

    // Fetch markers based on map bounds
    const fetchMarkers = useCallback(
        async (corners) => {
            try {
                // Only fetch if agencies and node types are selected
                if (checkedAgencies.length === 0 || activeNodeTypes.length === 0) {
                    console.log('No agencies or node types selected, skipping fetch')
                    return
                }

                const agenciesParam = checkedAgencies.join(',')
                const nodeTypesParam = activeNodeTypes.join(',')

                console.log('Fetching nodes with agencies:', agenciesParam, 'nodeTypes:', nodeTypesParam)

                const response = await axios.get(`/api/map/node/all/display`, {
                    params: {
                        upperRightCorner: `${corners[0].lng},${corners[0].lat}`,
                        lowerRightCorner: `${corners[1].lng},${corners[1].lat}`,
                        lowerLeftCorner: `${corners[2].lng},${corners[2].lat}`,
                        upperLeftCorner: `${corners[3].lng},${corners[3].lat}`,
                        agencies: agenciesParam,
                        nodeTypes: nodeTypesParam,
                        excludeTripLessNodes: false,
                        showHubNodes: showHubNodes
                    }
                })

                if (response.status === 200) {
                    console.log('Nodes fetched:', response.data)
                    setMarkers(response.data.agencyNodesInArea || [])
                    setSystemNodes(response.data.systemNodesInArea || [])
                    setTotalAgencyNodesCount(response.data.totalAgencyNodesCount || 0)
                    setRetrievedAgencyNodes(response.data.agencyNodeCountInArea || 0)
                    setTotalSystemNodesCount(response.data.totalSystemNodesCount || 0)
                    setRetrievedSystemNodes(response.data.systemNodeCountInArea || 0)
                }
            } catch (error) {
                console.error('Error fetching markers:', error)
            }
        },
        [checkedAgencies, activeNodeTypes, showHubNodes]
    )

    // Distance calculation handlers
    const handleDistanceFromHere = useCallback((marker) => {
        setStartNode(marker)
    }, [])

    const handleDistanceTo = useCallback(
        async (endMarker) => {
            if (startNodeRef.current) {
                const startLat = parseFloat(startNodeRef.current.latitude)
                const startLng = parseFloat(startNodeRef.current.longitude)
                const endLat = parseFloat(endMarker.latitude)
                const endLng = parseFloat(endMarker.longitude)

                console.log('Distance calculation params:', {startLat, startLng, endLat, endLng})

                try {
                    const response = await axios.get(`/api/map/distance`, {
                        params: {
                            startLat,
                            startLng,
                            endLat,
                            endLng,
                        },
                    })

                    console.log('Distance response:', response.data)
                    const {crowLineDistance, walkingDistance} = response.data

                    if (crowLineDistance !== undefined && walkingDistance !== undefined) {
                        messageApi.success(
                            `Straight Line Distance: ${crowLineDistance} meters, Walking Distance: ${walkingDistance} meters`,
                            3
                        )
                    } else {
                        console.error('Missing distance values in response')
                        messageApi.error('Distance values not found in response')
                    }
                    setStartNode(null)
                } catch (error) {
                    console.error('Error fetching distance:', error)
                    console.error('Error response:', error.response?.data)
                    console.error('Error status:', error.response?.status)
                    console.error('Error message:', error.message)
                    const errorMsg = error.response?.data?.message || error.message || 'Failed to calculate distances. Please try again later.'
                    messageApi.error(errorMsg)
                }
            } else {
                messageApi.warning('Please select a start node first.')
            }
        },
        []
    )

    // Merge nodes handlers
    const handleMergeFromHere = useCallback((marker) => {
        setMergeStartNode(marker)
    }, [])

    const handleMergeTo = useCallback(async (endMarker) => {
        if (mergeStartNodeRef.current) {
            const startNode = mergeStartNodeRef.current

            try {
                messageApi.loading('Merging nodes...')
                const response = await axios.post(`/api/map/merge-nodes`, {
                    sourceNodeId: startNode.systemNodeId,
                    targetNodeId: endMarker.systemNodeId,
                })

                messageApi.success('Nodes merged successfully!')
                setMergeTimestamp(Date.now())
                setMergeStartNode(null)
            } catch (error) {
                console.error('Error merging nodes:', error)
                messageApi.error('Failed to merge nodes. Please try again later.')
            }
        } else {
            messageApi.warning('Please select a source node for merging first.')
        }
    }, [])

    // Service status handlers
    const handleRestoreService = useCallback(async (systemNodeId) => {
        try {
            messageApi.loading('Restoring service...')
            await axios.patch(`/api/map/system-node/${systemNodeId}/restore-service`)
            messageApi.success('Service restored successfully!')
            setMergeTimestamp(Date.now())
        } catch (error) {
            console.error('Error restoring service:', error)
            messageApi.error('Failed to restore service. Please try again later.')
        }
    }, [messageApi])

    const openServiceModal = useCallback((systemNodeId) => {
        setSelectedNodeId(systemNodeId)
        setServiceModalVisibility(true)
    }, [])

    // Detach agency node from system node
    const detachAgencyNode = useCallback(
        async (id) => {
            try {
                const response = await axios.get(`/api/node/agency/node/detach`, {
                    params: {id: id},
                })
                messageApi.success(response.data.message || 'Node detached successfully')
                setMergeTimestamp(Date.now())
            } catch (error) {
                console.error('Error detaching node:', error)
                messageApi.error(error.response?.data?.message || 'Error detaching node')
            }
        },
        [setMergeTimestamp]
    )

    // Delete agency node
    const deleteMarker = useCallback(
        async (id) => {
            try {
                const response = await axios.delete(`/api/node/agency/az/delete`, {
                    params: {id: id},
                })
                messageApi.success(response.data.message || 'Marker deleted successfully')
                const updatedMarkers = markers.filter((m) => m.id !== id)
                setMarkers(updatedMarkers)
                setMergeTimestamp(Date.now())
            } catch (error) {
                console.error('Error deleting marker:', error)
                messageApi.error(error.response?.data?.message || 'Error deleting marker')
            }
        },
        [markers, setMarkers, setMergeTimestamp]
    )

    // Handle right-click on map to add a new node
    const handleMapRightClick = useCallback((event) => {
        const {point, lngLat} = event

        // Dynamically find all layer IDs matching node patterns
        const allLayers = mapInstance.getStyle().layers.map((layer) => layer.id)

        const nodeLayerPatterns = [
            'unclustered-point',
            'clusters',
            'cluster-count',
            'station',
            'platform',
            'stop(agency)',
            'system_node',
        ]

        // Filter all layers to include only those relevant to nodes
        const existingNodeLayers = allLayers.filter((layerId) =>
            nodeLayerPatterns.some((pattern) => layerId.includes(pattern))
        )

        // Query for features under the clicked location
        const features = mapInstance.queryRenderedFeatures(point, {
            layers: existingNodeLayers,
        })

        // Prevent adding a node if clicking on an existing node
        if (features.length > 0) {
            return
        }

        // Open modal to add a new node
        setNewNodeCoordinates([lngLat.lng, lngLat.lat])
        setAddNodeModalVisibility(true)
    }, [mapInstance])

    // Handle add node modal submission
    const handleAddNodeModalOk = useCallback(
        async (values) => {
            try {
                const azStopData = {
                    agencyNodeId: values.agencyNodeId,
                    agencyNodeName: values.agencyNodeName,
                    description: values.description,
                    latitude: newNodeCoordinates[1],
                    longitude: newNodeCoordinates[0],
                    agencyNodeType: 'STOP(AZ3)',
                }

                await axios.post(`/api/node/agency/az`, azStopData)

                // Refresh the markers by triggering a re-fetch
                setMergeTimestamp(Date.now())

                // Close the modal
                setAddNodeModalVisibility(false)

                // Show success message
                messageApi.success('Node added successfully')
            } catch (error) {
                console.error('Error adding node:', error)
                messageApi.error('Failed to add node. Please try again.')
            }
        },
        [newNodeCoordinates, messageApi]
    )

    const handleAddNodeModalCancel = useCallback(() => {
        setAddNodeModalVisibility(false)
    }, [])

    // Center map on selected node when coming from agency list OR default to user location
    useEffect(() => {
        if (mapInstance && !hasInitialCentering.current) {
            if (initialLon != null && initialLat != null) {
                mapInstance.flyTo({center: [initialLon, initialLat], zoom: 19, speed: 2.5, essential: true})
                hasInitialCentering.current = true
                setNavData({})
            } else {
                // No initial data, try geolocation
                if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                        (position) => {
                            const userCoords = [position.coords.longitude, position.coords.latitude]
                            mapInstance.flyTo({
                                center: userCoords,
                                zoom: 17,
                                speed: 2.5,
                                essential: true
                            })
                            hasInitialCentering.current = true
                        },
                        (error) => {
                            console.warn("Geolocation failed or denied:", error)
                        },
                        {enableHighAccuracy: true}
                    )
                }
            }
        }
    }, [mapInstance, initialLon, initialLat])

    // Initialize map
    useEffect(() => {
        if (mapInitialized.current || !mapContainer.current) return

        try {
            map.current = new mapboxgl.Map({
                container: mapContainer.current,
                style: 'mapbox://styles/mapbox/streets-v12',
                center: center,
                zoom: zoom
            })

            // Add geolocate control to the map.
            map.current.addControl(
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

            map.current.on('load', () => {
                setMapInstance(map.current)
            })

            mapInitialized.current = true
        } catch (error) {
            console.error('Error initializing map:', error)
        }

        return () => {
            if (map.current) {
                map.current.remove()
                mapInitialized.current = false
            }
        }
    }, [center, zoom])

    // Add moveend event listener to fetch nodes
    useEffect(() => {
        const handleMoveEnd = () => {
            if (mapInstance) {
                const bounds = mapInstance.getBounds()
                fetchMarkers([
                    bounds.getNorthEast(),
                    bounds.getSouthEast(),
                    bounds.getSouthWest(),
                    bounds.getNorthWest()
                ])
            }
        }

        if (mapInstance) {
            mapInstance.on('moveend', handleMoveEnd)
        }

        return () => {
            if (mapInstance) {
                mapInstance.off('moveend', handleMoveEnd)
            }
        }
    }, [mapInstance, fetchMarkers])

    // Render map with nodes and clusters using proper filtering and SVG icons
    useEffect(() => {
        if (!mapInstance || !geojsonData) return

        // Filter geoJsonData based on current checkedAgencies and activeNodeTypes
        const filteredFeatures = geojsonData.features.filter((feature) => {
            const matchesAgency =
                feature.properties.nodeType === "SYSTEM_NODE" ||
                checkedAgencies.includes(feature.properties.agencyAccountId);
            const matchesNodeType = activeNodeTypes.includes(
                feature.properties.nodeType
            );
            return matchesAgency && matchesNodeType;
        });

        const filteredGeoJsonData = {
            type: "FeatureCollection",
            features: filteredFeatures,
        };

        // Update the source data immediately
        if (mapInstance.getSource("nodes")) {
            mapInstance.getSource("nodes").setData(filteredGeoJsonData);
        } else {
            // Add GeoJSON data source for nodes
            mapInstance.addSource("nodes", {
                type: "geojson",
                data: geojsonData,
                cluster: true,
                clusterMaxZoom: 14,
                clusterRadius: 50,
            });

            // Add cluster layers
            mapInstance.addLayer({
                id: "clusters",
                type: "circle",
                source: "nodes",
                filter: ["has", "point_count"],
                paint: {
                    "circle-color": "#51bbd6",
                    "circle-radius": [
                        "step",
                        ["get", "point_count"],
                        15,
                        100,
                        20,
                        750,
                        25,
                    ],
                },
            });

            mapInstance.addLayer({
                id: "cluster-count",
                type: "symbol",
                source: "nodes",
                filter: ["has", "point_count"],
                layout: {
                    "text-field": "{point_count_abbreviated}",
                    "text-font": ["DIN Offc Pro Medium", "Arial Unicode MS Bold"],
                    "text-size": 12,
                },
            });

            // Add unclustered points layer
            mapInstance.addLayer({
                id: "unclustered-point",
                type: "circle",
                source: "nodes",
                filter: [
                    "all",
                    ["!", ["has", "point_count"]],
                    ["!=", ["get", "agencyNodeType"], "PLATFORM"],
                    ["!=", ["get", "agencyNodeType"], "STATION"],
                    ["!=", ["get", "agencyNodeType"], "STOP(AGENCY)"],
                    ["!=", ["get", "nodeType"], "SYSTEM_NODE"],
                ],
                paint: {
                    "circle-color": ["get", "nodeColor"],
                    "circle-radius": 5,
                    "circle-stroke-width": 1,
                    "circle-stroke-color": "#fff",
                },
            });

            // Add connection lines source and layer
            if (!mapInstance.getSource("connection-lines")) {
                mapInstance.addSource("connection-lines", {
                    type: "geojson",
                    data: {
                        type: "FeatureCollection",
                        features: [],
                    },
                });
                mapInstance.addLayer({
                    id: "connection-lines",
                    type: "line",
                    source: "connection-lines",
                    paint: {
                        "line-color": "#888",
                        "line-width": 2,
                        "line-dasharray": [2, 2],
                    },
                });
            }

            // Helper functions to show/hide lines for system nodes
            const showSystemNodeLines = (feature) => {
                const marker = {
                    ...feature.properties,
                    latitude: feature.geometry.coordinates[1],
                    longitude: feature.geometry.coordinates[0],
                };
                if (marker.nodeType === "SYSTEM_NODE") {
                    const allLines = connectionLinesDataRef.current;
                    if (allLines) {
                        const filteredLines = allLines.features.filter(
                            (line) =>
                                line.properties.parentSystemNodeId === marker.systemNodeId
                        );
                        const filteredLinesData = {
                            type: "FeatureCollection",
                            features: filteredLines,
                        };
                        mapInstance
                            .getSource("connection-lines")
                            .setData(filteredLinesData);
                    }
                }
            };

            const hideSystemNodeLines = () => {
                mapInstance.getSource("connection-lines").setData({
                    type: "FeatureCollection",
                    features: [],
                });
            };

            // Load icons dynamically and add layers for each node type
            const allAgencies = Object.keys(agencies);
            const allNodeTypes = [
                "PLATFORM",
                "STATION",
                "STOP(AGENCY)",
                "STOP(AZ3)",
                "SYSTEM_NODE",
            ];

            Promise.all(
                allNodeTypes
                    .map((nodeType) => {
                        if (nodeType === "SYSTEM_NODE") {
                            return loadAgencyNodeIcon("", nodeType)
                                .then((img) => {
                                    const imageName = `${nodeType}-icon`;
                                    if (!mapInstance.hasImage(imageName)) {
                                        mapInstance.addImage(imageName, img);
                                    }
                                    return {imageName, nodeType};
                                })
                                .catch((err) => {
                                    console.error(`Failed to load icon for ${nodeType}:`, err);
                                });
                        } else if (nodeType === "STOP(AZ3)") {
                            return loadAgencyNodeIcon("AZ", nodeType, agencies["AZ"])
                                .then((img) => {
                                    const imageName = `AZ_${nodeType}-icon`;
                                    if (!mapInstance.hasImage(imageName)) {
                                        mapInstance.addImage(imageName, img);
                                    }
                                    return {imageName, nodeType, agency: "AZ"};
                                })
                                .catch((err) => {
                                    console.error(
                                        `Failed to load icon for AZ - ${nodeType}:`,
                                        err
                                    );
                                });
                        } else {
                            return allAgencies
                                .filter((agency) => agency !== "AZ")
                                .map((agency) =>
                                    loadAgencyNodeIcon(agency, nodeType, agencies[agency])
                                        .then((img) => {
                                            const imageName = `${agency}_${nodeType}-icon`;
                                            if (!mapInstance.hasImage(imageName)) {
                                                mapInstance.addImage(imageName, img);
                                            }
                                            return {imageName, nodeType, agency};
                                        })
                                        .catch((err) => {
                                            console.error(
                                                `Failed to load icon for ${agency} - ${nodeType}:`,
                                                err
                                            );
                                        })
                                );
                        }
                    })
                    .flat()
            ).then((results) => {
                const layerConfigs = {};
                results.forEach(({imageName, nodeType, agency}) => {
                    if (!imageName || !nodeType) return;
                    const layerId = agency
                        ? `${nodeType.toLowerCase()}-${agency}-icons`
                        : `${nodeType.toLowerCase()}-system-icons`;
                    if (!layerConfigs[layerId]) {
                        layerConfigs[layerId] = {
                            id: layerId,
                            type: "symbol",
                            source: "nodes",
                            filter: agency
                                ? [
                                    "all",
                                    ["==", ["get", "nodeType"], nodeType],
                                    ["==", ["get", "agencyAccountId"], agency],
                                ]
                                : ["==", ["get", "nodeType"], nodeType],
                            layout: {
                                "icon-image": imageName,
                                "icon-size": 1.0,
                                "icon-allow-overlap": true,
                            },
                        };
                    }
                });

                // Add layers and attach events
                Object.values(layerConfigs).forEach((layerConfig) => {
                    if (!mapInstance.getLayer(layerConfig.id)) {
                        mapInstance.addLayer(layerConfig);
                        // Attach click event for popups
                        mapInstance.on("click", layerConfig.id, (e) => {
                            const features = mapInstance.queryRenderedFeatures(e.point, {
                                layers: [layerConfig.id],
                            });
                            if (features.length) {
                                const feature = features[0];
                                const marker = {
                                    ...feature.properties,
                                    latitude: feature.geometry.coordinates[1],
                                    longitude: feature.geometry.coordinates[0],
                                };

                                console.log('Marker object:', marker);
                                console.log('Marker latitude:', marker.latitude, 'type:', typeof marker.latitude);
                                console.log('Marker longitude:', marker.longitude, 'type:', typeof marker.longitude);

                                const popupContent = document.createElement('div');
                                popupContent.className = 'popup-content';

                                const distanceButtonText = startNodeRef.current ? 'Distance to here' : 'Distance from here';
                                const mergeButtonText = mergeStartNodeRef.current ? 'Merge to' : 'Merge from here';

                                // Service status logic
                                const getServiceButtonText = (isOutOfService) => {
                                    switch (isOutOfService) {
                                        case 0:
                                            return 'Restore Service';
                                        case 1:
                                            return 'Set Out of Service';
                                        case 2:
                                            return 'Restore Service';
                                        default:
                                            return 'Set Out of Service';
                                    }
                                };

                                const isServiceButtonEnabled = (isOutOfService) => {
                                    return isOutOfService !== undefined && isOutOfService !== null;
                                };

                                const getServiceIndicator = (isOutOfService) => {
                                    if (isOutOfService === 0) {
                                        return '<div class="service-indicator out-of-service">🔴 Currently Out of Service</div>';
                                    }
                                    return '';
                                };

                                if (marker.nodeType === 'SYSTEM_NODE') {
                                    const serviceButtonText = getServiceButtonText(marker.isOutOfService);
                                    const serviceIndicator = getServiceIndicator(marker.isOutOfService);
                                    const serviceButtonDisabled = !isServiceButtonEnabled(marker.isOutOfService) ? 'disabled' : '';

                                    popupContent.innerHTML = `
                    <div class="popup-header">
                      ${serviceIndicator}
                      <strong>System Node ID:</strong> ${marker.systemNodeId}
                    </div>
                    <div class="popup-footer">
                      <button class="popup-button distance-button">${distanceButtonText}</button>
                      <button class="popup-button merge-button">${mergeButtonText}</button>
                    </div>
                    <button ${serviceButtonDisabled} class="popup-button service-button" data-service-action="${marker.isOutOfService === 1 ? 'set-out-of-service' : 'restore-service'
                                    }">
                      ${serviceButtonText}
                    </button>
                  `;
                                } else {
                                    popupContent.innerHTML = `
                    <div class="popup-header">
                      <strong>AZ3 Node ID:</strong> ${marker.id}
                    </div>
                    <div class="popup-body">
                      <p><strong>Agency Node ID:</strong> ${marker.agencyNodeId}</p>
                      <p><strong>Agency Account:</strong> ${marker.agencyAccountId}</p>
                      <p><strong>Node name:</strong> ${marker.agencyNodeName ?? ''}</p>
                      <p><strong>Description:</strong> ${marker.description ?? ''}</p>
                      <p>${marker.latitude ?? ''},${marker.longitude ?? ''}</p>
                     
                    </div>
                    <div class="popup-footer">
                      ${marker.agencyNodeType === 'STOP(AZ3)' ? "<button class='popup-button delete-button'>Delete</button>" : ''}
                    </div>
                    <button class="popup-button detach-button">Detach from system node</button>
                    <div class="popup-footer">
                      <button class="popup-button distance-button">${distanceButtonText}</button>
                      <button class="popup-button trip-list-button">See Agency Trips</button>
                    </div>
                  `;
                                }

                                const popup = new mapboxgl.Popup({
                                    offset: 25,
                                    closeButton: false,
                                })
                                    .setLngLat(feature.geometry.coordinates)
                                    .setDOMContent(popupContent)
                                    .addTo(mapInstance);

                                // Distance button event listener
                                popupContent.querySelector('.distance-button')?.addEventListener('click', () => {
                                    if (startNodeRef.current) {
                                        handleDistanceTo(marker);
                                        setStartNode(null);
                                    } else {
                                        handleDistanceFromHere(marker);
                                    }
                                    popup.remove();
                                });

                                // Merge button event listener
                                popupContent.querySelector('.merge-button')?.addEventListener('click', () => {
                                    if (mergeStartNodeRef.current) {
                                        handleMergeTo(marker);
                                        setMergeStartNode(null);
                                    } else {
                                        handleMergeFromHere(marker);
                                    }
                                    popup.remove();
                                });

                                // Service button event listener
                                popupContent.querySelector('.service-button')?.addEventListener('click', () => {
                                    if (marker.isOutOfService === 1) {
                                        openServiceModal(marker.systemNodeId);
                                    } else {
                                        handleRestoreService(marker.systemNodeId);
                                    }
                                    popup.remove();
                                });

                                // Trip list button event listener (new tab so map stays open)
                                popupContent.querySelector('.trip-list-button')?.addEventListener('click', () => {
                                    const tripsUrl = `/tripsTable?${new URLSearchParams({
                                        agencyNodeId: String(marker.id),
                                    }).toString()}`;
                                    window.open(tripsUrl, "_blank", "noopener,noreferrer");
                                    popup.remove();
                                });

                                // Detach button event listener
                                popupContent.querySelector('.detach-button')?.addEventListener('click', () => {
                                    detachAgencyNode(marker.id);
                                    popup.remove();
                                });

                                // Delete button event listener
                                popupContent.querySelector('.delete-button')?.addEventListener('click', () => {
                                    deleteMarker(marker.id);
                                    popup.remove();
                                });
                            }
                        });

                        // Add hover events for system nodes to show connection lines
                        if (layerConfig.id.includes('system-icons')) {
                            mapInstance.on("mouseenter", layerConfig.id, (e) => {
                                mapInstance.getCanvas().style.cursor = "pointer";
                                const features = mapInstance.queryRenderedFeatures(e.point, {
                                    layers: [layerConfig.id],
                                });
                                if (features.length) {
                                    showSystemNodeLines(features[0]);
                                }
                            });
                            mapInstance.on("mouseleave", layerConfig.id, () => {
                                mapInstance.getCanvas().style.cursor = "";
                                hideSystemNodeLines();
                            });
                        }
                    }
                });
            });

            // Handle cluster click
            mapInstance.on("click", "clusters", (e) => {
                const features = mapInstance.queryRenderedFeatures(e.point, {
                    layers: ["clusters"],
                });
                const clusterId = features[0].properties.cluster_id;
                mapInstance
                    .getSource("nodes")
                    .getClusterExpansionZoom(clusterId, (err, zoom) => {
                        if (err) return;
                        mapInstance.easeTo({
                            center: features[0].geometry.coordinates,
                            zoom,
                        });
                    });
            });

            // Click event for unclustered points
            mapInstance.on("click", "unclustered-point", (e) => {
                const features = mapInstance.queryRenderedFeatures(e.point, {
                    layers: ["unclustered-point"],
                });
                if (features.length) {
                    const feature = features[0];
                    new mapboxgl.Popup()
                        .setLngLat(feature.geometry.coordinates)
                        .setHTML(`
              <div style="padding: 10px;">
                <h3>${feature.properties.nodeName || 'Unknown'}</h3>
                <p><strong>Type:</strong> ${feature.properties.nodeType}</p>
                <p><strong>ID:</strong> ${feature.properties.id}</p>
              </div>
            `)
                        .addTo(mapInstance);
                }
            });

            // Change cursor on hover
            mapInstance.on("mouseenter", "clusters", () => {
                mapInstance.getCanvas().style.cursor = "pointer";
            });
            mapInstance.on("mouseleave", "clusters", () => {
                mapInstance.getCanvas().style.cursor = "";
            });
            mapInstance.on("mouseenter", "unclustered-point", () => {
                mapInstance.getCanvas().style.cursor = "pointer";
            });
            mapInstance.on("mouseleave", "unclustered-point", () => {
                mapInstance.getCanvas().style.cursor = "";
            });

            // Right-click event to add a new node
            mapInstance.on("contextmenu", (e) => {
                e.preventDefault();
                handleMapRightClick(e);
            });
        }
    }, [
        mapInstance,
        geojsonData,
        activeNodeTypes,
        checkedAgencies,
        agencies,
        handleMapRightClick,
    ]);

    // Search for a node by AZ3 Node ID (PK) and fly to it
    const handleNodeSearch = useCallback(async (value) => {
        const trimmed = (value ?? searchNodeId)?.trim()
        if (!trimmed || !mapInstance) return

        const numericId = parseInt(trimmed, 10)
        if (isNaN(numericId)) {
            messageApi.warning('Please enter a valid numeric AZ3 Node ID.')
            return
        }

        setIsSearching(true)
        try {
            const response = await axios.get(`/api/node/agency`, {
                params: {pageNumber: 1, idToSearch: numericId, searchMode: 0}
            })
            const nodes = response.data?.nodes || []
            if (nodes.length === 0) {
                messageApi.warning(`No node found for AZ3 Node ID: ${numericId}`)
                return
            }

            const node = nodes[0]
            const lng = parseFloat(node.longitude)
            const lat = parseFloat(node.latitude)

            if (isNaN(lng) || isNaN(lat)) {
                messageApi.error('Node has invalid coordinates.')
                return
            }

            // Show only this node's agency and node type
            setCheckedAgencies([node.agencyAccountId])
            setActiveNodeTypes([node.agencyNodeType])

            // Fly to the node — the existing marker popup will appear on click as normal
            mapInstance.flyTo({center: [lng, lat], zoom: 19, speed: 2.5, essential: true})
        } catch (error) {
            console.error('Error searching for node:', error)
            messageApi.error('Failed to search for node. Please try again.')
        } finally {
            setIsSearching(false)
        }
    }, [searchNodeId, mapInstance, messageApi])

    return (
        <div className="map-display-container">
            <div
                className="counts-display"
                style={{
                    cursor: isDragging ? "grabbing" : "grab",
                    transform: `translate(${position.x}px, ${position.y}px)`,
                    userSelect: "none"
                }}
                onMouseDown={handleMouseDown}
            >
                <Collapse accordion>
                    <Panel header="Show Agencies" key="1" showArrow={true}>
                        <DynamicMapKey
                            checkedAgencies={checkedAgencies}
                            setCheckedAgencies={setCheckedAgencies}
                            data={agencies}
                        />
                    </Panel>
                    <Panel header="Show Node Types" key="2" showArrow={true}>
                        <DynamicNodesTable
                            activeNodeTypes={activeNodeTypes}
                            setActiveNodeTypes={setActiveNodeTypes}
                            showHubNodes={showHubNodes}
                            setShowHubNodes={setShowHubNodes}
                        />
                    </Panel>
                </Collapse>
                <p className="font-normal font-sans text-gray-400 text-xs">
                    *Nodes are displayed based on map viewport
                </p>
                <p className="font-normal font-sans text-gray-400 text-xs">
                    *Press right click on map to add a new AZ3 Agency Node
                </p>
                <div className="node-search-box">
                    <Input
                        placeholder="Go to AZ3 Node ID…"
                        prefix={<SearchOutlined style={{color: '#bfbfbf'}}/>}
                        onChange={(e) => setSearchNodeId(e.target.value)}
                        value={searchNodeId}
                        disabled={!mapInstance}
                        allowClear
                        size="middle"
                        onPressEnter={() => handleNodeSearch()}
                        className="node-search-input"
                    />
                    <Button
                        type="primary"
                        className="node-search-btn"
                        onClick={() => handleNodeSearch()}
                        loading={isSearching}
                        disabled={!mapInstance || !searchNodeId.trim()}
                    >
                        Go
                    </Button>
                </div>
            </div>
            <div ref={mapContainer} className="map-container"/>

            {/* Add Agency Node Modal */}
            {isAddNodeModalVisible && (
                <AddAgencyNodeModal
                    isVisible={isAddNodeModalVisible}
                    onOk={handleAddNodeModalOk}
                    onCancel={handleAddNodeModalCancel}
                    coordinates={newNodeCoordinates}
                />
            )}
        </div>
    )
}

export default NodesMap
