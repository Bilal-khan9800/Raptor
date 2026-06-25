import axios from 'axios';
import { API_BASE } from '../config';
import { normalizeDeparture } from '../utils/time';

export async function fetchServerStatus() {
  const { data } = await axios.get(`${API_BASE}/status`);
  return data;
}

export async function fetchWindowForDeparture(departure) {
  const { data } = await axios.get(`${API_BASE}/window-for-departure`, {
    params: { departure: normalizeDeparture(departure) },
  });
  return data;
}

export async function searchRoutes(payload) {
  const { data } = await axios.post(`${API_BASE}/route-by-coords`, payload);
  return data;
}

export async function reverseGeocode(lat, lon) {
  const { data } = await axios.post(`${API_BASE}/places/reverse`, { lat, lon });
  return data;
}

export async function placesAutocomplete(input, sessionToken, limit = 8) {
  const { data } = await axios.post(`${API_BASE}/places/autocomplete`, {
    input,
    session_token: sessionToken,
    limit,
  });
  return data;
}

export async function placesDetails(placeId, sessionToken) {
  const { data } = await axios.post(`${API_BASE}/places/details`, {
    place_id: placeId,
    session_token: sessionToken,
  });
  return data;
}

export async function placesGeocode(address) {
  const { data } = await axios.post(`${API_BASE}/places/geocode`, { address });
  return data;
}

export async function fetchCarpoolRides() {
  const { data } = await axios.get(`${API_BASE}/carpool/rides`);
  return Array.isArray(data) ? data : [];
}

export async function offerCarpool(payload) {
  const { data } = await axios.post(`${API_BASE}/carpool/offer`, payload);
  return data;
}

export async function cancelCarpoolRide(rideId) {
  await axios.delete(`${API_BASE}/carpool/rides/${rideId}`);
}

export async function fetchMapNodesGeoJSON() {
  const [stopsRes, nodesRes, linksRes] = await Promise.all([
    axios.get(`${API_BASE}/all-stops-geojson`),
    axios.get(`${API_BASE}/system-nodes-geojson`),
    axios.get(`${API_BASE}/system-node-links-geojson`),
  ]);
  return { stops: stopsRes.data, nodes: nodesRes.data, links: linksRes.data };
}
