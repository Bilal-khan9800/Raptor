import React, {useCallback, useEffect, useRef, useState} from 'react'
import MapboxGL from 'mapbox-gl'
import {Checkbox, Modal} from 'antd'
import axios from '../../utils/axios'
import io from 'socket.io-client'
import dayjs from 'dayjs'

// Set Mapbox access token
if (import.meta.env.VITE_MAPBOX_TOKEN) {
    MapboxGL.accessToken = import.meta.env.VITE_MAPBOX_TOKEN
}

export default function ShapePointsMapModal({
                                                isVisible,
                                                onClose,
                                                shapeId,
                                                tripId,
                                                currentTrip
                                            }) {
    const mapContainer = useRef(null)
    const mapInstance = useRef(null)
    const intervalRef = useRef(null)
    const socketRef = useRef(null)
    const updateIntervalRef = useRef(null)
    const markersRef = useRef([])
    const popupsRef = useRef({}) // Store popups by rank for easy updating
    const updatedTripDataRef = useRef(null) // Store updated trip data in a ref instead of state

    const [shapePoints, setShapePoints] = useState([])
    const [tripNodes, setTripNodes] = useState([])
    const [showSystemNodes, setShowSystemNodes] = useState(false)
    const [showAgencyNodes, setShowAgencyNodes] = useState(false)
    const previousTripIdRef = useRef(tripId)

    // Get time zone from currentTrip prop
    const timeZone =
        currentTrip?.route?.routeAccount?.timeZone ?? 'America/Los_Angeles'


    const cleanupMap = useCallback(map => {
        if (intervalRef.current) {
            clearInterval(intervalRef.current)
            intervalRef.current = null
        }

        markersRef.current.forEach(marker => marker.remove())
        markersRef.current = []
        popupsRef.current = {} // Clear popup references

        const layersToRemove = ['shape-line']
        layersToRemove.forEach(layerId => {
            if (map && map.getLayer && map.getLayer(layerId)) {
                map.removeLayer(layerId)
            }
        })

        const sourcesToRemove = ['shape-line']
        sourcesToRemove.forEach(sourceId => {
            if (map && map.getSource && map.getSource(sourceId)) {
                map.removeSource(sourceId)
            }
        })
    }, [])

    // Reset states when trip changes
    useEffect(() => {
        if (tripId !== previousTripIdRef.current) {
            setShowSystemNodes(false)
            setShowAgencyNodes(false)
            updatedTripDataRef.current = null
            previousTripIdRef.current = tripId
        }
    }, [tripId])

    // Set up real-time updates when modal is visible
    useEffect(() => {
        let socket
        let intervalId

        const cleanup = () => {
            if (intervalId) {
                clearInterval(intervalId)
            }
            if (socket) {
                socket.disconnect()
            }
        }

        // Only setup if modal is visible and we have a valid currentTrip
        if (isVisible && currentTrip && currentTrip.route) {
            socket = io(import.meta.env.VITE_PUBLIC_URL_WEB_SOCKET || 'http://localhost:4000', {
                withCredentials: true
            })
            socketRef.current = socket

            // Function to emit update request
            const emitUpdateEvent = () => {
                const updateData = {
                    agency: currentTrip.route.routeAccount.agencyAccountId,
                    routeId: currentTrip.route.routeId,
                    tripId: currentTrip.tripId
                }
                socket.emit('tripRealTimeUpdate', JSON.stringify(updateData))
            }

            // Initial emission
            emitUpdateEvent()

            // Set up interval (every 2 minutes)
            intervalId = setInterval(emitUpdateEvent, 120000)
            updateIntervalRef.current = intervalId

            // Listen for updates
            socket.on('updatedTrip', data => {
                const parsedData = JSON.parse(data)
                if (parsedData.updatedData) {
                    // Parse string data if needed
                    const tripData =
                        typeof parsedData.updatedData === 'string'
                            ? JSON.parse(parsedData.updatedData)
                            : parsedData.updatedData

                    // Store in ref instead of state to avoid re-renders
                    updatedTripDataRef.current = tripData

                    // Update popups directly without re-rendering the map
                    updatePopups(tripData)
                }
            })
        }

        return cleanup
    }, [isVisible, currentTrip])

    // Memoize convertToTimeZone to prevent recreation
    const convertToTimeZoneMemo = useCallback((posixTime, timeZone) => {
        if (!posixTime || !timeZone) return null
        const timestamp =
            typeof posixTime === 'object' ? posixTime.low || posixTime : posixTime

        return dayjs.unix(timestamp).tz(timeZone).format('HH:mm:ss')
    }, [])

    // Update popups with real-time data without re-rendering the entire map
    const updatePopups = useCallback(
        updatedData => {
            if (!updatedData) return

            Object.values(popupsRef.current).forEach(popup => {
                const nodeData = popup.nodeData
                if (!nodeData) return

                // Determine key based on sequence type and node type
                const useNodeId = updatedData.hasSequence === false && nodeData.agencyNode
                const key = useNodeId
                    ? nodeData.agencyNode?.agencyNodeId
                    : String(nodeData.rank)

                const update = updatedData[key]

                try {
                    const content = popup.getElement()
                    if (!content) return

                    // Update arrival time
                    if (update?.arrival?.time?.low) {
                        const updatedTime = convertToTimeZoneMemo({low: update.arrival.time.low}, timeZone)
                        const arrivalSpan = content.querySelector('.real-time-arrival')
                        if (arrivalSpan && updatedTime) {
                            arrivalSpan.textContent = updatedTime
                            arrivalSpan.style.display = 'inline'
                        }
                    }

                    // Update departure time
                    if (update?.departure?.time?.low) {
                        const updatedTime = convertToTimeZoneMemo({low: update.departure.time.low}, timeZone)
                        const departureSpan = content.querySelector('.real-time-departure')
                        if (departureSpan && updatedTime) {
                            departureSpan.textContent = updatedTime
                            departureSpan.style.display = 'inline'
                        }
                    }
                } catch (e) {
                    // Popup not in DOM yet
                }
            })
        },
        [timeZone, convertToTimeZoneMemo]
    )

    // Memoized popup open listener to prevent recreation
    const addPopupOpenListener = useCallback(popup => {
        popup.on('open', () => {
            const nodeData = popup.nodeData
            if (!nodeData) return

            const updatedData = updatedTripDataRef.current
            if (!updatedData) return

            // Determine key based on sequence type and node type
            const useNodeId = updatedData.hasSequence === false && nodeData.agencyNode
            const key = useNodeId
                ? nodeData.agencyNode?.agencyNodeId
                : String(nodeData.rank)

            const update = updatedData[key]
            const content = popup.getElement()
            if (!content) return

            // Update arrival time
            if (update?.arrival?.time?.low) {
                const updatedTime = convertToTimeZoneMemo({low: update.arrival.time.low}, timeZone)
                const arrivalSpan = content.querySelector('.real-time-arrival')
                if (arrivalSpan && updatedTime) {
                    arrivalSpan.textContent = updatedTime
                    arrivalSpan.style.display = 'inline'
                }
            }

            // Update departure time
            if (update?.departure?.time?.low) {
                const updatedTime = convertToTimeZoneMemo({low: update.departure.time.low}, timeZone)
                const departureSpan = content.querySelector('.real-time-departure')
                if (departureSpan && updatedTime) {
                    departureSpan.textContent = updatedTime
                    departureSpan.style.display = 'inline'
                }
            }
        })
    }, [timeZone, convertToTimeZoneMemo])


    // Fetch shapePoints
    useEffect(() => {
        if (!shapeId || !isVisible) return

        let isMounted = true

        const loadShapePoints = async () => {
            try {
                const response = await axios.get(
                    `/api/shapepoints`,
                    {
                        params: {shapeId}
                    }
                )
                if (isMounted) {
                    setShapePoints(response.data?.shapePoints || [])
                }
            } catch (error) {
                if (isMounted) {
                    console.error('Error fetching shape points:', error)
                }
            }
        }

        loadShapePoints()

        return () => {
            isMounted = false
        }
    }, [shapeId, isVisible])

    // Fetch trip nodes
    useEffect(() => {
        if (!tripId || !isVisible) return

        let isMounted = true

        const loadTripNodes = async () => {
            try {
                const response = await axios.get(
                    `/api/tripnode`,
                    {
                        params: {tripId, showSystemNodes, showAgencyNodes}
                    }
                )
                if (isMounted) {
                    setTripNodes(response.data?.tripNodes || [])
                }
            } catch (error) {
                if (isMounted) {
                    console.error('Error fetching trip nodes:', error)
                }
            }
        }

        loadTripNodes()

        return () => {
            isMounted = false
        }
    }, [tripId, showSystemNodes, showAgencyNodes, isVisible])

    // Render map with both shape points and trip nodes
    useEffect(() => {
        if (
            !mapContainer.current ||
            (!shapePoints.length && !tripNodes.length) ||
            !isVisible
        )
            return

        // Default California coordinates
        const californiaCenter = [-112.074, 33.4484]

        // Create map instance if not created (optimized for performance)
        if (!mapInstance.current) {
            mapInstance.current = new MapboxGL.Map({
                container: mapContainer.current,
                style: 'mapbox://styles/mapbox/streets-v12',
                center: californiaCenter,
                zoom: 10,
                // Performance optimizations
                renderWorldCopies: false,
                maxZoom: 18,
                minZoom: 1,
                antialias: false,
                preserveDrawingBuffer: false,
                // Disable transitions for faster rendering
                transition: {
                    duration: 0,
                    delay: 0
                }
            })
            mapInstance.current.addControl(new MapboxGL.NavigationControl())
        }

        const map = mapInstance.current

        // Pre-create SVG templates for better performance
        const createCustomMarkerSVG = (() => {
            const svgNamespace = 'http://www.w3.org/2000/svg'
            const svgCache = new Map()

            return type => {
                const cacheKey = `${type?.shape}-${JSON.stringify(type.attributes)}`

                if (svgCache.has(cacheKey)) {
                    return svgCache.get(cacheKey).cloneNode(true)
                }

                const svg = document.createElementNS(svgNamespace, 'svg')
                svg.setAttribute('width', '15')
                svg.setAttribute('height', '15')
                svg.setAttribute('viewBox', '0 0 30 30')

                const shape = document.createElementNS(svgNamespace, type?.shape)
                Object.entries(type.attributes).forEach(([key, value]) => {
                    shape.setAttribute(key, value)
                })

                svg.appendChild(shape)
                svgCache.set(cacheKey, svg.cloneNode(true))
                return svg
            }
        })()

        const formatTime = time => {
            if (!time) return 'N/A'
            const [hours, minutes, seconds] = time.split(':').map(Number)
            const period = hours >= 12 ? 'PM' : 'AM'
            const formattedHours = hours % 12 || 12
            return `${formattedHours}:${String(minutes).padStart(2, '0')} ${period}`
        }

        // Memoized popup content creation for better performance
        const createPopupContent = (() => {
            const popupCache = new Map()

            return (node, isSystemNode) => {
                const cacheKey = `${node.rank}-${isSystemNode}-${node.arrivalTime}-${node.departureTime}`

                if (popupCache.has(cacheKey)) {
                    return popupCache.get(cacheKey)
                }

                const arrivalTime = node.arrivalTime ? formatTime(node.arrivalTime) : 'N/A'
                const departureTime = node.departureTime ? formatTime(node.departureTime) : 'N/A'
                const rank = node.rank

                // Get real-time updates if available
                const updatedData = updatedTripDataRef.current
                const rankKey = String(rank)
                const update = updatedData && updatedData[rankKey]

                let content
                if (isSystemNode) {
                    const realTimeArrival = update?.arrival?.time ? convertToTimeZoneMemo(update.arrival.time, timeZone) : ''
                    const realTimeDeparture = update?.departure?.time ? convertToTimeZoneMemo(update.departure.time, timeZone) : ''

                    content = `<div style="background-color: white; padding: 8px; border-radius: 5px; width: 200px;">
            <div style="margin-bottom: 4px;"><strong style="font-weight: bold;">Node Type:</strong> System Node</div>
            <div style="margin-bottom: 4px;"><strong>Arrival Time:</strong> ${arrivalTime}
              <span class="real-time-arrival" style="color: red; font-size: 10px; margin-left: 5px; display: ${update?.arrival?.time ? 'inline' : 'none'}">${realTimeArrival}</span>
            </div>
            <div style="margin-bottom: 4px;"><strong>Departure Time:</strong> ${departureTime}
              <span class="real-time-departure" style="color: red; font-size: 10px; margin-left: 5px; display: ${update?.departure?.time ? 'inline' : 'none'}">${realTimeDeparture}</span>
            </div>
            <div><strong>Rank:</strong> ${rank}</div>
          </div>`
                } else {
                    const agencyNodeName = node.agencyNode.agencyNodeName || 'N/A'
                    const agencyNodeType = node.agencyNode.agencyNodeType || 'N/A'
                    const agencyAccountId = node.agencyNode.agencyAccountId || 'N/A'
                    const realTimeArrival = update?.arrival?.time ? convertToTimeZoneMemo(update.arrival.time, timeZone) : ''
                    const realTimeDeparture = update?.departure?.time ? convertToTimeZoneMemo(update.departure.time, timeZone) : ''

                    content = `<div style="background-color: white; padding: 8px; border-radius: 5px; width: 200px;">
            <div style="margin-bottom: 4px;"><strong style="font-weight: bold;">Node Type:</strong> Agency Node</div>
            <div style="margin-bottom: 4px;"><strong>Arrival Time:</strong> ${arrivalTime}
              <span class="real-time-arrival" style="color: red; font-size: 10px; margin-left: 5px; display: ${update?.arrival?.time ? 'inline' : 'none'}">${realTimeArrival}</span>
            </div>
            <div style="margin-bottom: 4px;"><strong>Departure Time:</strong> ${departureTime}
              <span class="real-time-departure" style="color: red; font-size: 10px; margin-left: 5px; display: ${update?.departure?.time ? 'inline' : 'none'}">${realTimeDeparture}</span>
            </div>
            <div style="margin-bottom: 4px;"><strong>Rank:</strong> ${rank}</div>
            <div style="margin-bottom: 4px;"><strong>Agency Name:</strong> ${agencyNodeName}</div>
            <div style="margin-bottom: 4px;"><strong>Agency Type:</strong> ${agencyNodeType}</div>
            <div><strong>Agency Account:</strong> ${agencyAccountId}</div>
          </div>`
                }

                popupCache.set(cacheKey, content)
                return content
            }
        })()

        const onMapLoad = () => {
            // Cleanup any previous layers/sources/markers
            cleanupMap(map)

            let currentBounds = new MapboxGL.LngLatBounds()

            // Pre-calculate all coordinates and batch marker creation
            const markersToAdd = []
            const coordsToExtend = []

            // Process system nodes
            if (showSystemNodes) {
                tripNodes.forEach(node => {
                    if (
                        node.systemNode &&
                        node.systemNode.longitude &&
                        node.systemNode.latitude
                    ) {
                        const coord = [node.systemNode.longitude, node.systemNode.latitude]
                        coordsToExtend.push(coord)

                        const svgElement = createCustomMarkerSVG({
                            shape: 'polygon',
                            attributes: {
                                points: '15,0 30,15 15,30 0,15',
                                fill: 'black'
                            }
                        })

                        const popupSystem = new MapboxGL.Popup().setHTML(
                            createPopupContent(node, true)
                        )
                        popupSystem.nodeData = node
                        addPopupOpenListener(popupSystem)

                        markersToAdd.push({
                            element: svgElement,
                            coord: coord,
                            popup: popupSystem,
                            rank: node.rank
                        })
                    }
                })
            }

            // Process agency nodes
            if (showAgencyNodes) {
                tripNodes.forEach(node => {
                    if (
                        node.agencyNode &&
                        node.agencyNode.longitude &&
                        node.agencyNode.latitude
                    ) {
                        const coord = [node.agencyNode.longitude, node.agencyNode.latitude]
                        coordsToExtend.push(coord)

                        let shapeConfig = {}

                        switch (node?.agencyNode?.agencyNodeType) {
                            case 'STATION':
                                shapeConfig = {
                                    shape: 'polygon',
                                    attributes: {
                                        points: '15,1 26,9 21,23 9,23 4,9',
                                        fill: '#f06c0a'
                                    }
                                }
                                break
                            case 'PLATFORM':
                                shapeConfig = {
                                    shape: 'polygon',
                                    attributes: {
                                        points: '12,0 25,25 0,25',
                                        fill: '#f06c0a'
                                    }
                                }
                                break
                            case 'STOP(AGENCY)':
                                shapeConfig = {
                                    shape: 'circle',
                                    attributes: {
                                        cx: '10',
                                        cy: '10',
                                        r: '10',
                                        fill: '#f06c0a'
                                    }
                                }
                                break
                            case 'STOP(AZ3)':
                                shapeConfig = {
                                    shape: 'rect',
                                    attributes: {
                                        x: '0',
                                        y: '0',
                                        width: '15',
                                        height: '15',
                                        fill: '#f06c0a'
                                    }
                                }
                                break
                            default:
                                shapeConfig = {
                                    shape: 'circle',
                                    attributes: {
                                        cx: '10',
                                        cy: '10',
                                        r: '10',
                                        fill: 'red'
                                    }
                                }
                                break
                        }

                        const svgElement = createCustomMarkerSVG(shapeConfig)
                        const popupAgency = new MapboxGL.Popup().setHTML(
                            createPopupContent(node, false)
                        )
                        popupAgency.nodeData = node
                        addPopupOpenListener(popupAgency)

                        markersToAdd.push({
                            element: svgElement,
                            coord: coord,
                            popup: popupAgency,
                            rank: node.rank
                        })
                    }
                })
            }

            // Batch extend bounds
            coordsToExtend.forEach(coord => currentBounds.extend(coord))

            // Batch add markers to map
            markersToAdd.forEach(({element, coord, popup, rank}) => {
                const marker = new MapboxGL.Marker({element})
                    .setLngLat(coord)
                    .setPopup(popup)
                    .addTo(map)

                markersRef.current.push(marker)

                // Store popup reference by rank for easy updating
                if (rank) {
                    popupsRef.current[rank] = popup
                }
            })

            // Add shape points line if available
            if (shapePoints.length > 0) {
                const initialCoord = [shapePoints[0].longitude, shapePoints[0].latitude]
                const finalCoord = [
                    shapePoints[shapePoints.length - 1].longitude,
                    shapePoints[shapePoints.length - 1].latitude
                ]

                // Pre-calculate all coordinates for the line
                const lineCoordinates = shapePoints.map(point => [point.longitude, point.latitude])

                // Add start and end markers
                const startMarker = new MapboxGL.Marker({
                    scale: 0.7
                })
                    .setLngLat(initialCoord)
                    .setPopup(
                        new MapboxGL.Popup().setHTML(
                            '<div style="background-color: white; padding: 5px; border-radius: 5px; text-align: center; width: 50px;"><h3 style="margin: 0;">Start</h3></div>'
                        )
                    )
                    .addTo(map)
                markersRef.current.push(startMarker)

                const endMarker = new MapboxGL.Marker({
                    scale: 0.7,
                    color: 'red'
                })
                    .setLngLat(finalCoord)
                    .setPopup(
                        new MapboxGL.Popup().setHTML(
                            '<div style="background-color: white; padding: 5px; border-radius: 5px; text-align: center; width: 50px;"><h3 style="margin: 0;">End</h3></div>'
                        )
                    )
                    .addTo(map)
                markersRef.current.push(endMarker)

                // Extend bounds with all shape points at once
                lineCoordinates.forEach(coord => currentBounds.extend(coord))

                // Add line source and layer with complete coordinates
                map.addSource('shape-line', {
                    type: 'geojson',
                    data: {
                        type: 'Feature',
                        geometry: {
                            type: 'LineString',
                            coordinates: lineCoordinates
                        }
                    }
                })
                map.addLayer({
                    id: 'shape-line',
                    type: 'line',
                    source: 'shape-line',
                    paint: {
                        'line-color': '#007CBF',
                        'line-width': 7
                    }
                })
            }

            // Fit bounds if we have any markers
            if (!currentBounds.isEmpty()) {
                map.fitBounds(currentBounds, {padding: 50, maxZoom: 12})
            }

            map.resize()
        }

        if (map.isStyleLoaded()) {
            onMapLoad()
        } else {
            map.once('load', onMapLoad)
        }

        return () => {
            if (map && map.off) {
                map.off('load', onMapLoad)
            }
            cleanupMap(map)
        }
    }, [
        shapePoints,
        tripNodes,
        isVisible,
        showSystemNodes,
        showAgencyNodes,
        timeZone,
        cleanupMap
    ]) // Notice: updatedTripData is NOT in this dependency array

    // Memoized event handlers to prevent recreation
    const handleSystemNodesChange = useCallback(e => {
        setShowSystemNodes(e.target.checked)
    }, [])

    const handleAgencyNodesChange = useCallback(e => {
        setShowAgencyNodes(e.target.checked)
    }, [])

    // Reset checkboxes when the modal opens with a new trip
    useEffect(() => {
        if (tripId && isVisible) {
            setShowSystemNodes(false)
            setShowAgencyNodes(false)
        }
    }, [tripId, isVisible])

    // Cleanup when modal closes
    useEffect(() => {
        if (!isVisible) {
            setShapePoints([])
            setTripNodes([])
            setShowSystemNodes(false)
            setShowAgencyNodes(false)
            updatedTripDataRef.current = null

            // Clean up socket and intervals
            if (socketRef.current) {
                socketRef.current.disconnect()
                socketRef.current = null
            }

            if (updateIntervalRef.current) {
                clearInterval(updateIntervalRef.current)
                updateIntervalRef.current = null
            }

            if (mapInstance.current) {
                cleanupMap(mapInstance.current)
            }

            // Clear popup references
            popupsRef.current = {}
        }
    }, [isVisible, cleanupMap])

    return (
        <Modal
            title='Shape Points and Trip Nodes Map'
            open={isVisible}
            onCancel={onClose}
            footer={null}
            width={800}
            style={{top: 20}}
            bodyStyle={{padding: '16px'}}
        >
            <div style={{
                display: 'flex',
                gap: '24px',
                alignItems: 'center',
                marginBottom: '16px',
                position: 'relative',
                zIndex: 2
            }}>
                <Checkbox
                    checked={showSystemNodes}
                    onChange={handleSystemNodesChange}
                >
                    Show System Nodes
                </Checkbox>
                <Checkbox checked={showAgencyNodes} onChange={handleAgencyNodesChange}>
                    Show Agency Nodes
                </Checkbox>
            </div>

            <div
                ref={mapContainer}
                style={{height: '500px', width: '100%', backgroundColor: '#f0f0f0', position: 'relative', zIndex: 1}}
                className='shape-map-container'
            ></div>
        </Modal>
    )
}
