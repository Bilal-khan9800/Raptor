import mapboxgl from 'mapbox-gl';
import { ORIGIN_COLOR, DESTINATION_COLOR } from '../constants/endpoints';

export function createAddressPinElement(which) {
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
  return el;
}

export function createEndpointDotElement(which) {
  const el = document.createElement('div');
  el.className = `endpoint-node-marker ${which}`;
  return el;
}

export function createTransferMarkerElement() {
  const el = document.createElement('div');
  el.className = 'marker transfer';
  el.style.width = '14px';
  el.style.height = '14px';
  return el;
}

export function createCarpoolStopMarkerElement() {
  const el = document.createElement('div');
  el.style.cssText =
    'width:11px;height:11px;border-radius:50%;background:#38ef7d;border:2px solid #11998e;box-shadow:0 0 6px rgba(56,239,125,0.7)';
  return el;
}

export function placeMarker(map, { element, lng, lat, anchor = 'center', popupHtml, zIndex }) {
  const marker = new mapboxgl.Marker({ element, anchor }).setLngLat([lng, lat]);
  if (popupHtml) {
    marker.setPopup(new mapboxgl.Popup({ offset: anchor === 'bottom' ? 25 : 15 }).setHTML(popupHtml));
  }
  marker.addTo(map);
  if (zIndex != null) marker.getElement().style.zIndex = String(zIndex);
  return marker;
}

export function removeMarker(marker) {
  marker?.remove();
}

export function removeMarkers(markers) {
  markers.forEach(removeMarker);
}
