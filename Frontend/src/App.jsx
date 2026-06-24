import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import 'mapbox-gl/dist/mapbox-gl.css';

// ----- Tokens / endpoints -------------------------------------------------- //
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;
if (!MAPBOX_TOKEN) {
    console.error("Mapbox Token not found. Please set VITE_MAPBOX_TOKEN in your .env file.");
}
mapboxgl.accessToken = MAPBOX_TOKEN;

const API_HOST = (import.meta.env.VITE_RAPTOR_API_URL || 'http://127.0.0.1:5004').replace(/\/$/, '');
const API_BASE = `${API_HOST}/api`;

const loadMapNodesOnMap = async (mapInstance) => {
    if (!mapInstance?.getSource('map-nodes')) return;
    try {
        const [stopsRes, nodesRes, linksRes] = await Promise.all([
            axios.get(`${API_BASE}/all-stops-geojson`),
            axios.get(`${API_BASE}/system-nodes-geojson`),
            axios.get(`${API_BASE}/system-node-links-geojson`),
        ]);

        const agencyFeatures = (stopsRes.data?.features || []).map((feature) => ({
            ...feature,
            properties: {
                ...feature.properties,
                nodeType: 'AGENCY_STOP',
            },
        }));

        const systemFeatures = (nodesRes.data?.features || []).map((feature) => ({
            ...feature,
            properties: {
                ...feature.properties,
                nodeType: 'SYSTEM_NODE',
            },
        }));

        mapInstance.getSource('map-nodes').setData({
            type: 'FeatureCollection',
            features: [...agencyFeatures, ...systemFeatures],
        });

        if (mapInstance.getSource('system-node-links')) {
            mapInstance.getSource('system-node-links').setData(linksRes.data);
        }
    } catch (err) {
        console.error('Failed to load map nodes', err);
    }
};

const ORIGIN_COLOR = '#22c55e';
const DESTINATION_COLOR = '#ef4444';

/** Click a Mapbox cluster bubble to zoom in and expand it. */
const bindClusterClick = (mapInstance, layerId, sourceId) => {
    mapInstance.on('click', layerId, (e) => {
        const feature = e.features?.[0];
        if (!feature) return;
        const clusterId = feature.properties?.cluster_id;
        const source = mapInstance.getSource(sourceId);
        if (clusterId == null || !source?.getClusterExpansionZoom) return;
        source.getClusterExpansionZoom(clusterId, (err, zoom) => {
            if (err) return;
            mapInstance.easeTo({
                center: feature.geometry.coordinates,
                zoom: Math.min(zoom, 16),
                duration: 500,
            });
        });
    });
    mapInstance.on('mouseenter', layerId, () => {
        mapInstance.getCanvas().style.cursor = 'pointer';
    });
    mapInstance.on('mouseleave', layerId, () => {
        mapInstance.getCanvas().style.cursor = '';
    });
};

// ----- Constants ---------------------------------------------------------- //
const EMPTY_ENDPOINT = Object.freeze({
    mode: 'node',          // 'node' | 'address'
    stopId: '',
    stopName: '',
    coords: null,          // {lat, lon}
    address: '',
    placeId: null,
});

// crypto-random session token used to bundle a single autocomplete session
const newSessionToken = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'sess-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
};

const normalizeDeparture = (value) => {
    if (!value) return '';
    const parts = String(value).trim().split(':');
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1] || '0', 10);
    if (Number.isNaN(h) || Number.isNaN(m)) return String(value).trim();
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

function LegendSwatch({ type }) {
    if (type === 'dot-agency') {
        return <span className="legend-swatch legend-swatch--dot" style={{ background: '#11b4da' }} />;
    }
    if (type === 'dot-system') {
        return <span className="legend-swatch legend-swatch--dot" style={{ background: '#f5a623' }} />;
    }
    if (type === 'dot-origin') {
        return <span className="legend-swatch legend-swatch--dot" style={{ background: ORIGIN_COLOR }} />;
    }
    if (type === 'dot-destination') {
        return <span className="legend-swatch legend-swatch--dot" style={{ background: DESTINATION_COLOR }} />;
    }
    if (type === 'line-system-link') {
        return (
            <span className="legend-swatch legend-swatch--line">
                <svg width="28" height="10" aria-hidden="true">
                    <line x1="0" y1="5" x2="28" y2="5" stroke="#f5a623" strokeWidth="2" strokeDasharray="3 3" />
                </svg>
            </span>
        );
    }
    if (type === 'line-walk') {
        return (
            <span className="legend-swatch legend-swatch--line">
                <svg width="28" height="10" aria-hidden="true">
                    <line x1="0" y1="5" x2="28" y2="5" stroke="#888888" strokeWidth="2.5" strokeDasharray="2 3" />
                </svg>
            </span>
        );
    }
    if (type === 'line-transit') {
        return (
            <span className="legend-swatch legend-swatch--line">
                <svg width="28" height="10" aria-hidden="true">
                    <line x1="0" y1="5" x2="28" y2="5" stroke="#00f2fe" strokeWidth="3" />
                </svg>
            </span>
        );
    }
    if (type === 'dot-cluster') {
        return <span className="legend-swatch legend-swatch--cluster">12</span>;
    }
    return null;
}

function MapLegend() {
    const [collapsed, setCollapsed] = useState(false);

    const items = [
        { swatch: 'dot-cluster', title: 'Zoomed-out clusters', desc: 'Combined count of agency + system nodes in an area' },
        { swatch: 'dot-agency', title: 'Agency stops', desc: 'Individual GTFS stops (blue when zoomed in)' },
        { swatch: 'dot-system', title: 'System nodes', desc: 'Merged stops across agencies (orange when zoomed in)' },
        { swatch: 'line-system-link', title: 'System node links', desc: 'Orange dotted lines to member agency stops on hover' },
        { swatch: 'dot-origin', title: 'Origin', desc: 'Green dot — selected start or route origin' },
        { swatch: 'dot-destination', title: 'Destination', desc: 'Red dot — selected end or route destination' },
        { swatch: 'line-walk', title: 'Walk', desc: 'Grey dotted line — walking between stops' },
        { swatch: 'line-transit', title: 'Transit', desc: 'Cyan solid line — bus / rail leg on a route' },
    ];

    return (
        <div className={`map-panel map-legend ${collapsed ? 'is-collapsed' : ''}`}>
            <button
                type="button"
                className="map-panel-header"
                onClick={() => setCollapsed((c) => !c)}
                aria-expanded={!collapsed}
            >
                <span className="map-panel-title">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 16v-4M12 8h.01" />
                    </svg>
                    Map legend
                </span>
                <span className="map-panel-chevron">{collapsed ? '▼' : '▲'}</span>
            </button>
            {!collapsed && (
                <ul className="map-legend-list">
                    {items.map((item) => (
                        <li key={item.title} className="map-legend-item">
                            <LegendSwatch type={item.swatch} />
                            <div className="map-legend-text">
                                <strong>{item.title}</strong>
                                <span>{item.desc}</span>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function MapInstructions() {
    const [collapsed, setCollapsed] = useState(false);

    const steps = [
        {
            n: 1,
            title: 'Choose Stop mode',
            desc: 'In the sidebar, set both Source Location and Target Location to Stop (not Address) for a node-based search.',
        },
        {
            n: 2,
            title: 'Select a text box',
            desc: 'Click the Source Location or Target Location field. The box gets a blue outline — that is the field your next map click will fill.',
        },
        {
            n: 3,
            title: 'Pick a stop on the map',
            desc: 'Zoom in until blue agency stops appear, then click a stop. It is saved to the highlighted field and shown as a green (origin) or red (destination) dot.',
        },
        {
            n: 4,
            title: 'Set the other endpoint',
            desc: 'Click the other text box so its outline turns blue, then click another stop on the map.',
        },
        {
            n: 5,
            title: 'Find a route',
            desc: 'Press Find Route in the sidebar. The path appears on the map; transfer stops are white dots.',
        },
    ];

    return (
        <div className={`map-panel map-instructions ${collapsed ? 'is-collapsed' : ''}`}>
            <button
                type="button"
                className="map-panel-header"
                onClick={() => setCollapsed((c) => !c)}
                aria-expanded={!collapsed}
            >
                <span className="map-panel-title">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M4 6h16M4 12h10M4 18h14" />
                    </svg>
                    How to use
                </span>
                <span className="map-panel-chevron">{collapsed ? '▼' : '▲'}</span>
            </button>
            {!collapsed && (
                <ol className="map-instructions-list">
                    {steps.map((step) => (
                        <li key={step.n} className="map-instructions-step">
                            <span className="map-instructions-num">{step.n}</span>
                            <div className="map-legend-text">
                                <strong>{step.title}</strong>
                                <span>{step.desc}</span>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}

function App() {
  // ----- High-level endpoint state ---------------------------------------- //
  const [source, setSource] = useState(EMPTY_ENDPOINT);
  const [target, setTarget] = useState(EMPTY_ENDPOINT);
  // which endpoint receives the next map click ('source' | 'target' | null)
  const [focusedEndpoint, setFocusedEndpoint] = useState('source');

  // ----- Route / UI state ------------------------------------------------- //
  const [journeys, setJourneys] = useState(null);
  const [selectedJourneyIndex, setSelectedJourneyIndex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searchWindow, setSearchWindow] = useState('--:-- - --:--');
  const [windowAnchor, setWindowAnchor] = useState('--:--');
  const [leaveNow, setLeaveNow] = useState(false);
  const [departureInput, setDepartureInput] = useState('17:00');
  const [activeDeparture, setActiveDeparture] = useState('17:00');
  const departureInitializedRef = useRef(false);
  const [serviceDate, setServiceDate] = useState('----/--/--');
  const [placesEnabled, setPlacesEnabled] = useState(false);

  // ----- Carpool state (unchanged) --------------------------------------- //
  const [carpoolModalOpen, setCarpoolModalOpen] = useState(false);
  const [carpoolDepTime, setCarpoolDepTime] = useState('19:00');
  const [carpoolSeats, setCarpoolSeats] = useState(4);
  const [carpoolSubmitting, setCarpoolSubmitting] = useState(false);
  const [activeRides, setActiveRides] = useState([]);
  const [ridesDropdownOpen, setRidesDropdownOpen] = useState(false);
  const [selectedRideId, setSelectedRideId] = useState(null);
  const carpoolRidesMarkersRef = useRef([]);

  // ----- Refs for state used inside map event handlers ------------------- //
  const stateRef = useRef({ source, target, focusedEndpoint });
  useEffect(() => {
    stateRef.current = { source, target, focusedEndpoint };
  }, [source, target, focusedEndpoint]);

  // ----- Mapbox map ------------------------------------------------------- //
  const mapContainer = useRef(null);
  const map = useRef(null);
  const markersRef = useRef([]);           // journey transfer markers
  const addressPinsRef = useRef({ source: null, target: null });  // address pin markers
  const endpointNodeMarkersRef = useRef({ source: null, target: null });

  // ----- Initialize Mapbox Map ------------------------------------------- //
  useEffect(() => {
    if (map.current) return;

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/dark-v11',
      center: [-122.27163, 37.803482],
      zoom: 10,
    });

    map.current.on('load', () => {
        // ----- Agency + system nodes (single clustered source, AZ3-style) //
        map.current.addSource('map-nodes', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
            cluster: true,
            clusterMaxZoom: 14,
            clusterRadius: 50,
        });

        map.current.addSource('system-node-links', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
        });

        map.current.addLayer({
            id: 'system-node-links-layer',
            type: 'line',
            source: 'system-node-links',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
                'line-color': '#f5a623',
                'line-width': 2,
                'line-opacity': 0,
                'line-dasharray': [1, 2],
            },
        });

        map.current.addLayer({
            id: 'clusters',
            type: 'circle',
            source: 'map-nodes',
            filter: ['has', 'point_count'],
            paint: {
                'circle-color': '#51bbd6',
                'circle-radius': [
                    'step', ['get', 'point_count'],
                    15, 100, 20, 750, 25,
                ],
                'circle-opacity': 0.85,
                'circle-stroke-width': 2,
                'circle-stroke-color': '#fff',
            },
        });

        map.current.addLayer({
            id: 'cluster-count',
            type: 'symbol',
            source: 'map-nodes',
            filter: ['has', 'point_count'],
            layout: {
                'text-field': '{point_count_abbreviated}',
                'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
                'text-size': 12,
            },
            paint: { 'text-color': '#000' },
        });

        bindClusterClick(map.current, 'clusters', 'map-nodes');

        map.current.addLayer({
            id: 'agency-stop-points',
            type: 'circle',
            source: 'map-nodes',
            filter: [
                'all',
                ['!', ['has', 'point_count']],
                ['==', ['get', 'nodeType'], 'AGENCY_STOP'],
            ],
            paint: {
                'circle-color': '#11b4da',
                'circle-radius': [
                    'interpolate', ['linear'], ['zoom'],
                    12, 4,
                    14, 6,
                    16, 8,
                ],
                'circle-stroke-width': 2,
                'circle-stroke-color': '#fff',
            },
        });

        map.current.on('mouseenter', 'agency-stop-points', () => {
            map.current.getCanvas().style.cursor = 'pointer';
        });
        map.current.on('mouseleave', 'agency-stop-points', () => {
            map.current.getCanvas().style.cursor = '';
        });

        map.current.addLayer({
            id: 'system-nodes-layer',
            type: 'circle',
            source: 'map-nodes',
            filter: [
                'all',
                ['!', ['has', 'point_count']],
                ['==', ['get', 'nodeType'], 'SYSTEM_NODE'],
            ],
            paint: {
                'circle-color': '#f5a623',
                'circle-radius': [
                    'interpolate', ['linear'], ['zoom'],
                    12, 6,
                    14, 9,
                    16, 12,
                ],
                'circle-stroke-width': 2,
                'circle-stroke-color': '#ffffff',
                'circle-opacity': 0.92,
            },
        });

        const showSystemNodeLinks = (systemNodeId) => {
            if (!systemNodeId) return;
            map.current.setPaintProperty('system-node-links-layer', 'line-opacity', 0.85);
            map.current.setFilter('system-node-links-layer', [
                '==', ['get', 'system_node_id'], systemNodeId,
            ]);
        };

        const hideSystemNodeLinks = () => {
            map.current.setPaintProperty('system-node-links-layer', 'line-opacity', 0);
            map.current.setFilter('system-node-links-layer', ['==', ['get', 'system_node_id'], '']);
        };

        map.current.on('mouseenter', 'system-nodes-layer', (e) => {
            map.current.getCanvas().style.cursor = 'pointer';
            const feature = e.features?.[0];
            if (feature?.properties?.system_node_id) {
                showSystemNodeLinks(feature.properties.system_node_id);
            }
        });

        map.current.on('mouseleave', 'system-nodes-layer', () => {
            map.current.getCanvas().style.cursor = '';
            hideSystemNodeLinks();
        });

        // ----- Route layers (transit + footpath) -------------------------- //
        map.current.addSource('route-source', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
        });

        map.current.addLayer({
            id: 'route-layer',
            type: 'line',
            source: 'route-source',
            paint: {
                'line-color': ['case',
                    ['get', 'isAddressWalk'], '#ffb347',
                    ['get', 'isWalk'], '#888',
                    ['get', 'isCarpool'], '#38ef7d',
                    '#00f2fe',
                ],
                'line-width': ['case', ['get', 'isAddressWalk'], 4, 5],
                'line-opacity': 0.85,
                'line-dasharray': ['case',
                    ['get', 'isAddressWalk'], ['literal', [1, 2]],
                    ['get', 'isWalk'], ['literal', [2, 2]],
                    ['literal', [1, 0]],
                ],
            },
            layout: { 'line-join': 'round', 'line-cap': 'round' },
        });

        map.current.addLayer({
            id: 'route-layer-glow',
            type: 'line',
            source: 'route-source',
            paint: {
                'line-color': ['case',
                    ['get', 'isCarpool'], '#38ef7d',
                    '#4facfe',
                ],
                'line-width': 12,
                'line-opacity': 0.2,
                'line-blur': 8,
            },
            filter: ['all', ['!', ['get', 'isWalk']], ['!', ['get', 'isAddressWalk']]],
        });

        // ----- Carpool ride polylines ------------------------------------ //
        map.current.addSource('carpool-rides-source', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
        });
        map.current.addLayer({
            id: 'carpool-rides-glow',
            type: 'line',
            source: 'carpool-rides-source',
            paint: { 'line-color': '#38ef7d', 'line-width': 14, 'line-opacity': 0.15, 'line-blur': 8 },
            layout: { 'line-join': 'round', 'line-cap': 'round' },
        });
        map.current.addLayer({
            id: 'carpool-rides-line',
            type: 'line',
            source: 'carpool-rides-source',
            paint: { 'line-color': '#38ef7d', 'line-width': 4, 'line-opacity': 0.85 },
            layout: { 'line-join': 'round', 'line-cap': 'round' },
        });

        loadMapNodesOnMap(map.current);

        // ----- Node click (only honoured for endpoints in 'node' mode) --- //
        map.current.on('click', 'agency-stop-points', (e) => {
            const feature = e.features[0];
            const { id, name, agency } = feature.properties;
            const displayName = `${name} (${agency})`;
            const coords = {
                lat: feature.geometry.coordinates[1],
                lon: feature.geometry.coordinates[0],
            };

            const { source: sCur, target: tCur, focusedEndpoint: focus } = stateRef.current;

            if (sCur.mode !== 'node' && tCur.mode !== 'node') return;

            // Last-clicked origin/destination field receives the stop.
            let receiver = focus || 'source';
            if (sCur.mode !== 'node') receiver = 'target';
            else if (tCur.mode !== 'node') receiver = 'source';

            const patch = { stopId: id, stopName: displayName, coords };
            if (receiver === 'source') setSource(prev => ({ ...prev, ...patch }));
            else setTarget(prev => ({ ...prev, ...patch }));

            setJourneys(null);
            setSelectedJourneyIndex(null);
        });

        // ----- Map click for address mode: pin the focused address endpoint --- //
        map.current.on('click', (e) => {
            const features = map.current.queryRenderedFeatures(e.point, {
                layers: ['agency-stop-points', 'system-nodes-layer'],
            });
            if (features.length > 0) return; // stop click handled above

            const { source: sCur, target: tCur, focusedEndpoint: focus } = stateRef.current;
            const lat = e.lngLat.lat;
            const lon = e.lngLat.lng;

            let receiver = focus || 'source';
            if (sCur.mode !== 'address' && tCur.mode !== 'address') return;
            if (sCur.mode !== 'address') receiver = 'target';
            else if (tCur.mode !== 'address') receiver = 'source';

            const patch = {
                coords: { lat, lon },
                address: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
                placeId: null,
            };
            const setter = receiver === 'source' ? setSource : setTarget;
            setter(prev => ({ ...prev, ...patch }));
            setJourneys(null);
            setSelectedJourneyIndex(null);

            // Best-effort reverse geocode for a readable label.
            axios.post(`${API_BASE}/places/reverse`, { lat, lon })
                .then(r => {
                    if (r.data?.address) {
                        setter(prev => ({ ...prev, address: r.data.address }));
                    }
                })
                .catch(() => {});
        });
    });
  }, []);

  // ----- Status polling --------------------------------------------------- //
  const [times, setTimes] = useState({ calif: '', local: '' });

  const updateTimeLogic = useCallback(() => {
      const now = new Date();
      const califDate = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
      const pad = (n) => String(n).padStart(2, '0');
      const califTime = `${pad(califDate.getHours())}:${pad(califDate.getMinutes())}:${pad(califDate.getSeconds())}`;
      setTimes({ calif: califTime, local: now.toTimeString().split(' ')[0] });
  }, []);

  const fetchStatusLogic = useCallback(async () => {
      try {
          const res = await axios.get(`${API_BASE}/status`);
          const isLeaveNow = Boolean(res.data?.leave_now);
          setLeaveNow(isLeaveNow);

          if (isLeaveNow) {
              if (res.data?.search_window) setSearchWindow(res.data.search_window);
              if (res.data?.window_anchor) setWindowAnchor(res.data.window_anchor);
          } else if (!departureInitializedRef.current) {
              const dep = normalizeDeparture(
                  res.data?.default_departure || res.data?.search_departure || '17:00',
              );
              setDepartureInput(dep);
              setActiveDeparture(dep);
              if (res.data?.search_window) setSearchWindow(res.data.search_window);
              if (res.data?.window_anchor) setWindowAnchor(res.data.window_anchor);
              departureInitializedRef.current = true;
          }

          if (res.data?.california_date) setServiceDate(res.data.california_date);
          setPlacesEnabled(Boolean(res.data?.places_enabled));
          if (res.data?.data_loaded && map.current?.getSource('map-nodes')) {
              loadMapNodesOnMap(map.current);
          }
      } catch (e) {
          console.error("Status fetch failed", e);
      }
  }, []);

  const departureDirty = useMemo(
      () => normalizeDeparture(departureInput) !== normalizeDeparture(activeDeparture),
      [departureInput, activeDeparture],
  );

  const handleUpdateDeparture = async () => {
      const normalized = normalizeDeparture(departureInput);
      if (!normalized || normalized === normalizeDeparture(activeDeparture)) return;

      try {
          const res = await axios.get(`${API_BASE}/window-for-departure`, {
              params: { departure: normalized },
          });
          setDepartureInput(normalized);
          setActiveDeparture(normalized);
          if (res.data?.search_window) setSearchWindow(res.data.search_window);
          if (res.data?.window_anchor) setWindowAnchor(res.data.window_anchor);
          setError(null);
      } catch (e) {
          console.error('Failed to update departure window', e);
          setError(e.response?.data?.error || 'Invalid departure time. Use HH:MM.');
      }
  };

  // ----- Carpool helpers (unchanged) ------------------------------------- //
  const clearCarpoolMapDisplay = () => {
      carpoolRidesMarkersRef.current.forEach(m => m.remove());
      carpoolRidesMarkersRef.current = [];
      const src = map.current?.getSource('carpool-rides-source');
      if (src) src.setData({ type: 'FeatureCollection', features: [] });
  };

  const refreshCarpoolRides = async () => {
      try {
          const res = await axios.get(`${API_BASE}/carpool/rides`);
          const rides = Array.isArray(res.data) ? res.data : [];
          setActiveRides(rides.filter(r => r.status === 'active'));
      } catch (err) {
          console.error('Failed to load carpool rides', err);
          setActiveRides([]);
      }
  };

  // ----- Clear ----------------------------------------------------------- //
  const handleClear = () => {
      setSource(EMPTY_ENDPOINT);
      setTarget(EMPTY_ENDPOINT);
      setFocusedEndpoint('source');
      setJourneys(null);
      setSelectedJourneyIndex(null);
      setError(null);

      const sourceObj = map.current?.getSource('route-source');
      if (sourceObj) sourceObj.setData({ type: 'FeatureCollection', features: [] });

      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
      removeAddressPin('source');
      removeAddressPin('target');
      removeEndpointNodeMarker('source');
      removeEndpointNodeMarker('target');
      setSelectedRideId(null);
      clearCarpoolMapDisplay();
  };

  // ----- Address pin handling -------------------------------------------- //
  const removeAddressPin = (which) => {
      const cur = addressPinsRef.current[which];
      if (cur) cur.remove();
      addressPinsRef.current[which] = null;
  };

  const placeAddressPin = (which, lat, lon, label) => {
      if (!map.current) return;
      removeAddressPin(which);
      const fill = which === 'source' ? ORIGIN_COLOR : DESTINATION_COLOR;
      const el = document.createElement('div');
      el.className = `address-pin ${which}`;
      el.innerHTML = `
        <svg width="32" height="40" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M16 0C7.16 0 0 7.16 0 16C0 28 16 40 16 40C16 40 32 28 32 16C32 7.16 24.84 0 16 0Z"
                fill="${fill}"
                stroke="#fff" stroke-width="1.5"/>
          <circle cx="16" cy="16" r="5" fill="#fff"/>
        </svg>
      `;
      const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([lon, lat])
          .setPopup(new mapboxgl.Popup({ offset: 25 }).setHTML(`<b>${which === 'source' ? 'Origin' : 'Destination'}</b><br/>${label || ''}`))
          .addTo(map.current);
      addressPinsRef.current[which] = marker;
  };

  const removeEndpointNodeMarker = (which) => {
      const cur = endpointNodeMarkersRef.current[which];
      if (cur) cur.remove();
      endpointNodeMarkersRef.current[which] = null;
  };

  const placeEndpointNodeMarker = (which, lat, lon, label) => {
      if (!map.current) return;
      removeEndpointNodeMarker(which);
      const el = document.createElement('div');
      el.className = `endpoint-node-marker ${which}`;
      const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
          .setLngLat([lon, lat])
          .setPopup(new mapboxgl.Popup({ offset: 14 }).setHTML(
              `<b>${which === 'source' ? 'Origin' : 'Destination'}</b><br/>${label || ''}`,
          ))
          .addTo(map.current);
      marker.getElement().style.zIndex = which === 'source' ? '12' : '11';
      endpointNodeMarkersRef.current[which] = marker;
  };

  // Re-place pins whenever address coords change.
  useEffect(() => {
      if (source.mode === 'address' && source.coords) {
          placeAddressPin('source', source.coords.lat, source.coords.lon, source.address);
      } else {
          removeAddressPin('source');
      }
  }, [source.mode, source.coords, source.address]);

  useEffect(() => {
      if (target.mode === 'address' && target.coords) {
          placeAddressPin('target', target.coords.lat, target.coords.lon, target.address);
      } else {
          removeAddressPin('target');
      }
  }, [target.mode, target.coords, target.address]);

  // ----- Mode toggle ----------------------------------------------------- //
  const setMode = (which, mode) => {
      const setter = which === 'source' ? setSource : setTarget;
      setter(prev => ({
          ...EMPTY_ENDPOINT,
          mode,
      }));
      if (which === 'source' && mode === 'node') setFocusedEndpoint('source');
      else if (which === 'target' && mode === 'node') setFocusedEndpoint('target');
  };

  // ----- Geolocation ----------------------------------------------------- //
  const handleGeolocate = (which) => {
      if (!navigator.geolocation) {
          setError('Geolocation not supported by this browser.');
          return;
      }
      setError(null);
      navigator.geolocation.getCurrentPosition(
          async (pos) => {
              const lat = pos.coords.latitude;
              const lon = pos.coords.longitude;
              const setter = which === 'source' ? setSource : setTarget;
              setter(prev => ({
                  ...prev,
                  coords: { lat, lon },
                  address: prev.address || 'Current location',
                  placeId: null,
              }));
              // Best-effort: reverse-geocode for a nicer label.
              try {
                  const r = await axios.post(`${API_BASE}/places/reverse`, { lat, lon });
                  if (r.data?.address) {
                      setter(prev => ({ ...prev, address: r.data.address }));
                  }
              } catch (e) { /* ignore */ }
              map.current?.flyTo({ center: [lon, lat], zoom: 14, duration: 1000 });
          },
          (err) => setError(`Geolocation failed: ${err.message}`),
          { enableHighAccuracy: true, timeout: 8000 },
      );
  };

  // ----- Search route ---------------------------------------------------- //
  const buildEndpointPayload = (ep) => {
      if (ep.mode === 'node') return { stop_id: ep.stopId };
      if (!ep.coords) return null;
      return { lat: ep.coords.lat, lon: ep.coords.lon, address: ep.address || null };
  };

  const canSearch = useMemo(() => {
      const ok = (ep) => (ep.mode === 'node' ? Boolean(ep.stopId) : Boolean(ep.coords));
      return ok(source) && ok(target);
  }, [source, target]);

  const handleSearch = async () => {
    if (!canSearch) return;
    setLoading(true);
    setError(null);
    setJourneys(null);
    setSelectedJourneyIndex(null);

    try {
      const srcPayload = buildEndpointPayload(source);
      const tgtPayload = buildEndpointPayload(target);
      if (!srcPayload || !tgtPayload) {
          setError('Please fill in both source and target.');
          return;
      }
      const payload = {
          source: srcPayload,
          target: tgtPayload,
      };
      if (!leaveNow && activeDeparture) {
          payload.earliest_dep = `${normalizeDeparture(activeDeparture)}:00`;
      }
      const response = await axios.post(`${API_BASE}/route-by-coords`, payload);
      const data = response.data?.journeys || [];
      if (data.length === 0) {
          setError("No optimal routes found. Try widening the time window or moving the pin.");
          return;
      }

      data.sort((a, b) => {
          const getMetrics = (j) => {
              if (!j?.length) return { dep: 999999, dur: 999999 };
              const parse = (t) => {
                  const [h, m, s] = t.split(':').map(Number);
                  return h * 3600 + m * 60 + (s || 0);
              };
              let sSec = parse(j[0].DepartureTime);
              let eSec = parse(j[j.length - 1].ArrivalTime);
              if (eSec < sSec) eSec += 86400;
              return { dep: sSec, dur: eSec - sSec };
          };
          const mA = getMetrics(a), mB = getMetrics(b);
          if (mA.dep !== mB.dep) return mA.dep - mB.dep;
          return mA.dur - mB.dur;
      });

      setJourneys(data);
      setSelectedJourneyIndex(0);

      const firstStep = data[0][0];
      if (firstStep?.FromStopCoords) {
          map.current?.flyTo({
              center: [parseFloat(firstStep.FromStopCoords.lon), parseFloat(firstStep.FromStopCoords.lat)],
              zoom: 12,
              duration: 1800,
              essential: true,
          });
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || "Failed to calculate route. Ensure the backend server is active.");
    } finally {
      setLoading(false);
    }
  };

  // ----- Selected journey rendering -------------------------------------- //
  const selectedJourney = useMemo(() => {
    if (journeys && selectedJourneyIndex !== null) return journeys[selectedJourneyIndex];
    return null;
  }, [journeys, selectedJourneyIndex]);

  // Green / red dots for selected origin / destination (always, including after route search).
  useEffect(() => {
      if (source.mode === 'node' && source.coords && source.stopId) {
          placeEndpointNodeMarker('source', source.coords.lat, source.coords.lon, source.stopName);
      } else {
          removeEndpointNodeMarker('source');
      }
  }, [source.mode, source.coords, source.stopId, source.stopName]);

  useEffect(() => {
      if (target.mode === 'node' && target.coords && target.stopId) {
          placeEndpointNodeMarker('target', target.coords.lat, target.coords.lon, target.stopName);
      } else {
          removeEndpointNodeMarker('target');
      }
  }, [target.mode, target.coords, target.stopId, target.stopName]);

  // Hide blue agency dots where green/red endpoint markers are shown.
  useEffect(() => {
      if (!map.current?.getLayer('agency-stop-points')) return;
      const parts = [
          ['!', ['has', 'point_count']],
          ['==', ['get', 'nodeType'], 'AGENCY_STOP'],
      ];
      if (source.mode === 'node' && source.stopId) {
          parts.push(['!=', ['get', 'id'], source.stopId]);
      }
      if (target.mode === 'node' && target.stopId) {
          parts.push(['!=', ['get', 'id'], target.stopId]);
      }
      map.current.setFilter('agency-stop-points', ['all', ...parts]);
  }, [source.mode, source.stopId, target.mode, target.stopId]);

  const routeGeoJSON = useMemo(() => {
    if (!selectedJourney) return null;
    const features = selectedJourney.map((step) => {
        const start = [parseFloat(step.FromStopCoords.lon), parseFloat(step.FromStopCoords.lat)];
        const end = [parseFloat(step.ToStopCoords.lon), parseFloat(step.ToStopCoords.lat)];
        let coordinates = [start, end];
        if (step.Shape && step.Shape.length > 0) {
            coordinates = step.Shape.map(pt => [pt[1], pt[0]]);
        }
        const isCarpool = step.Mode === 'carpool' || step.AgencyId === 'CARPOOL';
        return {
            type: 'Feature',
            geometry: { type: 'LineString', coordinates },
            properties: {
                isWalk: !step.RouteId && !step.IsAddressLeg,
                isAddressWalk: Boolean(step.IsAddressLeg),
                isCarpool,
            },
        };
    });
    return { type: 'FeatureCollection', features };
  }, [selectedJourney]);

  useEffect(() => {
      if (!map.current) return;
      const sourceObj = map.current.getSource('route-source');
      if (sourceObj) sourceObj.setData(routeGeoJSON || { type: 'FeatureCollection', features: [] });

      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
      if (!selectedJourney) return;

      const stopsInJourney = [];
      const seen = new Set();
      selectedJourney.forEach((step, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === selectedJourney.length - 1;
          // skip the virtual address endpoints — they have their own pins.
          if (!step.IsAddressLeg || !step.FromAddress) {
              if (!seen.has(step.FromStopId) && step.FromStopId !== '__ADDRESS__' && !isFirst) {
                  stopsInJourney.push({
                      id: step.FromStopId, name: step.FromStop, coords: step.FromStopCoords,
                      type: 'transfer',
                  });
                  seen.add(step.FromStopId);
              }
          }
          if (!step.IsAddressLeg || !step.ToAddress) {
              if (!seen.has(step.ToStopId) && step.ToStopId !== '__ADDRESS__' && !isLast) {
                  stopsInJourney.push({
                      id: step.ToStopId, name: step.ToStop, coords: step.ToStopCoords,
                      type: 'transfer',
                  });
                  seen.add(step.ToStopId);
              }
          }
      });

      stopsInJourney.forEach(m => {
          if (!m.coords) return;
          const el = document.createElement('div');
          el.className = 'marker transfer';
          el.style.width = '14px';
          el.style.height = '14px';
          const marker = new mapboxgl.Marker({ element: el })
              .setLngLat([parseFloat(m.coords.lon), parseFloat(m.coords.lat)])
              .setPopup(new mapboxgl.Popup({ offset: 15 }).setHTML(`<b>${m.name}</b>`))
              .addTo(map.current);
          markersRef.current.push(marker);
      });
  }, [selectedJourney, routeGeoJSON]);

  // ----- Carpool ride selection (unchanged behaviour) -------------------- //
  useEffect(() => {
      if (!map.current) return;
      const src = map.current.getSource('carpool-rides-source');
      if (!src) return;
      carpoolRidesMarkersRef.current.forEach(m => m.remove());
      carpoolRidesMarkersRef.current = [];
      if (!selectedRideId) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
      const ride = activeRides.find(r => r.ride_id === selectedRideId);
      if (!ride?.shape || ride.shape.length < 2) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
      src.setData({
          type: 'FeatureCollection',
          features: [{
              type: 'Feature',
              geometry: { type: 'LineString', coordinates: ride.shape.map(([lat, lon]) => [lon, lat]) },
              properties: { ride_id: ride.ride_id, name: ride.route_name },
          }],
      });
      ride.stop_markers?.forEach(sm => {
          if (sm.lat == null || sm.lon == null) return;
          const el = document.createElement('div');
          el.style.cssText = 'width:11px;height:11px;border-radius:50%;background:#38ef7d;border:2px solid #11998e;box-shadow:0 0 6px rgba(56,239,125,0.7)';
          const marker = new mapboxgl.Marker({ element: el })
              .setLngLat([sm.lon, sm.lat])
              .setPopup(new mapboxgl.Popup({ offset: 12 }).setHTML(`<b>Carpool stop</b><br/>${sm.name}`))
              .addTo(map.current);
          carpoolRidesMarkersRef.current.push(marker);
      });
      const bounds = new mapboxgl.LngLatBounds();
      ride.shape.forEach(([lat, lon]) => bounds.extend([lon, lat]));
      map.current.fitBounds(bounds, { padding: 70, duration: 900 });
  }, [selectedRideId, activeRides]);

  // ----- Carpool offer (unchanged) --------------------------------------- //
  const handleOfferCarpool = async () => {
      if (source.mode !== 'node' || target.mode !== 'node') {
          setError('Carpool requires both endpoints to be GTFS stops (node mode).');
          return;
      }
      if (!source.stopId || !target.stopId) {
          setError('Pick origin and destination stops first.');
          return;
      }
      setCarpoolSubmitting(true); setError(null);
      try {
          const res = await axios.post(`${API_BASE}/carpool/offer`, {
              origin_stop_id: source.stopId,
              destination_stop_id: target.stopId,
              departure_time: carpoolDepTime,
              seats: Number(carpoolSeats) || 4,
          });
          const ride = res.data;
          setActiveRides(prev => [...prev.filter(r => r.ride_id !== ride.ride_id), ride]);
          setCarpoolModalOpen(false);
          setRidesDropdownOpen(true);
          setSelectedRideId(null);
          clearCarpoolMapDisplay();
      } catch (err) {
          console.error(err);
          setError(err.response?.data?.error || 'Failed to create carpool ride');
      } finally {
          setCarpoolSubmitting(false);
      }
  };

  const handleSelectRide = (rideId) => {
      if (selectedRideId === rideId) { setSelectedRideId(null); return; }
      setSelectedRideId(rideId);
  };

  const handleCancelRide = async (rideId, e) => {
      e?.stopPropagation();
      try {
          await axios.delete(`${API_BASE}/carpool/rides/${rideId}`);
          setActiveRides(prev => prev.filter(r => r.ride_id !== rideId));
          if (selectedRideId === rideId) setSelectedRideId(null);
      } catch (err) { console.error('Failed to cancel ride', err); }
  };

  // ----- Boot ----------------------------------------------------------- //
  useEffect(() => {
    updateTimeLogic();
    fetchStatusLogic();
    refreshCarpoolRides();
    const timer = setInterval(updateTimeLogic, 1000);
    const statusTimer = setInterval(fetchStatusLogic, 30000);
    return () => { clearInterval(timer); clearInterval(statusTimer); };
  }, [updateTimeLogic, fetchStatusLogic]);

  useEffect(() => {
      import('socket.io-client').then(({ io }) => {
          const socket = io(API_HOST, { transports: ['websocket'], reconnection: true });
          socket.on('connect', () => console.log('Connected to socket server'));
          socket.on('sync_complete', (data) => {
              console.log('Sync Complete Event Received:', data);
              if (map.current) {
                  loadMapNodesOnMap(map.current);
              }
          });
          return () => { socket.disconnect(); };
      });
  }, []);

  return (
    <div className="app-container">
      <div className="sidebar">
        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
            <h1>RAPTOR</h1>
            <div className="time-display-container">
                <div className="time-row">
                    <span className="time-label">California (PT):</span>
                    <span className="time-value accent">{times.calif}</span>
                </div>
                <div className="time-row">
                    <span className="time-label">Search Window:</span>
                    <span className="time-value">{searchWindow}</span>
                </div>
                {!leaveNow ? (
                    <div className="time-row departure-row">
                        <span className="time-label">Fixed departure (PT):</span>
                        <div className="departure-controls">
                            <input
                                type="time"
                                className="departure-input"
                                value={departureInput}
                                onChange={(e) => setDepartureInput(e.target.value)}
                            />
                            <button
                                type="button"
                                className="update-departure-button"
                                onClick={handleUpdateDeparture}
                                disabled={!departureDirty}
                            >
                                Update Time
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="time-row small">
                        <span className="time-label">Window anchor (PT):</span>
                        <span className="time-value">{windowAnchor}</span>
                    </div>
                )}
                {!leaveNow && (
                    <div className="time-row small">
                        <span className="time-label">Window anchor (PT):</span>
                        <span className="time-value">{windowAnchor}</span>
                    </div>
                )}
                <div className="time-row small">
                    <span className="time-label">GTFS service date:</span>
                    <span className="time-value">{serviceDate}</span>
                </div>
                <div className="time-row small">
                    <span className="time-label">Your Local Time:</span>
                    <span className="time-value">{times.local}</span>
                </div>
            </div>
        </motion.div>

        <EndpointPicker
            kind="source"
            label="Source Location"
            endpoint={source}
            setEndpoint={setSource}
            focused={focusedEndpoint === 'source'}
            setFocused={() => setFocusedEndpoint('source')}
            setMode={(m) => setMode('source', m)}
            onGeolocate={() => handleGeolocate('source')}
            placesEnabled={placesEnabled}
            onCoordsResolved={(lat, lon) => map.current?.flyTo({ center: [lon, lat], zoom: 14, duration: 900 })}
        />

        <EndpointPicker
            kind="target"
            label="Target Location"
            endpoint={target}
            setEndpoint={setTarget}
            focused={focusedEndpoint === 'target'}
            setFocused={() => setFocusedEndpoint('target')}
            setMode={(m) => setMode('target', m)}
            onGeolocate={() => handleGeolocate('target')}
            placesEnabled={placesEnabled}
            onCoordsResolved={(lat, lon) => map.current?.flyTo({ center: [lon, lat], zoom: 14, duration: 900 })}
        />

        <div className="button-group">
          <button className="search-button" onClick={handleSearch} disabled={loading || !canSearch}>
            {loading ? 'Searching…' : 'Find Route'}
          </button>
          <button
            className="carpool-button"
            onClick={() => setCarpoolModalOpen(true)}
            disabled={source.mode !== 'node' || target.mode !== 'node' || !source.stopId || !target.stopId}
            title={source.mode !== 'node' || target.mode !== 'node'
                ? "Carpool offers require both ends to be GTFS stops (node mode)"
                : "Offer a carpool from source to target"}
          >
            Offer Carpool
          </button>
          <button className="clear-button" onClick={handleClear}>Clear</button>
        </div>

        {carpoolModalOpen && (
          <div className="carpool-modal">
            <h3>Offer a carpool</h3>
            <div className="cp-row"><span>From</span><b>{source.stopName || '—'}</b></div>
            <div className="cp-row"><span>To</span><b>{target.stopName || '—'}</b></div>
            <div className="cp-row">
              <span>Departure</span>
              <input type="time" value={carpoolDepTime} onChange={e => setCarpoolDepTime(e.target.value)} />
            </div>
            <div className="cp-row">
              <span>Seats</span>
              <input type="number" min="1" max="8" value={carpoolSeats} onChange={e => setCarpoolSeats(e.target.value)} />
            </div>
            <div className="cp-actions">
              <button className="cp-cancel" onClick={() => setCarpoolModalOpen(false)} disabled={carpoolSubmitting}>Cancel</button>
              <button className="cp-submit" onClick={handleOfferCarpool} disabled={carpoolSubmitting}>
                {carpoolSubmitting ? 'Creating…' : 'Create ride'}
              </button>
            </div>
          </div>
        )}

        {activeRides.length > 0 && (
          <div className="active-rides-dropdown">
            <button type="button" className="rides-dropdown-toggle"
                onClick={() => setRidesDropdownOpen(o => !o)} aria-expanded={ridesDropdownOpen}>
              <span>Active carpool rides ({activeRides.length})</span>
              <span className="dropdown-chevron">{ridesDropdownOpen ? '▲' : '▼'}</span>
            </button>
            {ridesDropdownOpen && (
              <div className="rides-dropdown-list">
                {activeRides.map(r => (
                  <div key={r.ride_id} role="button" tabIndex={0}
                       className={`active-ride ${selectedRideId === r.ride_id ? 'selected' : ''}`}
                       onClick={() => handleSelectRide(r.ride_id)}
                       onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') handleSelectRide(r.ride_id); }}>
                    <div className="ar-main">
                      <span className="ar-name">{r.route_name}</span>
                      <span className="ar-time">{r.start_time?.slice(0, 5)} → {r.end_time?.slice(0, 5)}</span>
                    </div>
                    <div className="ar-sub">
                      {r.origin?.name} → {r.destination?.name} · {r.stops.length} stops · {r.available_seats}/{r.total_seats} seats
                    </div>
                    <div className="ar-hint">
                      {selectedRideId === r.ride_id ? 'Shown on map — click again to hide' : 'Click to show on map'}
                    </div>
                    <button className="ar-cancel" onClick={e => handleCancelRide(r.ride_id, e)}>Cancel</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <div className="error">
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
            </svg>
            {error}
        </div>}

        <div className="journey-list">
          {journeys && journeys.map((journey, idx) => (
            <JourneyCard
                key={idx}
                journey={journey}
                index={idx}
                isActive={idx === selectedJourneyIndex}
                onSelect={() => setSelectedJourneyIndex(idx)}
            />
          ))}
        </div>
      </div>

      <div className="map-container">
          <div ref={mapContainer} style={{ width: '100%', height: '100%' }} />
          <div className="map-overlay-stack">
              <MapLegend />
              <MapInstructions />
          </div>
      </div>
    </div>
  );
}

// ============================================================================
// EndpointPicker — node-click vs address-with-autocomplete, geolocate, search.
// ============================================================================
function EndpointPicker({ kind, label, endpoint, setEndpoint, focused, setFocused, setMode, onGeolocate, placesEnabled, onCoordsResolved }) {
    const isAddress = endpoint.mode === 'address';
    const isNode = endpoint.mode === 'node';

    const handleActivate = () => {
        if (isNode) setFocused();
    };

    return (
        <div
            className={`form-group endpoint-picker ${isNode ? 'endpoint-picker--node' : ''}`}
            onClick={handleActivate}
        >
            <div className="endpoint-header">
                <label className={isNode ? 'endpoint-label--clickable' : ''}>{label}</label>
                <div className="mode-toggle" role="tablist" onClick={(e) => e.stopPropagation()}>
                    <button type="button"
                        className={`mode-btn ${isNode ? 'active' : ''}`}
                        onClick={() => setMode('node')}
                        role="tab" aria-selected={isNode}>
                        Stop
                    </button>
                    <button type="button"
                        className={`mode-btn ${isAddress ? 'active' : ''}`}
                        onClick={() => setMode('address')}
                        role="tab" aria-selected={isAddress}>
                        Address
                    </button>
                </div>
            </div>
            {isNode ? (
                <div className={`stop-input-wrap ${focused ? 'focused' : ''}`}>
                    <input
                        type="text"
                        value={endpoint.stopName}
                        placeholder={focused ? 'Click a stop on the map…' : 'Click here, then pick a stop on the map'}
                        readOnly
                        className="readonly-input"
                    />
                </div>
            ) : (
                <div onClick={(e) => e.stopPropagation()}>
                    <AddressInput endpoint={endpoint} setEndpoint={setEndpoint}
                                  onGeolocate={onGeolocate} placesEnabled={placesEnabled}
                                  onCoordsResolved={onCoordsResolved}
                                  onFocus={setFocused}
                                  focused={focused}/>
                </div>
            )}
        </div>
    );
}

// ============================================================================
// AddressInput — debounced Google Places autocomplete with geolocate button.
// ============================================================================
function AddressInput({ endpoint, setEndpoint, onGeolocate, placesEnabled, onCoordsResolved, onFocus, focused }) {
    const [text, setText] = useState(endpoint.address || '');
    const [suggestions, setSuggestions] = useState([]);
    const [showDropdown, setShowDropdown] = useState(false);
    const [loadingSuggest, setLoadingSuggest] = useState(false);
    const [resolving, setResolving] = useState(false);
    const [suggestError, setSuggestError] = useState(null);
    const [activeIdx, setActiveIdx] = useState(-1);
    const sessionTokenRef = useRef(newSessionToken());
    const debounceRef = useRef(null);
    const containerRef = useRef(null);

    useEffect(() => { setText(endpoint.address || ''); }, [endpoint.address]);

    useEffect(() => {
        const onDoc = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setShowDropdown(false);
            }
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, []);

    const applyCoords = useCallback((d) => {
        if (d?.lat == null || d?.lon == null) return false;
        setEndpoint(prev => ({
            ...prev,
            coords: { lat: d.lat, lon: d.lon },
            address: d.address || prev.address,
            placeId: d.place_id || prev.placeId,
        }));
        onCoordsResolved?.(d.lat, d.lon);
        return true;
    }, [setEndpoint, onCoordsResolved]);

    const runAutocomplete = useCallback(async (q) => {
        if (!q || q.trim().length < 3) {
            setSuggestions([]);
            setSuggestError(null);
            return;
        }
        if (!placesEnabled) {
            setSuggestions([]);
            setSuggestError('Google API key not configured on backend.');
            return;
        }
        setLoadingSuggest(true);
        setSuggestError(null);
        try {
            const res = await axios.post(`${API_BASE}/places/autocomplete`, {
                input: q,
                session_token: sessionTokenRef.current,
                limit: 8,
            });
            const list = res.data?.suggestions || [];
            setSuggestions(list);
            setShowDropdown(list.length > 0);
            setActiveIdx(-1);
            if (list.length === 0 && res.data?.error) {
                setSuggestError(res.data.error);
            }
        } catch (err) {
            const msg = err.response?.data?.error || err.message || 'Autocomplete failed';
            console.warn('autocomplete failed', msg);
            setSuggestions([]);
            setSuggestError(msg);
        } finally {
            setLoadingSuggest(false);
        }
    }, [placesEnabled]);

    const resolvePlaceId = useCallback(async (placeId, label) => {
        setResolving(true);
        setSuggestError(null);
        try {
            const r = await axios.post(`${API_BASE}/places/details`, {
                place_id: placeId,
                session_token: sessionTokenRef.current,
            });
            if (r.data?.error) throw new Error(r.data.error);
            applyCoords(r.data);
            setText(r.data.address || label);
            setEndpoint(prev => ({ ...prev, address: r.data.address || label, placeId }));
        } catch (err) {
            setSuggestError(err.response?.data?.error || err.message || 'Could not resolve address');
        } finally {
            setResolving(false);
            sessionTokenRef.current = newSessionToken();
        }
    }, [applyCoords, setEndpoint]);

    const resolveTypedAddress = useCallback(async (addressText) => {
        const q = (addressText || '').trim();
        if (q.length < 3) return;
        setResolving(true);
        setSuggestError(null);
        setShowDropdown(false);
        try {
            const r = await axios.post(`${API_BASE}/places/geocode`, { address: q });
            if (r.data?.error) throw new Error(r.data.error);
            applyCoords(r.data);
            setText(r.data.address || q);
            setEndpoint(prev => ({
                ...prev,
                address: r.data.address || q,
                placeId: r.data.place_id || null,
            }));
        } catch (err) {
            setSuggestError(err.response?.data?.error || err.message || 'Address not found');
        } finally {
            setResolving(false);
        }
    }, [applyCoords, setEndpoint]);

    const onChange = (e) => {
        const v = e.target.value;
        setText(v);
        // Clear stale coordinates while the user edits (prevents wrong pin from geolocate).
        setEndpoint(prev => ({ ...prev, address: v, coords: null, placeId: null }));
        setSuggestError(null);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => runAutocomplete(v), 280);
    };

    const onPick = async (s) => {
        setShowDropdown(false);
        const label = s.description || `${s.primary} ${s.secondary}`.trim();
        setText(label);
        setEndpoint(prev => ({ ...prev, address: label, placeId: s.place_id, coords: null }));
        await resolvePlaceId(s.place_id, label);
    };

    const onKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (showDropdown && suggestions.length > 0) {
                const pick = activeIdx >= 0 ? suggestions[activeIdx] : suggestions[0];
                onPick(pick);
            } else if (text.trim().length >= 3) {
                resolveTypedAddress(text);
            }
            return;
        }
        if (!showDropdown || suggestions.length === 0) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIdx(i => Math.min(suggestions.length - 1, i + 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIdx(i => Math.max(0, i - 1));
        } else if (e.key === 'Escape') {
            setShowDropdown(false);
        }
    };

    return (
        <div className={`address-input-wrap ${showDropdown ? 'dropdown-open' : ''}`} ref={containerRef}>
            <div className="address-row">
                <div className={`address-input-shell ${focused ? 'focused' : ''}`}>
                    <svg className="address-icon" width="16" height="16" viewBox="0 0 24 24"
                         fill="none" stroke="currentColor" strokeWidth="2"
                         strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="7"/>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    </svg>
                    <input
                        type="text"
                        className="address-input"
                        value={text}
                        placeholder={placesEnabled ? 'Type address — pick a suggestion or press Enter' : 'Configure GOOGLE_MAPS_API_KEY on backend'}
                        onChange={onChange}
                        onFocus={() => {
                            onFocus?.();
                            if (suggestions.length > 0) setShowDropdown(true);
                            else if (text.trim().length >= 3) runAutocomplete(text);
                        }}
                        onKeyDown={onKeyDown}
                        autoComplete="off"
                        spellCheck={false}
                    />
                    {(loadingSuggest || resolving) && <div className="address-spinner" />}
                </div>
                <button type="button" className="geolocate-btn"
                        onClick={onGeolocate} title="Use my current GPS location">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                         stroke="currentColor" strokeWidth="2"
                         strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="3"/>
                        <path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
                    </svg>
                </button>
            </div>
            {endpoint.coords && (
                <div className="address-coords">
                    <span className="coord-dot resolved" />
                    {endpoint.address || `Pinned at ${endpoint.coords.lat.toFixed(5)}, ${endpoint.coords.lon.toFixed(5)}`}
                </div>
            )}
            {suggestError && (
                <div className="address-error">{suggestError}</div>
            )}
            {showDropdown && suggestions.length > 0 && (
                <div className="address-dropdown" role="listbox">
                    {suggestions.map((s, i) => (
                        <div key={s.place_id}
                             role="option"
                             aria-selected={i === activeIdx}
                             className={`addr-suggest ${i === activeIdx ? 'active' : ''}`}
                             onMouseEnter={() => setActiveIdx(i)}
                             onMouseDown={(e) => { e.preventDefault(); onPick(s); }}>
                            <div className="addr-primary">{s.primary || s.description}</div>
                            {s.secondary && <div className="addr-secondary">{s.secondary}</div>}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ============================================================================
// JourneyCard — same look as before, but tolerates address-walk legs.
// ============================================================================
function JourneyCard({ journey, index, isActive, onSelect }) {
    const startTimeString = journey[0]?.DepartureTime;
    const endTimeString = journey[journey.length - 1]?.ArrivalTime;
    const transitLegs = journey.filter(step => step.RouteId);
    const transferCount = Math.max(0, transitLegs.length - 1);
    const fromName = journey[0]?.FromStop;
    const toName = journey[journey.length - 1]?.ToStop;

    const parseToSec = (t) => {
        if (!t) return 0;
        const [h, m, s] = t.split(':').map(Number);
        return h * 3600 + m * 60 + (s || 0);
    };
    let startSec = parseToSec(startTimeString);
    let endSec = parseToSec(endTimeString);
    if (endSec < startSec) endSec += 86400;
    const totalSec = endSec - startSec;
    const durationMin = Math.round(totalSec / 60);

    return (
        <motion.div
            className={`journey-card ${isActive ? 'active' : ''}`}
            onClick={onSelect}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.04 }}
        >
            <div className="journey-card-inner">
              <div className="journey-summary-main">
                <div className="summary-header">
                   <div className="time-range">
                      <span className="t-start">{startTimeString?.slice(0,5)}</span>
                      <div className="t-arrow">→</div>
                      <span className="t-end">{endTimeString?.slice(0,5)}</span>
                   </div>
                   <div className="duration-pill">{durationMin} min</div>
                </div>
                <div className="summary-locations">
                    <div className="loc-node">
                        <div className="loc-marker origin"></div>
                        <span className="loc-name">{fromName}</span>
                    </div>
                    <div className="loc-node">
                        <div className="loc-marker destination"></div>
                        <span className="loc-name">{toName}</span>
                    </div>
                </div>
              </div>
              <div className="journey-route-preview">
                {transitLegs.map((step, sIdx) => {
                    const isCarpool = step.Mode === 'carpool' || step.AgencyId === 'CARPOOL';
                    return (
                        <React.Fragment key={sIdx}>
                            <div className={`route-pill ${isCarpool ? 'carpool' : ''}`}>
                                <span className={`route-code ${isCarpool ? 'carpool' : ''}`}>{step.RouteId}</span>
                                <span className="agency-code">{isCarpool ? 'Carpool' : (step.ToStopId.split(':')[0] || '')}</span>
                            </div>
                            {sIdx < transitLegs.length - 1 && <div className="transfer-dot"></div>}
                        </React.Fragment>
                    );
                })}
                <div className="transfer-summary">
                    {transferCount === 0 ? 'Direct' : `${transferCount} Transfer${transferCount > 1 ? 's' : ''}`}
                </div>
              </div>
            </div>

            <AnimatePresence>
              {isActive && (
                <motion.div className="journey-details-drawer"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}>
                    <div className="details-scroll-content">
                        {journey.map((step, sIdx) => (
                            <ItineraryNode key={sIdx} step={step} isFirst={sIdx === 0} isLast={sIdx === journey.length - 1} />
                        ))}
                    </div>
                </motion.div>
              )}
            </AnimatePresence>
        </motion.div>
    );
}

function ItineraryNode({ step, isFirst, isLast }) {
    const isCarpoolLeg = step.Mode === 'carpool' || step.AgencyId === 'CARPOOL';
    const isAddressWalk = Boolean(step.IsAddressLeg);
    const delaySec = step.DelaySeconds || 0;
    const delayMin = Math.round(delaySec / 60);

    // Walking distance / minutes
    const depParts = step.DepartureTime.split(':').map(Number);
    const arrParts = step.ArrivalTime.split(':').map(Number);
    let depSec = depParts[0]*3600 + depParts[1]*60 + (depParts[2]||0);
    let arrSec = arrParts[0]*3600 + arrParts[1]*60 + (arrParts[2]||0);
    if (arrSec < depSec) arrSec += 86400;
    const walkMin = Math.round((arrSec - depSec) / 60);
    let distStr = '';
    if (step.WalkDistanceMeters != null) {
        const d = step.WalkDistanceMeters;
        distStr = d >= 1000 ? `${(d/1000).toFixed(1)} km` : `${Math.round(d)} m`;
    } else if (step.FromStopCoords && step.ToStopCoords) {
        const toRad = (d) => d * Math.PI / 180;
        const lat1 = parseFloat(step.FromStopCoords.lat), lon1 = parseFloat(step.FromStopCoords.lon);
        const lat2 = parseFloat(step.ToStopCoords.lat), lon2 = parseFloat(step.ToStopCoords.lon);
        const dLat = toRad(lat2-lat1), dLon = toRad(lon2-lon1);
        const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;
        const distM = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        distStr = distM >= 1000 ? `${(distM/1000).toFixed(1)} km` : `${Math.round(distM)} m`;
    }

    return (
        <div className="itinerary-node">
            <div className="node-marker-row">
                <div className="node-time">{step.DepartureTime.slice(0,5)}</div>
                <div className="node-connector">
                    <div className={`node-dot ${isFirst ? 'origin' : 'transfer'}`}></div>
                    <div className="node-line-down"></div>
                </div>
                <div className="node-stop-name">{step.FromStop}</div>
            </div>

            <div className="node-leg-row">
                <div className="node-time-spacer"></div>
                <div className="node-connector-spacer">
                    <div className={`leg-line-visual ${!step.RouteId ? (isAddressWalk ? 'address-walk' : 'walk') : (isCarpoolLeg ? 'carpool' : 'transit')}`}></div>
                </div>
                <div className="node-leg-card">
                    <div className="leg-main">
                        <div className="leg-icon">
                            {!step.RouteId ? (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M13 4v2M13 18v2M12 9l-4 4 4 4"/></svg>
                            ) : isCarpoolLeg ? (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 17H3v-5l2-5h11l3 5h2v5h-2M7 17a2 2 0 104 0 2 2 0 00-4 0zM15 17a2 2 0 104 0 2 2 0 00-4 0z"/></svg>
                            ) : (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M6 20l-1 2M19 20l1 2M4 12h16M8 8V6a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
                            )}
                        </div>
                        <div className="leg-info-group">
                            <div className="leg-title">
                                {!step.RouteId
                                    ? (isAddressWalk ? `🚶 Walk ${step.FromAddress ? 'to' : 'from'} ${step.FromAddress ? step.ToStop : step.FromStop}` : `Walk to ${step.ToStop}`)
                                    : isCarpoolLeg ? `🚗 ${step.RouteId} to ${step.ToStop}` : `${step.RouteId} to ${step.ToStop}`}
                            </div>
                            {isCarpoolLeg && delaySec > 0 && (
                                <div className="leg-delay">⚠ Driver waits — {delayMin} min delay (arrives {step.ArrivalTime.slice(0,5)})</div>
                            )}
                            {step.RouteId ? (
                                <div className="leg-subtitle">
                                    {isCarpoolLeg ? 'Carpool • Shared ride' : `${step.ToStopId.split(':')[0]} Agency • Trip #${step.RouteLongId.split(':').pop()}`}
                                </div>
                            ) : (
                                <div className="leg-subtitle">
                                    🚶 {walkMin} min{distStr ? ` • ${distStr}` : ''}{step.WalkSource === 'osrm' ? ' • on-street' : ''}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {isLast && (
                <div className="node-marker-row exit">
                    <div className="node-time">{step.ArrivalTime.slice(0,5)}</div>
                    <div className="node-connector"><div className="node-dot destination"></div></div>
                    <div className="node-stop-name">{step.ToStop}</div>
                </div>
            )}
        </div>
    );
}

export default App;
