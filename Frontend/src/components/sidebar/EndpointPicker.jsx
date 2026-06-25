import { EMPTY_ENDPOINT } from '../../constants/endpoints';
import AddressInput from './AddressInput';

export default function EndpointPicker({
  label,
  endpoint,
  setEndpoint,
  focused,
  setFocused,
  setMode,
  onGeolocate,
  placesEnabled,
  onCoordsResolved,
}) {
  const isAddress = endpoint.mode === 'address';
  const isNode = endpoint.mode === 'node';

  return (
    <div
      className={`form-group endpoint-picker ${isNode ? 'endpoint-picker--node' : ''}`}
      onClick={() => isNode && setFocused()}
    >
      <div className="endpoint-header">
        <label className={isNode ? 'endpoint-label--clickable' : ''}>{label}</label>
        <div className="mode-toggle" role="tablist" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`mode-btn ${isNode ? 'active' : ''}`}
            onClick={() => setMode('node')}
            role="tab"
            aria-selected={isNode}
          >
            Stop
          </button>
          <button
            type="button"
            className={`mode-btn ${isAddress ? 'active' : ''}`}
            onClick={() => setMode('address')}
            role="tab"
            aria-selected={isAddress}
          >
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
          <AddressInput
            endpoint={endpoint}
            setEndpoint={setEndpoint}
            onGeolocate={onGeolocate}
            placesEnabled={placesEnabled}
            onCoordsResolved={onCoordsResolved}
            onFocus={setFocused}
            focused={focused}
          />
        </div>
      )}
    </div>
  );
}

export function createEmptyEndpoint(mode = 'node') {
  return { ...EMPTY_ENDPOINT, mode };
}
