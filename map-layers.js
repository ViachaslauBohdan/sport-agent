// GPU-rendered venue pins for MapLibre: clustered GeoJSON source + symbol layers.
// Unlike DOM markers, these stay glued to the map while panning/zooming/tilting and
// survive data reloads, and thousands of points stay smooth.
import { SPORT_ICONS, SPORT_COLORS } from './app-core.js';

export const SOURCE = 'places';
export const HIGHLIGHT_SOURCE = 'place-highlight';
export const AREA_SOURCE = 'areas-highlight';
export const LAYERS = {
  areaFill: 'area-highlight-fill',
  areaGlow: 'area-highlight-glow',
  areaLine: 'area-highlight-line',
  clusters: 'place-clusters',
  clusterCount: 'place-cluster-count',
  pins: 'place-pins',
  highlight: 'place-highlight-pin'
};
const EMPTY = { type: 'FeatureCollection', features: [] };

/** Draws a teardrop pin with a sport emoji. Returns ImageData at 2x pixel ratio. */
function drawPin(key, selected) {
  const ratio = 2, w = 40, h = 50;
  const canvas = document.createElement('canvas');
  canvas.width = w * ratio; canvas.height = h * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  const cx = w / 2, cy = 19, r = 16;
  ctx.shadowColor = 'rgba(15, 40, 25, 0.35)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.moveTo(cx, h - 3);
  ctx.bezierCurveTo(cx - 4, h - 12, cx - r, cy + 10, cx - r, cy);
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.bezierCurveTo(cx + r, cy + 10, cx + 4, h - 12, cx, h - 3);
  ctx.closePath();
  ctx.fillStyle = selected ? '#e8833a' : (SPORT_COLORS[key] || SPORT_COLORS.other);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.font = '15px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(SPORT_ICONS[key] || SPORT_ICONS.other, cx, cy + 1);
  return { image: ctx.getImageData(0, 0, canvas.width, canvas.height), ratio };
}

/** Pin images are created lazily; MapLibre asks for them again after every style switch. */
export function registerPinImages(map) {
  map.on('styleimagemissing', event => {
    const match = /^pin-(sel-)?(.+)$/.exec(event.id);
    if (!match || map.hasImage(event.id)) return;
    const { image, ratio } = drawPin(match[2], Boolean(match[1]));
    map.addImage(event.id, image, { pixelRatio: ratio });
  });
}

/** (Re)creates sources and layers; call on every 'style.load' because setStyle wipes them. */
export function ensurePlaceLayers(map, data = EMPTY, highlight = EMPTY, areaHighlight = EMPTY) {
  if (!map.getSource(AREA_SOURCE)) map.addSource(AREA_SOURCE, { type: 'geojson', data: areaHighlight });
  if (!map.getLayer(LAYERS.areaFill)) {
    map.addLayer({
      id: LAYERS.areaFill, type: 'fill', source: AREA_SOURCE,
      paint: {
        'fill-color': ['case', ['==', ['get', 'mode'], 'preview'], '#0ea5e9', '#16a34a'],
        'fill-opacity': ['case', ['==', ['get', 'mode'], 'subgrid'], 0.04, ['==', ['get', 'mode'], 'preview'], 0.10, 0.13]
      }
    });
  }
  if (!map.getLayer(LAYERS.areaGlow)) {
    map.addLayer({
      id: LAYERS.areaGlow, type: 'line', source: AREA_SOURCE,
      paint: {
        'line-color': ['case', ['==', ['get', 'mode'], 'preview'], '#0284c7', '#15803d'],
        'line-width': ['case', ['==', ['get', 'mode'], 'subgrid'], 2, 7],
        'line-opacity': ['case', ['==', ['get', 'mode'], 'subgrid'], 0.08, 0.24],
        'line-blur': 2
      }
    });
  }
  if (!map.getLayer(LAYERS.areaLine)) {
    map.addLayer({
      id: LAYERS.areaLine, type: 'line', source: AREA_SOURCE,
      paint: {
        'line-color': ['case', ['==', ['get', 'mode'], 'preview'], '#0284c7', '#15803d'],
        'line-width': ['case', ['==', ['get', 'mode'], 'subgrid'], 1.2, 2.6],
        'line-opacity': ['case', ['==', ['get', 'mode'], 'subgrid'], 0.42, 0.92]
      }
    });
  }
  if (!map.getSource(SOURCE)) {
    map.addSource(SOURCE, { type: 'geojson', data, cluster: true, clusterMaxZoom: 14, clusterRadius: 46, promoteId: 'id' });
  }
  if (!map.getSource(HIGHLIGHT_SOURCE)) map.addSource(HIGHLIGHT_SOURCE, { type: 'geojson', data: highlight });
  if (!map.getLayer(LAYERS.clusters)) {
    map.addLayer({
      id: LAYERS.clusters, type: 'circle', source: SOURCE, filter: ['has', 'point_count'],
      paint: {
        'circle-color': ['step', ['get', 'point_count'], '#3f8f66', 20, '#2d7654', 80, '#1f5a3f'],
        'circle-radius': ['step', ['get', 'point_count'], 16, 20, 20, 80, 25],
        'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff', 'circle-opacity': 0.94
      }
    });
  }
  if (!map.getLayer(LAYERS.clusterCount)) {
    map.addLayer({
      id: LAYERS.clusterCount, type: 'symbol', source: SOURCE, filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': '#ffffff' }
    });
  }
  if (!map.getLayer(LAYERS.pins)) {
    map.addLayer({
      id: LAYERS.pins, type: 'symbol', source: SOURCE, filter: ['!', ['has', 'point_count']],
      layout: {
        'icon-image': ['concat', 'pin-', ['get', 'icon']], 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 15, 1],
        'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['coalesce', ['get', 'named'], 0],
        'text-field': ['step', ['zoom'], '', 15, ['case', ['==', ['get', 'named'], 1], ['get', 'name'], '']],
        'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-max-width': 9, 'text-optional': true
      },
      paint: { 'text-color': '#1d3a2b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }
    });
  }
  if (!map.getLayer(LAYERS.highlight)) {
    map.addLayer({
      id: LAYERS.highlight, type: 'symbol', source: HIGHLIGHT_SOURCE,
      layout: {
        'icon-image': ['case', ['==', ['get', 'kind'], 'selected'], ['concat', 'pin-sel-', ['get', 'icon']], ['concat', 'pin-', ['get', 'icon']]],
        'icon-anchor': 'bottom', 'icon-size': ['case', ['==', ['get', 'kind'], 'selected'], 1.3, 1.18],
        'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['case', ['==', ['get', 'kind'], 'selected'], 2, 1]
      }
    });
  }
}
