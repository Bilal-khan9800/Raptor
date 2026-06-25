import { ORIGIN_COLOR, DESTINATION_COLOR } from '../../constants/endpoints';

export default function LegendSwatch({ type }) {
  switch (type) {
    case 'dot-agency':
      return <span className="legend-swatch legend-swatch--dot" style={{ background: '#11b4da' }} />;
    case 'dot-system':
      return <span className="legend-swatch legend-swatch--dot" style={{ background: '#f5a623' }} />;
    case 'dot-origin':
      return <span className="legend-swatch legend-swatch--dot" style={{ background: ORIGIN_COLOR }} />;
    case 'dot-destination':
      return <span className="legend-swatch legend-swatch--dot" style={{ background: DESTINATION_COLOR }} />;
    case 'line-system-link':
      return (
        <span className="legend-swatch legend-swatch--line">
          <svg width="28" height="10" aria-hidden="true">
            <line x1="0" y1="5" x2="28" y2="5" stroke="#f5a623" strokeWidth="2" strokeDasharray="3 3" />
          </svg>
        </span>
      );
    case 'line-walk':
      return (
        <span className="legend-swatch legend-swatch--line">
          <svg width="28" height="10" aria-hidden="true">
            <line x1="0" y1="5" x2="28" y2="5" stroke="#888888" strokeWidth="2.5" strokeDasharray="2 3" />
          </svg>
        </span>
      );
    case 'line-transit':
      return (
        <span className="legend-swatch legend-swatch--line">
          <svg width="28" height="10" aria-hidden="true">
            <line x1="0" y1="5" x2="28" y2="5" stroke="#00f2fe" strokeWidth="3" />
          </svg>
        </span>
      );
    case 'dot-cluster':
      return <span className="legend-swatch legend-swatch--cluster">12</span>;
    default:
      return null;
  }
}
