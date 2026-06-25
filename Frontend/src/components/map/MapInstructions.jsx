import { INSTRUCTION_STEPS } from '../../constants/mapContent';
import MapPanel from './MapPanel';

const instructionsIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M4 6h16M4 12h10M4 18h14" />
  </svg>
);

export default function MapInstructions() {
  return (
    <MapPanel title="How to use" icon={instructionsIcon} className="map-instructions">
      <ol className="map-instructions-list">
        {INSTRUCTION_STEPS.map((step) => (
          <li key={step.n} className="map-instructions-step">
            <span className="map-instructions-num">{step.n}</span>
            <div className="map-legend-text">
              <strong>{step.title}</strong>
              <span>{step.desc}</span>
            </div>
          </li>
        ))}
      </ol>
    </MapPanel>
  );
}
