import { LEGEND_ITEMS } from '../../constants/mapContent';
import MapPanel from './MapPanel';
import LegendSwatch from './LegendSwatch';

const legendIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4M12 8h.01" />
  </svg>
);

export default function MapLegend() {
  return (
    <MapPanel title="Map legend" icon={legendIcon} className="map-legend">
      <ul className="map-legend-list">
        {LEGEND_ITEMS.map((item) => (
          <li key={item.title} className="map-legend-item">
            <LegendSwatch type={item.swatch} />
            <div className="map-legend-text">
              <strong>{item.title}</strong>
              <span>{item.desc}</span>
            </div>
          </li>
        ))}
      </ul>
    </MapPanel>
  );
}
