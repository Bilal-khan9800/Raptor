import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import './config';
import { EMPTY_ENDPOINT } from './constants/endpoints';
import { normalizeDeparture, formatCaliforniaClock } from './utils/time';
import {
  buildEndpointPayload,
  canSearchEndpoints,
  sortJourneys,
  buildRouteGeoJSON,
} from './utils/journey';
import {
  fetchServerStatus,
  fetchWindowForDeparture,
  searchRoutes,
  reverseGeocode,
  fetchCarpoolRides,
  offerCarpool,
  cancelCarpoolRide,
} from './api/raptorApi';
import { useMapbox } from './hooks/useMapbox';
import MapOverlay from './components/map/MapOverlay';
import EndpointPicker, { createEmptyEndpoint } from './components/sidebar/EndpointPicker';
import TimeDisplay from './components/sidebar/TimeDisplay';
import ErrorAlert from './components/sidebar/ErrorAlert';
import CarpoolSection from './components/sidebar/CarpoolSection';
import JourneyCard from './components/sidebar/JourneyCard';

export default function App() {
  const [source, setSource] = useState(EMPTY_ENDPOINT);
  const [target, setTarget] = useState(EMPTY_ENDPOINT);
  const [focusedEndpoint, setFocusedEndpoint] = useState('source');

  const [journeys, setJourneys] = useState(null);
  const [selectedJourneyIndex, setSelectedJourneyIndex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [searchWindow, setSearchWindow] = useState('--:-- - --:--');
  const [windowAnchor, setWindowAnchor] = useState('--:--');
  const [leaveNow, setLeaveNow] = useState(false);
  const [departureInput, setDepartureInput] = useState('17:00');
  const [activeDeparture, setActiveDeparture] = useState('17:00');
  const [serviceDate, setServiceDate] = useState('----/--/--');
  const [placesEnabled, setPlacesEnabled] = useState(false);
  const [times, setTimes] = useState({ calif: '', local: '' });
  const departureInitializedRef = useRef(false);

  const [carpoolModalOpen, setCarpoolModalOpen] = useState(false);
  const [carpoolDepTime, setCarpoolDepTime] = useState('19:00');
  const [carpoolSeats, setCarpoolSeats] = useState(4);
  const [carpoolSubmitting, setCarpoolSubmitting] = useState(false);
  const [activeRides, setActiveRides] = useState([]);
  const [ridesDropdownOpen, setRidesDropdownOpen] = useState(false);
  const [selectedRideId, setSelectedRideId] = useState(null);

  const stateRef = useRef({ source, target, focusedEndpoint });
  useEffect(() => {
    stateRef.current = { source, target, focusedEndpoint };
  }, [source, target, focusedEndpoint]);

  const selectedJourney = useMemo(() => {
    if (journeys && selectedJourneyIndex !== null) return journeys[selectedJourneyIndex];
    return null;
  }, [journeys, selectedJourneyIndex]);

  const routeGeoJSON = useMemo(() => buildRouteGeoJSON(selectedJourney), [selectedJourney]);

  const {
    mapContainer,
    map,
    flyTo,
    reloadMapNodes,
    clearAllMarkers,
    clearCarpoolDisplay,
  } = useMapbox({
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
  });

  const departureDirty = useMemo(
    () => normalizeDeparture(departureInput) !== normalizeDeparture(activeDeparture),
    [departureInput, activeDeparture],
  );

  const canSearch = useMemo(() => canSearchEndpoints(source, target), [source, target]);

  const updateTimeLogic = useCallback(() => {
    const now = new Date();
    setTimes({
      calif: formatCaliforniaClock(now),
      local: now.toTimeString().split(' ')[0],
    });
  }, []);

  const fetchStatusLogic = useCallback(async () => {
    try {
      const data = await fetchServerStatus();
      const isLeaveNow = Boolean(data?.leave_now);
      setLeaveNow(isLeaveNow);

      if (isLeaveNow) {
        if (data?.search_window) setSearchWindow(data.search_window);
        if (data?.window_anchor) setWindowAnchor(data.window_anchor);
      } else if (!departureInitializedRef.current) {
        const dep = normalizeDeparture(data?.default_departure || data?.search_departure || '17:00');
        setDepartureInput(dep);
        setActiveDeparture(dep);
        if (data?.search_window) setSearchWindow(data.search_window);
        if (data?.window_anchor) setWindowAnchor(data.window_anchor);
        departureInitializedRef.current = true;
      }

      if (data?.california_date) setServiceDate(data.california_date);
      setPlacesEnabled(Boolean(data?.places_enabled));
      if (data?.data_loaded) reloadMapNodes();
    } catch (e) {
      console.error('Status fetch failed', e);
    }
  }, [reloadMapNodes]);

  const refreshCarpoolRides = useCallback(async () => {
    try {
      const rides = await fetchCarpoolRides();
      setActiveRides(rides.filter((r) => r.status === 'active'));
    } catch (err) {
      console.error('Failed to load carpool rides', err);
      setActiveRides([]);
    }
  }, []);

  useEffect(() => {
    updateTimeLogic();
    fetchStatusLogic();
    refreshCarpoolRides();
    const timer = setInterval(updateTimeLogic, 1000);
    const statusTimer = setInterval(fetchStatusLogic, 30000);
    return () => {
      clearInterval(timer);
      clearInterval(statusTimer);
    };
  }, [updateTimeLogic, fetchStatusLogic, refreshCarpoolRides]);

  const handleUpdateDeparture = async () => {
    const normalized = normalizeDeparture(departureInput);
    if (!normalized || normalized === normalizeDeparture(activeDeparture)) return;
    try {
      const data = await fetchWindowForDeparture(normalized);
      setDepartureInput(normalized);
      setActiveDeparture(normalized);
      if (data?.search_window) setSearchWindow(data.search_window);
      if (data?.window_anchor) setWindowAnchor(data.window_anchor);
      setError(null);
    } catch (e) {
      console.error('Failed to update departure window', e);
      setError(e.response?.data?.error || 'Invalid departure time. Use HH:MM.');
    }
  };

  const handleClear = () => {
    setSource(EMPTY_ENDPOINT);
    setTarget(EMPTY_ENDPOINT);
    setFocusedEndpoint('source');
    setJourneys(null);
    setSelectedJourneyIndex(null);
    setError(null);
    setSelectedRideId(null);
    clearAllMarkers();
  };

  const setMode = (which, mode) => {
    const setter = which === 'source' ? setSource : setTarget;
    setter(createEmptyEndpoint(mode));
    if (which === 'source' && mode === 'node') setFocusedEndpoint('source');
    else if (which === 'target' && mode === 'node') setFocusedEndpoint('target');
  };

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
        setter((prev) => ({
          ...prev,
          coords: { lat, lon },
          address: prev.address || 'Current location',
          placeId: null,
        }));
        try {
          const r = await reverseGeocode(lat, lon);
          if (r?.address) setter((prev) => ({ ...prev, address: r.address }));
        } catch {
          /* ignore */
        }
        flyTo(lat, lon, 14);
      },
      (err) => setError(`Geolocation failed: ${err.message}`),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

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

      const payload = { source: srcPayload, target: tgtPayload };
      if (!leaveNow && activeDeparture) {
        payload.earliest_dep = `${normalizeDeparture(activeDeparture)}:00`;
      }

      const data = await searchRoutes(payload);
      const results = sortJourneys(data?.journeys || []);
      if (results.length === 0) {
        setError('No optimal routes found. Try widening the time window or moving the pin.');
        return;
      }

      setJourneys(results);
      setSelectedJourneyIndex(0);

      const firstStep = results[0][0];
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
      setError(err.response?.data?.error || 'Failed to calculate route. Ensure the backend server is active.');
    } finally {
      setLoading(false);
    }
  };

  const handleOfferCarpool = async () => {
    if (source.mode !== 'node' || target.mode !== 'node') {
      setError('Carpool requires both endpoints to be GTFS stops (node mode).');
      return;
    }
    if (!source.stopId || !target.stopId) {
      setError('Pick origin and destination stops first.');
      return;
    }
    setCarpoolSubmitting(true);
    setError(null);
    try {
      const ride = await offerCarpool({
        origin_stop_id: source.stopId,
        destination_stop_id: target.stopId,
        departure_time: carpoolDepTime,
        seats: Number(carpoolSeats) || 4,
      });
      setActiveRides((prev) => [...prev.filter((r) => r.ride_id !== ride.ride_id), ride]);
      setCarpoolModalOpen(false);
      setRidesDropdownOpen(true);
      setSelectedRideId(null);
      clearCarpoolDisplay();
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to create carpool ride');
    } finally {
      setCarpoolSubmitting(false);
    }
  };

  const handleSelectRide = (rideId) => {
    setSelectedRideId((cur) => (cur === rideId ? null : rideId));
  };

  const handleCancelRide = async (rideId, e) => {
    e?.stopPropagation();
    try {
      await cancelCarpoolRide(rideId);
      setActiveRides((prev) => prev.filter((r) => r.ride_id !== rideId));
      if (selectedRideId === rideId) setSelectedRideId(null);
    } catch (err) {
      console.error('Failed to cancel ride', err);
    }
  };

  return (
    <div className="app-container">
      <div className="sidebar">
        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
          <h1>RAPTOR</h1>
          <TimeDisplay
            times={times}
            searchWindow={searchWindow}
            windowAnchor={windowAnchor}
            leaveNow={leaveNow}
            departureInput={departureInput}
            departureDirty={departureDirty}
            serviceDate={serviceDate}
            onDepartureChange={setDepartureInput}
            onUpdateDeparture={handleUpdateDeparture}
          />
        </motion.div>

        <EndpointPicker
          label="Source Location"
          endpoint={source}
          setEndpoint={setSource}
          focused={focusedEndpoint === 'source'}
          setFocused={() => setFocusedEndpoint('source')}
          setMode={(m) => setMode('source', m)}
          onGeolocate={() => handleGeolocate('source')}
          placesEnabled={placesEnabled}
          onCoordsResolved={flyTo}
        />

        <EndpointPicker
          label="Target Location"
          endpoint={target}
          setEndpoint={setTarget}
          focused={focusedEndpoint === 'target'}
          setFocused={() => setFocusedEndpoint('target')}
          setMode={(m) => setMode('target', m)}
          onGeolocate={() => handleGeolocate('target')}
          placesEnabled={placesEnabled}
          onCoordsResolved={flyTo}
        />

        <div className="button-group">
          <button type="button" className="search-button" onClick={handleSearch} disabled={loading || !canSearch}>
            {loading ? 'Searching…' : 'Find Route'}
          </button>
          <button
            type="button"
            className="carpool-button"
            onClick={() => setCarpoolModalOpen(true)}
            disabled={source.mode !== 'node' || target.mode !== 'node' || !source.stopId || !target.stopId}
            title={
              source.mode !== 'node' || target.mode !== 'node'
                ? 'Carpool offers require both ends to be GTFS stops (node mode)'
                : 'Offer a carpool from source to target'
            }
          >
            Offer Carpool
          </button>
          <button type="button" className="clear-button" onClick={handleClear}>Clear</button>
        </div>

        <CarpoolSection
          modalOpen={carpoolModalOpen}
          onCloseModal={() => setCarpoolModalOpen(false)}
          source={source}
          target={target}
          depTime={carpoolDepTime}
          seats={carpoolSeats}
          submitting={carpoolSubmitting}
          activeRides={activeRides}
          dropdownOpen={ridesDropdownOpen}
          selectedRideId={selectedRideId}
          onDepTimeChange={setCarpoolDepTime}
          onSeatsChange={setCarpoolSeats}
          onOffer={handleOfferCarpool}
          onToggleDropdown={() => setRidesDropdownOpen((o) => !o)}
          onSelectRide={handleSelectRide}
          onCancelRide={handleCancelRide}
        />

        <ErrorAlert message={error} />

        <div className="journey-list">
          {journeys?.map((journey, idx) => (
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
        <MapOverlay />
      </div>
    </div>
  );
}
