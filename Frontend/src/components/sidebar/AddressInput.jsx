import { useState, useEffect, useRef, useCallback } from 'react';
import {
  placesAutocomplete,
  placesDetails,
  placesGeocode,
} from '../../api/raptorApi';
import { newSessionToken } from '../../utils/session';

export default function AddressInput({
  endpoint,
  setEndpoint,
  onGeolocate,
  placesEnabled,
  onCoordsResolved,
  onFocus,
  focused,
}) {
  const [text, setText] = useState(endpoint.address || '');
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loadingSuggest, setLoadingSuggest] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [suggestError, setSuggestError] = useState(null);
  const [activeIdx, setActiveIdx] = useState(-1);
  const sessionTokenRef = useRef(newSessionToken());
  const debounceRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    setText(endpoint.address || '');
  }, [endpoint.address]);

  useEffect(() => {
    const onDoc = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const applyCoords = useCallback((d) => {
    if (d?.lat == null || d?.lon == null) return false;
    setEndpoint((prev) => ({
      ...prev,
      coords: { lat: d.lat, lon: d.lon },
      address: d.address || prev.address,
      placeId: d.place_id || prev.placeId,
    }));
    onCoordsResolved?.(d.lat, d.lon);
    return true;
  }, [setEndpoint, onCoordsResolved]);

  const runAutocomplete = useCallback(async (q) => {
    if (!q || q.trim().length < 3) {
      setSuggestions([]);
      setSuggestError(null);
      return;
    }
    if (!placesEnabled) {
      setSuggestions([]);
      setSuggestError('Google API key not configured on backend.');
      return;
    }
    setLoadingSuggest(true);
    setSuggestError(null);
    try {
      const res = await placesAutocomplete(q, sessionTokenRef.current);
      const list = res?.suggestions || [];
      setSuggestions(list);
      setShowDropdown(list.length > 0);
      setActiveIdx(-1);
      if (list.length === 0 && res?.error) setSuggestError(res.error);
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Autocomplete failed';
      console.warn('autocomplete failed', msg);
      setSuggestions([]);
      setSuggestError(msg);
    } finally {
      setLoadingSuggest(false);
    }
  }, [placesEnabled]);

  const resolvePlaceId = useCallback(async (placeId, label) => {
    setResolving(true);
    setSuggestError(null);
    try {
      const r = await placesDetails(placeId, sessionTokenRef.current);
      if (r?.error) throw new Error(r.error);
      applyCoords(r);
      setText(r.address || label);
      setEndpoint((prev) => ({ ...prev, address: r.address || label, placeId }));
    } catch (err) {
      setSuggestError(err.response?.data?.error || err.message || 'Could not resolve address');
    } finally {
      setResolving(false);
      sessionTokenRef.current = newSessionToken();
    }
  }, [applyCoords, setEndpoint]);

  const resolveTypedAddress = useCallback(async (addressText) => {
    const q = (addressText || '').trim();
    if (q.length < 3) return;
    setResolving(true);
    setSuggestError(null);
    setShowDropdown(false);
    try {
      const r = await placesGeocode(q);
      if (r?.error) throw new Error(r.error);
      applyCoords(r);
      setText(r.address || q);
      setEndpoint((prev) => ({
        ...prev,
        address: r.address || q,
        placeId: r.place_id || null,
      }));
    } catch (err) {
      setSuggestError(err.response?.data?.error || err.message || 'Address not found');
    } finally {
      setResolving(false);
    }
  }, [applyCoords, setEndpoint]);

  const onChange = (e) => {
    const v = e.target.value;
    setText(v);
    setEndpoint((prev) => ({ ...prev, address: v, coords: null, placeId: null }));
    setSuggestError(null);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => runAutocomplete(v), 280);
  };

  const onPick = async (s) => {
    setShowDropdown(false);
    const label = s.description || `${s.primary} ${s.secondary}`.trim();
    setText(label);
    setEndpoint((prev) => ({ ...prev, address: label, placeId: s.place_id, coords: null }));
    await resolvePlaceId(s.place_id, label);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (showDropdown && suggestions.length > 0) {
        const pick = activeIdx >= 0 ? suggestions[activeIdx] : suggestions[0];
        onPick(pick);
      } else if (text.trim().length >= 3) {
        resolveTypedAddress(text);
      }
      return;
    }
    if (!showDropdown || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(suggestions.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Escape') {
      setShowDropdown(false);
    }
  };

  return (
    <div className={`address-input-wrap ${showDropdown ? 'dropdown-open' : ''}`} ref={containerRef}>
      <div className="address-row">
        <div className={`address-input-shell ${focused ? 'focused' : ''}`}>
          <svg className="address-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            className="address-input"
            value={text}
            placeholder={placesEnabled ? 'Type address — pick a suggestion or press Enter' : 'Configure GOOGLE_MAPS_API_KEY on backend'}
            onChange={onChange}
            onFocus={() => {
              onFocus?.();
              if (suggestions.length > 0) setShowDropdown(true);
              else if (text.trim().length >= 3) runAutocomplete(text);
            }}
            onKeyDown={onKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
          {(loadingSuggest || resolving) && <div className="address-spinner" />}
        </div>
        <button type="button" className="geolocate-btn" onClick={onGeolocate} title="Use my current GPS location">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
      </div>

      {endpoint.coords && (
        <div className="address-coords">
          <span className="coord-dot resolved" />
          {endpoint.address || `Pinned at ${endpoint.coords.lat.toFixed(5)}, ${endpoint.coords.lon.toFixed(5)}`}
        </div>
      )}

      {suggestError && <div className="address-error">{suggestError}</div>}

      {showDropdown && suggestions.length > 0 && (
        <div className="address-dropdown" role="listbox">
          {suggestions.map((s, i) => (
            <div
              key={s.place_id}
              role="option"
              aria-selected={i === activeIdx}
              className={`addr-suggest ${i === activeIdx ? 'active' : ''}`}
              onMouseEnter={() => setActiveIdx(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(s);
              }}
            >
              <div className="addr-primary">{s.primary || s.description}</div>
              {s.secondary && <div className="addr-secondary">{s.secondary}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
