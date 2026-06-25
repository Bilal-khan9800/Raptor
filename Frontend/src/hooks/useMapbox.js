import { useEffect, useRef, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { API_HOST, MAP_DEFAULT_CENTER, MAP_DEFAULT_ZOOM } from '../config';
import { reverseGeocode } from '../api/raptorApi';
import {
  loadMapNodesOnMap,
  setupMapLayers,
  updateAgencyStopFilter,
  setRouteGeoJSON,
  clearCarpoolSource,
} from '../map/mapSetup';
import {
  createAddressPinElement,
  createEndpointDotElement,
  createTransferMarkerElement,
  createCarpoolStopMarkerElement,
  placeMarker,
  removeMarker,
  removeMarkers,
} from '../map/markers';
import { buildRouteGeoJSON, extractTransferStops } from '../utils/journey';

function resolveReceiver(focus, source, target, mode) {
  let receiver = focus || 'source';
  if (source.mode !== mode && target.mode !== mode) return null;
  if (source.mode !== mode) receiver = 'target';
  else if (target.mode !== mode) receiver = 'source';
  return receiver;
}

export function useMapbox({
  stateRef,
  source,
  target,
  selectedJourney,
  routeGeoJSON,
  selectedRideId,
  activeRides,
  setSource,
  setTarget,
  setJourneys,
  setSelectedJourneyIndex,
}) {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const journeyMarkersRef = useRef([]);
  const addressPinsRef = useRef({ source: null, target: null });
  const endpointNodeMarkersRef = useRef({ source: null, target: null });
  const carpoolMarkersRef = useRef([]);

  const flyTo = useCallback((lat, lon, zoom = 14) => {
    map.current?.flyTo({ center: [lon, lat], zoom, duration: 900 });
  }, []);

  const clearRouteLayer = useCallback(() => {
    setRouteGeoJSON(map.current, null);
    removeMarkers(journeyMarkersRef.current);
    journeyMarkersRef.current = [];
  }, []);

  const clearCarpoolDisplay = useCallback(() => {
    removeMarkers(carpoolMarkersRef.current);
    carpoolMarkersRef.current = [];
    clearCarpoolSource(map.current);
  }, []);

  useEffect(() => {
    if (map.current) return;

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/dark-v11',
      center: MAP_DEFAULT_CENTER,
      zoom: MAP_DEFAULT_ZOOM,
    });

    map.current.on('load', () => {
      setupMapLayers(map.current, {
        onAgencyStopClick: (feature) => {
          const { id, name, agency } = feature.properties;
          const { source: sCur, target: tCur, focusedEndpoint: focus } = stateRef.current;
          const receiver = resolveReceiver(focus, sCur, tCur, 'node');
          if (!receiver) return;

          const patch = {
            stopId: id,
            stopName: `${name} (${agency})`,
            coords: {
              lat: feature.geometry.coordinates[1],
              lon: feature.geometry.coordinates[0],
            },
          };
          if (receiver === 'source') setSource((prev) => ({ ...prev, ...patch }));
          else setTarget((prev) => ({ ...prev, ...patch }));
          setJourneys(null);
          setSelectedJourneyIndex(null);
        },
        onMapBackgroundClick: (lat, lon) => {
          const { source: sCur, target: tCur, focusedEndpoint: focus } = stateRef.current;
          const receiver = resolveReceiver(focus, sCur, tCur, 'address');
          if (!receiver) return;

          const patch = {
            coords: { lat, lon },
            address: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
            placeId: null,
          };
          const setter = receiver === 'source' ? setSource : setTarget;
          setter((prev) => ({ ...prev, ...patch }));
          setJourneys(null);
          setSelectedJourneyIndex(null);

          reverseGeocode(lat, lon)
            .then((r) => {
              if (r?.address) setter((prev) => ({ ...prev, address: r.address }));
            })
            .catch(() => {});
        },
      });

      loadMapNodesOnMap(map.current);
    });
  }, [setSource, setTarget, setJourneys, setSelectedJourneyIndex, stateRef]);

  const syncAddressPin = useCallback((which, endpoint) => {
    if (endpoint.mode === 'address' && endpoint.coords) {
      removeMarker(addressPinsRef.current[which]);
      const label = which === 'source' ? 'Origin' : 'Destination';
      addressPinsRef.current[which] = placeMarker(map.current, {
        element: createAddressPinElement(which),
        lng: endpoint.coords.lon,
        lat: endpoint.coords.lat,
        anchor: 'bottom',
        popupHtml: `<b>${label}</b><br/>${endpoint.address || ''}`,
      });
    } else {
      removeMarker(addressPinsRef.current[which]);
      addressPinsRef.current[which] = null;
    }
  }, []);

  const syncEndpointNodeMarker = useCallback((which, endpoint) => {
    if (endpoint.mode === 'node' && endpoint.coords && endpoint.stopId) {
      removeMarker(endpointNodeMarkersRef.current[which]);
      const label = which === 'source' ? 'Origin' : 'Destination';
      endpointNodeMarkersRef.current[which] = placeMarker(map.current, {
        element: createEndpointDotElement(which),
        lng: endpoint.coords.lon,
        lat: endpoint.coords.lat,
        popupHtml: `<b>${label}</b><br/>${endpoint.stopName || ''}`,
        zIndex: which === 'source' ? 12 : 11,
      });
    } else {
      removeMarker(endpointNodeMarkersRef.current[which]);
      endpointNodeMarkersRef.current[which] = null;
    }
  }, []);

  useEffect(() => {
    syncAddressPin('source', source);
  }, [source, syncAddressPin]);

  useEffect(() => {
    syncAddressPin('target', target);
  }, [target, syncAddressPin]);

  useEffect(() => {
    syncEndpointNodeMarker('source', source);
  }, [source, syncEndpointNodeMarker]);

  useEffect(() => {
    syncEndpointNodeMarker('target', target);
  }, [target, syncEndpointNodeMarker]);

  useEffect(() => {
    updateAgencyStopFilter(map.current, source, target);
  }, [source, target]);

  useEffect(() => {
    setRouteGeoJSON(map.current, routeGeoJSON);
    removeMarkers(journeyMarkersRef.current);
    journeyMarkersRef.current = [];

    extractTransferStops(selectedJourney).forEach((stop) => {
      if (!stop.coords) return;
      const marker = placeMarker(map.current, {
        element: createTransferMarkerElement(),
        lng: parseFloat(stop.coords.lon),
        lat: parseFloat(stop.coords.lat),
        popupHtml: `<b>${stop.name}</b>`,
      });
      journeyMarkersRef.current.push(marker);
    });
  }, [selectedJourney, routeGeoJSON]);

  useEffect(() => {
    if (!map.current) return;
    const src = map.current.getSource('carpool-rides-source');
    if (!src) return;

    removeMarkers(carpoolMarkersRef.current);
    carpoolMarkersRef.current = [];

    if (!selectedRideId) {
      clearCarpoolSource(map.current);
      return;
    }

    const ride = activeRides.find((r) => r.ride_id === selectedRideId);
    if (!ride?.shape || ride.shape.length < 2) {
      clearCarpoolSource(map.current);
      return;
    }

    src.setData({
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: ride.shape.map(([lat, lon]) => [lon, lat]) },
        properties: { ride_id: ride.ride_id, name: ride.route_name },
      }],
    });

    ride.stop_markers?.forEach((sm) => {
      if (sm.lat == null || sm.lon == null) return;
      const marker = placeMarker(map.current, {
        element: createCarpoolStopMarkerElement(),
        lng: sm.lon,
        lat: sm.lat,
        popupHtml: `<b>Carpool stop</b><br/>${sm.name}`,
      });
      carpoolMarkersRef.current.push(marker);
    });

    const bounds = new mapboxgl.LngLatBounds();
    ride.shape.forEach(([lat, lon]) => bounds.extend([lon, lat]));
    map.current.fitBounds(bounds, { padding: 70, duration: 900 });
  }, [selectedRideId, activeRides]);

  useEffect(() => {
    import('socket.io-client').then(({ io }) => {
      const socket = io(API_HOST, { transports: ['websocket'], reconnection: true });
      socket.on('sync_complete', () => {
        if (map.current) loadMapNodesOnMap(map.current);
      });
      return () => socket.disconnect();
    });
  }, []);

  const reloadMapNodes = useCallback(() => {
    if (map.current) loadMapNodesOnMap(map.current);
  }, []);

  const clearAllMarkers = useCallback(() => {
    clearRouteLayer();
    removeMarker(addressPinsRef.current.source);
    removeMarker(addressPinsRef.current.target);
    addressPinsRef.current = { source: null, target: null };
    removeMarker(endpointNodeMarkersRef.current.source);
    removeMarker(endpointNodeMarkersRef.current.target);
    endpointNodeMarkersRef.current = { source: null, target: null };
    clearCarpoolDisplay();
  }, [clearRouteLayer, clearCarpoolDisplay]);

  return {
    mapContainer,
    map,
    flyTo,
    reloadMapNodes,
    clearRouteLayer,
    clearCarpoolDisplay,
    clearAllMarkers,
  };
}

export { buildRouteGeoJSON };
