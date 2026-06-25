import { useState } from 'react';

export default function MapPanel({ title, icon, children, className = '' }) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className={`map-panel ${className} ${collapsed ? 'is-collapsed' : ''}`}>
      <button
        type="button"
        className="map-panel-header"
        onClick={() => setCollapsed((c) => !c)}
        aria-expanded={!collapsed}
      >
        <span className="map-panel-title">
          {icon}
          {title}
        </span>
        <span className="map-panel-chevron">{collapsed ? '▼' : '▲'}</span>
      </button>
      {!collapsed && children}
    </div>
  );
}
