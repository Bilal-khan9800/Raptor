export default function TimeDisplay({
  times,
  searchWindow,
  windowAnchor,
  leaveNow,
  departureInput,
  departureDirty,
  serviceDate,
  onDepartureChange,
  onUpdateDeparture,
}) {
  return (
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
              onChange={(e) => onDepartureChange(e.target.value)}
            />
            <button
              type="button"
              className="update-departure-button"
              onClick={onUpdateDeparture}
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
  );
}
