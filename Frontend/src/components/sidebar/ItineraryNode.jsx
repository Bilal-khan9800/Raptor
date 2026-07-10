import { parseTimeToSeconds } from '../../utils/time';

export default function ItineraryNode({ step, isFirst, isLast }) {
  const isCarpoolLeg = step.Mode === 'carpool' || step.AgencyId === 'CARPOOL';
  const isAddressWalk = Boolean(step.IsAddressLeg);
  const isNodeFallbackWalk = Boolean(step.IsNodeFallbackLeg);
  const isAccessWalk = isAddressWalk || isNodeFallbackWalk;
  const onDemandRecommended = Boolean(step.OnDemandRecommended);
  const delaySec = step.DelaySeconds || 0;
  const delayMin = Math.round(delaySec / 60);

  const depSec = parseTimeToSeconds(step.DepartureTime);
  let arrSec = parseTimeToSeconds(step.ArrivalTime);
  if (arrSec < depSec) arrSec += 86400;
  const walkMin = Math.round((arrSec - depSec) / 60);

  let distStr = '';
  if (step.WalkDistanceMeters != null) {
    const d = step.WalkDistanceMeters;
    distStr = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
  } else if (step.FromStopCoords && step.ToStopCoords) {
    const toRad = (d) => (d * Math.PI) / 180;
    const lat1 = parseFloat(step.FromStopCoords.lat);
    const lon1 = parseFloat(step.FromStopCoords.lon);
    const lat2 = parseFloat(step.ToStopCoords.lat);
    const lon2 = parseFloat(step.ToStopCoords.lon);
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    const distM = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    distStr = distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${Math.round(distM)} m`;
  }

  return (
    <div className="itinerary-node">
      <div className="node-marker-row">
        <div className="node-time">{step.DepartureTime.slice(0, 5)}</div>
        <div className="node-connector">
          <div className={`node-dot ${isFirst ? 'origin' : 'transfer'}`} />
          <div className="node-line-down" />
        </div>
        <div className="node-stop-name">{step.FromStop}</div>
      </div>

      <div className="node-leg-row">
        <div className="node-time-spacer" />
        <div className="node-connector-spacer">
          <div className={`leg-line-visual ${!step.RouteId ? (isAccessWalk ? 'address-walk' : 'walk') : (isCarpoolLeg ? 'carpool' : 'transit')}`} />
        </div>
        <div className="node-leg-card">
          <div className="leg-main">
            <div className="leg-icon">
              {!step.RouteId ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M13 4v2M13 18v2M12 9l-4 4 4 4" /></svg>
              ) : isCarpoolLeg ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 17H3v-5l2-5h11l3 5h2v5h-2M7 17a2 2 0 104 0 2 2 0 00-4 0zM15 17a2 2 0 104 0 2 2 0 00-4 0z" /></svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><rect x="4" y="8" width="16" height="12" rx="2" /><path d="M6 20l-1 2M19 20l1 2M4 12h16M8 8V6a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
              )}
            </div>
            <div className="leg-info-group">
              <div className="leg-title">
                {!step.RouteId
                  ? (isAddressWalk
                    ? `🚶 Walk ${step.FromAddress ? 'to' : 'from'} ${step.FromAddress ? step.ToStop : step.FromStop}`
                    : `Walk to ${step.ToStop}`)
                  : isCarpoolLeg
                    ? `🚗 ${step.RouteId} to ${step.ToStop}`
                    : `${step.RouteId} to ${step.ToStop}`}
              </div>
              {isCarpoolLeg && delaySec > 0 && (
                <div className="leg-delay">
                  ⚠ Driver waits — {delayMin} min delay (arrives {step.ArrivalTime.slice(0, 5)})
                </div>
              )}
              {!step.RouteId && onDemandRecommended && (
                <div className="leg-ondemand">
                  🚗 Long walk — consider requesting a ride
                </div>
              )}
              {step.RouteId ? (
                <div className="leg-subtitle">
                  {isCarpoolLeg
                    ? 'Carpool • Shared ride'
                    : `${step.ToStopId.split(':')[0]} Agency • Trip #${step.RouteLongId.split(':').pop()}`}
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
          <div className="node-time">{step.ArrivalTime.slice(0, 5)}</div>
          <div className="node-connector"><div className="node-dot destination" /></div>
          <div className="node-stop-name">{step.ToStop}</div>
        </div>
      )}
    </div>
  );
}
