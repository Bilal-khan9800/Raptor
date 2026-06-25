import { fetchMapNodesGeoJSON } from '../api/raptorApi';

export function bindClusterClick(mapInstance, layerId, sourceId) {
  mapInstance.on('click', layerId, (e) => {
    const feature = e.features?.[0];
    if (!feature) return;
    const clusterId = feature.properties?.cluster_id;
    const source = mapInstance.getSource(sourceId);
    if (clusterId == null || !source?.getClusterExpansionZoom) return;
    source.getClusterExpansionZoom(clusterId, (err, zoom) => {
      if (err) return;
      mapInstance.easeTo({
        center: feature.geometry.coordinates,
        zoom: Math.min(zoom, 16),
        duration: 500,
      });
    });
  });
  mapInstance.on('mouseenter', layerId, () => {
    mapInstance.getCanvas().style.cursor = 'pointer';
  });
  mapInstance.on('mouseleave', layerId, () => {
    mapInstance.getCanvas().style.cursor = '';
  });
}

export async function loadMapNodesOnMap(mapInstance) {
  if (!mapInstance?.getSource('map-nodes')) return;

  try {
    const { stops, nodes, links } = await fetchMapNodesGeoJSON();

    const agencyFeatures = (stops?.features || []).map((feature) => ({
      ...feature,
      properties: { ...feature.properties, nodeType: 'AGENCY_STOP' },
    }));

    const systemFeatures = (nodes?.features || []).map((feature) => ({
      ...feature,
      properties: { ...feature.properties, nodeType: 'SYSTEM_NODE' },
    }));

    mapInstance.getSource('map-nodes').setData({
      type: 'FeatureCollection',
      features: [...agencyFeatures, ...systemFeatures],
    });

    if (mapInstance.getSource('system-node-links')) {
      mapInstance.getSource('system-node-links').setData(links);
    }
  } catch (err) {
    console.error('Failed to load map nodes', err);
  }
}

function showSystemNodeLinks(map, systemNodeId) {
  if (!systemNodeId) return;
  map.setPaintProperty('system-node-links-layer', 'line-opacity', 0.85);
  map.setFilter('system-node-links-layer', ['==', ['get', 'system_node_id'], systemNodeId]);
}

function hideSystemNodeLinks(map) {
  map.setPaintProperty('system-node-links-layer', 'line-opacity', 0);
  map.setFilter('system-node-links-layer', ['==', ['get', 'system_node_id'], '']);
}

export function setupMapLayers(map, handlers) {
  map.addSource('map-nodes', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterMaxZoom: 14,
    clusterRadius: 50,
  });

  map.addSource('system-node-links', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });

  map.addLayer({
    id: 'system-node-links-layer',
    type: 'line',
    source: 'system-node-links',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#f5a623',
      'line-width': 2,
      'line-opacity': 0,
      'line-dasharray': [1, 2],
    },
  });

  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'map-nodes',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#51bbd6',
      'circle-radius': ['step', ['get', 'point_count'], 15, 100, 20, 750, 25],
      'circle-opacity': 0.85,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#fff',
    },
  });

  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'map-nodes',
    filter: ['has', 'point_count'],
    layout: {
      'text-field': '{point_count_abbreviated}',
      'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
      'text-size': 12,
    },
    paint: { 'text-color': '#000' },
  });

  bindClusterClick(map, 'clusters', 'map-nodes');

  map.addLayer({
    id: 'agency-stop-points',
    type: 'circle',
    source: 'map-nodes',
    filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'nodeType'], 'AGENCY_STOP']],
    paint: {
      'circle-color': '#11b4da',
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 4, 14, 6, 16, 8],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#fff',
    },
  });

  map.on('mouseenter', 'agency-stop-points', () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'agency-stop-points', () => {
    map.getCanvas().style.cursor = '';
  });

  map.addLayer({
    id: 'system-nodes-layer',
    type: 'circle',
    source: 'map-nodes',
    filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'nodeType'], 'SYSTEM_NODE']],
    paint: {
      'circle-color': '#f5a623',
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 6, 14, 9, 16, 12],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
      'circle-opacity': 0.92,
    },
  });

  map.on('mouseenter', 'system-nodes-layer', (e) => {
    map.getCanvas().style.cursor = 'pointer';
    const systemNodeId = e.features?.[0]?.properties?.system_node_id;
    if (systemNodeId) showSystemNodeLinks(map, systemNodeId);
  });
  map.on('mouseleave', 'system-nodes-layer', () => {
    map.getCanvas().style.cursor = '';
    hideSystemNodeLinks(map);
  });

  map.addSource('route-source', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });

  map.addLayer({
    id: 'route-layer',
    type: 'line',
    source: 'route-source',
    paint: {
      'line-color': [
        'case',
        ['get', 'isAddressWalk'], '#ffb347',
        ['get', 'isWalk'], '#888',
        ['get', 'isCarpool'], '#38ef7d',
        '#00f2fe',
      ],
      'line-width': ['case', ['get', 'isAddressWalk'], 4, 5],
      'line-opacity': 0.85,
      'line-dasharray': [
        'case',
        ['get', 'isAddressWalk'], ['literal', [1, 2]],
        ['get', 'isWalk'], ['literal', [2, 2]],
        ['literal', [1, 0]],
      ],
    },
    layout: { 'line-join': 'round', 'line-cap': 'round' },
  });

  map.addLayer({
    id: 'route-layer-glow',
    type: 'line',
    source: 'route-source',
    paint: {
      'line-color': ['case', ['get', 'isCarpool'], '#38ef7d', '#4facfe'],
      'line-width': 12,
      'line-opacity': 0.2,
      'line-blur': 8,
    },
    filter: ['all', ['!', ['get', 'isWalk']], ['!', ['get', 'isAddressWalk']]],
  });

  map.addSource('carpool-rides-source', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });

  map.addLayer({
    id: 'carpool-rides-glow',
    type: 'line',
    source: 'carpool-rides-source',
    paint: { 'line-color': '#38ef7d', 'line-width': 14, 'line-opacity': 0.15, 'line-blur': 8 },
    layout: { 'line-join': 'round', 'line-cap': 'round' },
  });

  map.addLayer({
    id: 'carpool-rides-line',
    type: 'line',
    source: 'carpool-rides-source',
    paint: { 'line-color': '#38ef7d', 'line-width': 4, 'line-opacity': 0.85 },
    layout: { 'line-join': 'round', 'line-cap': 'round' },
  });

  map.on('click', 'agency-stop-points', (e) => {
    handlers.onAgencyStopClick(e.features[0]);
  });

  map.on('click', (e) => {
    const features = map.queryRenderedFeatures(e.point, {
      layers: ['agency-stop-points', 'system-nodes-layer'],
    });
    if (features.length > 0) return;
    handlers.onMapBackgroundClick(e.lngLat.lat, e.lngLat.lng);
  });
}

export function updateAgencyStopFilter(map, source, target) {
  if (!map?.getLayer('agency-stop-points')) return;
  const parts = [
    ['!', ['has', 'point_count']],
    ['==', ['get', 'nodeType'], 'AGENCY_STOP'],
  ];
  if (source.mode === 'node' && source.stopId) {
    parts.push(['!=', ['get', 'id'], source.stopId]);
  }
  if (target.mode === 'node' && target.stopId) {
    parts.push(['!=', ['get', 'id'], target.stopId]);
  }
  map.setFilter('agency-stop-points', ['all', ...parts]);
}

export function setRouteGeoJSON(map, geoJSON) {
  const source = map?.getSource('route-source');
  if (source) {
    source.setData(geoJSON || { type: 'FeatureCollection', features: [] });
  }
}

export function clearCarpoolSource(map) {
  const src = map?.getSource('carpool-rides-source');
  if (src) src.setData({ type: 'FeatureCollection', features: [] });
}
