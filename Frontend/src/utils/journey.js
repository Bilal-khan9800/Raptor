import { parseTimeToSeconds } from './time';

export function buildEndpointPayload(ep) {
  if (ep.mode === 'node') return { stop_id: ep.stopId };
  if (!ep.coords) return null;
  return { lat: ep.coords.lat, lon: ep.coords.lon, address: ep.address || null };
}

export function canSearchEndpoints(source, target) {
  const ok = (ep) => (ep.mode === 'node' ? Boolean(ep.stopId) : Boolean(ep.coords));
  return ok(source) && ok(target);
}

export function sortJourneys(journeys) {
  const metrics = (j) => {
    if (!j?.length) return { dep: 999999, dur: 999999 };
    let startSec = parseTimeToSeconds(j[0].DepartureTime);
    let endSec = parseTimeToSeconds(j[j.length - 1].ArrivalTime);
    if (endSec < startSec) endSec += 86400;
    return { dep: startSec, dur: endSec - startSec };
  };

  return [...journeys].sort((a, b) => {
    const mA = metrics(a);
    const mB = metrics(b);
    if (mA.dep !== mB.dep) return mA.dep - mB.dep;
    return mA.dur - mB.dur;
  });
}

export function buildRouteGeoJSON(journey) {
  if (!journey) return null;

  const features = journey.map((step) => {
    const start = [parseFloat(step.FromStopCoords.lon), parseFloat(step.FromStopCoords.lat)];
    const end = [parseFloat(step.ToStopCoords.lon), parseFloat(step.ToStopCoords.lat)];
    let coordinates = [start, end];
    if (step.Shape?.length > 0) {
      coordinates = step.Shape.map((pt) => [pt[1], pt[0]]);
    }
    const isCarpool = step.Mode === 'carpool' || step.AgencyId === 'CARPOOL';
    const isAccessWalk = Boolean(step.IsAddressLeg || step.IsNodeFallbackLeg);
    return {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates },
      properties: {
        isWalk: !step.RouteId && !isAccessWalk,
        isAddressWalk: isAccessWalk,
        isCarpool,
      },
    };
  });

  return { type: 'FeatureCollection', features };
}

export function extractTransferStops(journey) {
  if (!journey) return [];

  const stops = [];
  const seen = new Set();

  journey.forEach((step, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === journey.length - 1;

    if (!step.IsAddressLeg || !step.FromAddress) {
      if (!seen.has(step.FromStopId) && step.FromStopId !== '__ADDRESS__' && !isFirst) {
        stops.push({ id: step.FromStopId, name: step.FromStop, coords: step.FromStopCoords });
        seen.add(step.FromStopId);
      }
    }
    if (!step.IsAddressLeg || !step.ToAddress) {
      if (!seen.has(step.ToStopId) && step.ToStopId !== '__ADDRESS__' && !isLast) {
        stops.push({ id: step.ToStopId, name: step.ToStop, coords: step.ToStopCoords });
        seen.add(step.ToStopId);
      }
    }
  });

  return stops;
}
