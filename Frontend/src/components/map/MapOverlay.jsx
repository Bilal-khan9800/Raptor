import MapLegend from './MapLegend';
import MapInstructions from './MapInstructions';

export default function MapOverlay() {
  return (
    <div className="map-overlay-stack">
      <MapLegend />
      <MapInstructions />
    </div>
  );
}
