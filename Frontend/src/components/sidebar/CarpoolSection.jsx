export default function CarpoolSection({
  modalOpen,
  onCloseModal,
  source,
  target,
  depTime,
  seats,
  submitting,
  activeRides,
  dropdownOpen,
  selectedRideId,
  onDepTimeChange,
  onSeatsChange,
  onOffer,
  onToggleDropdown,
  onSelectRide,
  onCancelRide,
}) {
  return (
    <>
      {modalOpen && (
        <div className="carpool-modal">
          <h3>Offer a carpool</h3>
          <div className="cp-row"><span>From</span><b>{source.stopName || '—'}</b></div>
          <div className="cp-row"><span>To</span><b>{target.stopName || '—'}</b></div>
          <div className="cp-row">
            <span>Departure</span>
            <input type="time" value={depTime} onChange={(e) => onDepTimeChange(e.target.value)} />
          </div>
          <div className="cp-row">
            <span>Seats</span>
            <input type="number" min="1" max="8" value={seats} onChange={(e) => onSeatsChange(e.target.value)} />
          </div>
          <div className="cp-actions">
            <button type="button" className="cp-cancel" onClick={onCloseModal} disabled={submitting}>Cancel</button>
            <button type="button" className="cp-submit" onClick={onOffer} disabled={submitting}>
              {submitting ? 'Creating…' : 'Create ride'}
            </button>
          </div>
        </div>
      )}

      {activeRides.length > 0 && (
        <div className="active-rides-dropdown">
          <button type="button" className="rides-dropdown-toggle" onClick={onToggleDropdown} aria-expanded={dropdownOpen}>
            <span>Active carpool rides ({activeRides.length})</span>
            <span className="dropdown-chevron">{dropdownOpen ? '▲' : '▼'}</span>
          </button>
          {dropdownOpen && (
            <div className="rides-dropdown-list">
              {activeRides.map((r) => (
                <div
                  key={r.ride_id}
                  role="button"
                  tabIndex={0}
                  className={`active-ride ${selectedRideId === r.ride_id ? 'selected' : ''}`}
                  onClick={() => onSelectRide(r.ride_id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectRide(r.ride_id);
                  }}
                >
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
                  <button type="button" className="ar-cancel" onClick={(e) => onCancelRide(r.ride_id, e)}>Cancel</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
