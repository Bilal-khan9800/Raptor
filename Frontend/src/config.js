import mapboxgl from 'mapbox-gl';

export const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;
if (!MAPBOX_TOKEN) {
  console.error('Mapbox Token not found. Please set VITE_MAPBOX_TOKEN in your .env file.');
}
mapboxgl.accessToken = MAPBOX_TOKEN;

export const API_HOST = (import.meta.env.VITE_RAPTOR_API_URL || 'http://127.0.0.1:5004').replace(/\/$/, '');
export const API_BASE = `${API_HOST}/api`;

export const MAP_DEFAULT_CENTER = [-122.27163, 37.803482];
export const MAP_DEFAULT_ZOOM = 10;
