import {
  WARSAW, SPORT_NAMES as sportNames, SPORT_ICONS as sportIcons, CLUB_CHAINS as clubChains, AREA_BOXES as areaBoxes, areaLabel,
  placeFromElement, assignAreaFromPolygons, normalizeText, distanceKm, matchesPlace, filterAndSortPlaces, parseSearch, clampMapBounds, snapBox, boxContains,
  placesToGeoJSON, makeAccuracyCircle, makeRadiusCircle, radiusBounds, googleMapsRouteUrl
} from './app-core.js';
import { registerPinImages, ensurePlaceLayers, SOURCE, HIGHLIGHT_SOURCE, AREA_SOURCE, LAYERS } from './map-layers.js';

const $ = id => document.getElementById(id);
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMPTY_GEO = { type: 'FeatureCollection', features: [] };
const REGION_VIEW = [[20.52, 51.90], [21.60, 52.58]];

export const DEFAULT_MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

const map = new maplibregl.Map({
  container: 'map', style: DEFAULT_MAP_STYLE,
  center: [WARSAW[1], WARSAW[0]], zoom: 11.4, maxPitch: 68, pitchWithRotate: true,
  maxBounds: [[20.15, 51.68], [21.95, 52.82]], attributionControl: false
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© <a href="https://openfreemap.org/">OpenFreeMap</a> · © <a href="https://openmaptiles.org/">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' }), 'bottom-left');
registerPinImages(map);

const state = {
  places: new Map(),
  filters: { sport: 'all', area: 'all', chain: 'all', water: false, sauna: false, jacuzzi: false, search: '' },
  sort: 'distance',
  location: null,              // [lat, lon] of live geolocation, null when off
  radiusKm: 3,                 // active radius around live location in km
  selected: null, hovered: null,
  areaFeatures: [], areaMap: new Map(), areaGroup: 'districts', areaExpanded: false, previewArea: null,
  snapshotLoaded: false, liveBoxes: [], listKey: ''
};
let placesGeo = EMPTY_GEO, highlightGeo = EMPTY_GEO, accuracyGeo = EMPTY_GEO, radiusGeo = EMPTY_GEO, areaHighlightGeo = EMPTY_GEO;
let locationWatchId = null, userMarker = null, liveController = null;
const popup = new maplibregl.Popup({ offset: { bottom: [0, -60], top: [0, 0], left: [12, -30], right: [-12, -30] }, closeButton: true, closeOnClick: false, maxWidth: '290px', className: 'place-popup' });
let suppressPopupClose = false;

/* ---------- map layers ---------- */

function ensureAccuracyLayer() {
  if (!map.getSource('user-radius')) map.addSource('user-radius', { type: 'geojson', data: radiusGeo });
  if (!map.getLayer('user-radius-fill')) map.addLayer({ id: 'user-radius-fill', type: 'fill', source: 'user-radius', paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.12 } });
  if (!map.getLayer('user-radius-outline')) map.addLayer({ id: 'user-radius-outline', type: 'line', source: 'user-radius', paint: { 'line-color': '#2563eb', 'line-opacity': 0.72, 'line-width': 2 } });
  if (!map.getSource('user-accuracy')) map.addSource('user-accuracy', { type: 'geojson', data: accuracyGeo });
  if (!map.getLayer('user-accuracy-fill')) map.addLayer({ id: 'user-accuracy-fill', type: 'fill', source: 'user-accuracy', paint: { 'fill-color': '#4285f4', 'fill-opacity': 0.16 } });
  if (!map.getLayer('user-accuracy-outline')) map.addLayer({ id: 'user-accuracy-outline', type: 'line', source: 'user-accuracy', paint: { 'line-color': '#4285f4', 'line-opacity': 0.45, 'line-width': 1.5, 'line-dasharray': [2, 2] } });
}
map.on('style.load', () => { ensureAccuracyLayer(); ensurePlaceLayers(map, placesGeo, highlightGeo, areaHighlightGeo); });

/* ---------- filtering ---------- */

const activeFilters = () => state.location ? { ...state.filters, location: state.location, radiusKm: state.radiusKm } : state.filters;
const filtered = () => [...state.places.values()].filter(p => matchesPlace(p, activeFilters()));
const origin = () => state.location || (() => { const c = map.getCenter(); return [c.lat, c.lng]; })();
function viewBounds() {
  const b = map.getBounds();
  return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
}
function visibleList(all = filtered()) {
  // When live location radius is active, show every matching venue inside the blue circle sorted by distance
  if (state.location) return filterAndSortPlaces(all, {}, state.location, state.sort);
  return filterAndSortPlaces(all, { bounds: viewBounds() }, origin(), state.sort);
}

/** Full refresh after data or filters change: map pins + list. */
function render() {
  const all = filtered();
  placesGeo = placesToGeoJSON(all);
  map.getSource(SOURCE)?.setData(placesGeo);
  if (state.selected && !all.some(p => p.id === state.selected)) clearSelection();
  updateAreaHighlightLayer();
  if (state.areaFeatures.length) renderAreaPills();
  renderList(all);
  updateHighlight();
}

function renderList(all = filtered()) {
  const list = visibleList(all);
  const total = state.places.size;
  const radiusText = state.radiusKm < 1 ? `${Math.round(state.radiusKm * 1000)} м` : `${state.radiusKm} км`;
  $('resultCount').textContent = !total
    ? 'Загружаем…'
    : state.location
      ? `${list.length} в радиусе ${radiusText}`
      : `${list.length} в области карты · ${all.length} всего`;
  $('resultsTitle').textContent = state.filters.chain !== 'all'
    ? (clubChains[state.filters.chain]?.label || 'Места для спорта')
    : state.filters.sport !== 'all'
      ? (sportNames[state.filters.sport] || 'Места для спорта')
      : state.filters.area !== 'all'
        ? (state.areaMap.get(state.filters.area)?.properties?.nameRu || areaLabel(state.filters.area))
        : 'Места для спорта';
  const here = origin();
  const distBase = state.location || WARSAW;
  const key = `${list.slice(0, 150).map(p => p.id).join('|')}#${state.location ? `live:${state.location.map(n => n.toFixed(4)).join(',')}:${state.radiusKm}` : here.map(n => n.toFixed(2)).join(',')}#${total}`;
  if (key === state.listKey) return markSelectedCard();
  state.listKey = key;
  if (!total) return;
  if (!list.length) {
    const hasFilters = state.filters.sport !== 'all' || state.filters.area !== 'all' || state.filters.chain !== 'all' || state.filters.water || state.filters.sauna || state.filters.jacuzzi || state.filters.search;
    if (state.location) {
      $('placeList').innerHTML = `<div class="empty">В радиусе <b>${escapeHtml(radiusText)}</b> вокруг вас совпадений не нашлось. Увеличь радиус поиска ползунком выше или ослабь фильтры.${hasFilters ? '<br><br><button class="nearby" data-action="reset">Сбросить фильтры</button>' : ''} <button class="nearby" data-action="expand-radius">Радиус 10 км</button></div>`;
      return;
    }
    $('placeList').innerHTML = `<div class="empty">${all.length ? 'В этой части карты совпадений нет. Отдали карту или передвинь её — совпадения есть в других местах.' : 'Совпадений нет. Попробуй убрать один из фильтров.'}${hasFilters ? '<br><br><button class="nearby" data-action="reset">Сбросить фильтры</button>' : ''}${all.length ? ' <button class="nearby" data-action="fit">Показать все совпадения</button>' : ''}</div>`;
    return;
  }
  $('placeList').innerHTML = list.slice(0, 150).map(p => {
    const chainBadge = p.chainLabel ? [p.chainLabel] : [];
    const tags = [...chainBadge, ...p.sport.filter(s => s !== 'other').map(s => sportNames[s]), ...p.amenities.filter(a => !(a === 'Сауна' && p.sport.includes('sauna')))].slice(0, 4);
    const placeArea = p.district ? `${areaLabel(p.district)}, Варшава` : areaLabel(p.areaId || p.area);
    const meta = [p.address, placeArea].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
    const gmaps = googleMapsRouteUrl(p, state.location);
    return `<article class="place-card ${p.id === state.selected ? 'selected' : ''}" data-id="${escapeHtml(p.id)}" tabindex="0">
      <div class="place-icon">${iconFor(p)}</div>
      <div class="place-info"><div class="place-name">${escapeHtml(p.name)}</div><div class="place-meta">${escapeHtml(meta)}</div>
      <div class="tag-row">${(tags.length ? tags : ['Место спорта']).map(x => `<span class="tag ${x === p.chainLabel ? 'brand' : p.amenities.includes(x) ? 'green' : ''}">${escapeHtml(x)}</span>`).join('')}</div></div>
      <div class="place-side"><div class="place-distance">${formatKm(distanceKm(p, distBase))}</div><a class="card-route" href="${escapeHtml(gmaps)}" target="_blank" rel="noreferrer" title="Построить маршрут в Google Maps">Маршрут ↗</a></div></article>`;
  }).join('') + (list.length > 150 ? `<div class="more-note">Показаны 150 ближайших из ${list.length}. Приблизь карту, чтобы увидеть остальные.</div>` : '');
}

const formatKm = km => km < 1 ? `${Math.round(km * 1000)} м` : `${km.toFixed(1)} км`;
function iconFor(p) { const key = p.sport.find(x => x !== 'other' && x !== 'sports_centre') || p.sport[0] || 'other'; return sportIcons[key] || '🏃'; }

/* ---------- selection, popup, highlight ---------- */

function updateHighlight() {
  const features = [];
  for (const [id, kind] of [[state.hovered, 'hover'], [state.selected, 'selected']]) {
    if (!id || (kind === 'hover' && id === state.selected)) continue;
    const p = state.places.get(id);
    if (!p) continue;
    const f = placesToGeoJSON([p]).features[0];
    f.properties.kind = kind;
    features.push(f);
  }
  highlightGeo = { type: 'FeatureCollection', features };
  map.getSource(HIGHLIGHT_SOURCE)?.setData(highlightGeo);
}

function markSelectedCard(scroll = false) {
  document.querySelectorAll('.place-card').forEach(el => {
    const on = el.dataset.id === state.selected;
    el.classList.toggle('selected', on);
    if (on && scroll) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

function popupHtml(p) {
  const sports = p.sport.filter(s => s !== 'other').map(s => `${sportIcons[s] || ''} ${sportNames[s]}`).join(' · ') || 'Спорт';
  const extras = p.amenities.length ? `<div class="popup-tags">${p.amenities.map(a => `<span>${escapeHtml(a)}</span>`).join('')}</div>` : '';
  const site = p.website ? `<a href="${escapeHtml(/^https?:\/\//.test(p.website) ? p.website : `https://${p.website}`)}" target="_blank" rel="noreferrer">Сайт ↗</a>` : '';
  const phone = p.phone ? `<a href="tel:${escapeHtml(p.phone.split(';')[0].replace(/\s/g, ''))}">${escapeHtml(p.phone.split(';')[0])}</a>` : '';
  const gmapsUrl = googleMapsRouteUrl(p, state.location);
  const route = `<a class="popup-route-btn" href="${escapeHtml(gmapsUrl)}" target="_blank" rel="noreferrer">📍 Google Maps маршрут ↗</a>`;
  const osm = `<a href="https://www.openstreetmap.org/${escapeHtml(p.id)}" target="_blank" rel="noreferrer">OSM</a>`;
  const distBase = state.location || WARSAW;
  const placeArea = p.district ? `${areaLabel(p.district)}, Варшава` : areaLabel(p.areaId || p.area);
  return `<div class="popup-title">${escapeHtml(p.name)}</div><div class="popup-sports">${escapeHtml(sports)}</div>
    <div class="popup-meta">${escapeHtml([p.address, placeArea].filter(Boolean).join(' · '))} · ${formatKm(distanceKm(p, distBase))}${state.location ? ' от вас' : ' от центра'}</div>
    ${p.hours ? `<div class="popup-meta">🕒 ${escapeHtml(p.hours)}</div>` : ''}${extras}
    <div class="popup-route-wrap">${route}</div>
    <div class="popup-links">${[site, phone, osm].filter(Boolean).join('')}</div>`;
}

function selectPlace(id, { fly = false, scrollCard = false } = {}) {
  const p = state.places.get(id);
  if (!p) return;
  state.selected = id;
  if (fly) map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 15.5), speed: 1.3, curve: 1.4, essential: true });
  suppressPopupClose = true;
  popup.setLngLat([p.lon, p.lat]).setHTML(popupHtml(p));
  if (!popup.isOpen()) popup.addTo(map);
  suppressPopupClose = false;
  updateHighlight();
  markSelectedCard(scrollCard);
}

function clearSelection() {
  if (!state.selected) return;
  state.selected = null;
  suppressPopupClose = true; popup.remove(); suppressPopupClose = false;
  updateHighlight();
  markSelectedCard();
}
popup.on('close', () => { if (!suppressPopupClose && state.selected) { state.selected = null; updateHighlight(); markSelectedCard(); } });

/* ---------- map interaction ---------- */

const interactiveLayers = [LAYERS.highlight, LAYERS.pins, LAYERS.clusters, LAYERS.clusterCount];
const hit = point => map.getLayer(LAYERS.pins) ? map.queryRenderedFeatures(point, { layers: interactiveLayers.filter(id => map.getLayer(id)) }) : [];

map.on('click', async event => {
  const feature = hit(event.point)[0];
  if (!feature) return clearSelection();
  if (feature.properties.cluster) {
    const source = map.getSource(SOURCE);
    try {
      const zoom = await source.getClusterExpansionZoom(feature.properties.cluster_id);
      map.easeTo({ center: feature.geometry.coordinates, zoom: Math.min(zoom + 0.3, 18), duration: 550, essential: true });
    } catch { map.easeTo({ center: feature.geometry.coordinates, zoom: map.getZoom() + 2, duration: 550, essential: true }); }
    return;
  }
  selectPlace(feature.properties.id, { scrollCard: true });
});

let lastHover = null;
map.on('mousemove', event => {
  const feature = hit(event.point)[0];
  map.getCanvas().style.cursor = feature ? 'pointer' : '';
  const id = feature && !feature.properties.cluster ? feature.properties.id : null;
  if (id !== lastHover) {
    lastHover = id;
    document.querySelectorAll('.place-card.hovered').forEach(el => el.classList.remove('hovered'));
    if (id) document.querySelector(`.place-card[data-id="${CSS.escape(id)}"]`)?.classList.add('hovered');
  }
});
map.on('mouseout', () => { map.getCanvas().style.cursor = ''; });

let moveTimer = null;
map.on('moveend', () => {
  clearTimeout(moveTimer);
  moveTimer = setTimeout(() => { renderList(); if (!state.snapshotLoaded) loadLiveArea(); }, 120);
});

/* ---------- data ---------- */

function addElements(elements) {
  let added = 0;
  for (const element of elements || []) {
    const place = placeFromElement(element);
    if (!place) continue;
    if (state.areaFeatures.length) assignAreaFromPolygons(place, state.areaFeatures);
    if (!state.places.has(place.id)) added++;
    state.places.set(place.id, place);
  }
  return added;
}

async function loadAreas() {
  try {
    const response = await fetch('/data/areas.json');
    if (!response.ok) return;
    const data = await response.json();
    state.areaFeatures = data.features || [];
    state.areaMap = new Map(state.areaFeatures.map(f => [f.properties.id, f]));
    for (const place of state.places.values()) assignAreaFromPolygons(place, state.areaFeatures);
    renderAreaPills();
    updateAreaHighlightLayer();
    state.listKey = '';
    if (state.places.size) render();
  } catch { /* fallback to bounding boxes */ }
}

function updateAreaHighlightLayer() {
  const features = [];
  const activeId = state.filters.area;
  if (activeId && activeId !== 'all') {
    if (activeId === 'Warszawa') {
      // Show Warsaw city contour + subtle subgrid of all 18 districts
      const city = state.areaMap.get('Warszawa');
      if (city) features.push({ ...city, properties: { ...city.properties, mode: 'selected' } });
      for (const f of state.areaFeatures) {
        if (f.properties.group === 'district') features.push({ ...f, properties: { ...f.properties, mode: 'subgrid' } });
      }
    } else {
      const f = state.areaMap.get(activeId);
      if (f) features.push({ ...f, properties: { ...f.properties, mode: 'selected' } });
    }
  }
  if (state.previewArea && state.previewArea !== 'all' && state.previewArea !== activeId) {
    const pf = state.areaMap.get(state.previewArea);
    if (pf) features.push({ ...pf, properties: { ...pf.properties, mode: 'preview' } });
  }
  areaHighlightGeo = { type: 'FeatureCollection', features };
  map.getSource(AREA_SOURCE)?.setData(areaHighlightGeo);

  const badge = $('activeAreaBadge');
  if (badge) {
    if (!activeId || activeId === 'all') {
      badge.hidden = true;
    } else {
      const meta = state.areaMap.get(activeId)?.properties;
      const distNote = meta?.group === 'suburb' ? (meta.distKm > 0 ? ` · ${meta.distKm} км от Варшавы` : ' · граница Варшавы') : (meta?.group === 'district' ? ' · район Варшавы' : '');
      badge.hidden = false;
      badge.innerHTML = `<span>📍 ${escapeHtml(meta?.nameRu || areaLabel(activeId))}${escapeHtml(distNote)}</span> <b>×</b>`;
    }
  }
}

function computeAreaCounts() {
  const counts = new Map();
  let warsawCount = 0;
  const baseFilters = { ...activeFilters(), area: 'all' };
  for (const p of state.places.values()) {
    if (!matchesPlace(p, baseFilters)) continue;
    if (p.district || p.area === 'Warszawa') warsawCount++;
    const key = p.areaId || p.area;
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  counts.set('Warszawa', warsawCount);
  return counts;
}

function renderAreaPills() {
  const container = $('areaPills');
  if (!container) return;
  const q = normalizeText($('areaSearchInput')?.value || '').trim();
  const counts = computeAreaCounts();
  let items = state.areaFeatures.filter(f => {
    const g = f.properties.group;
    if (g === 'city') return false;
    if (q) return normalizeText(`${f.properties.id} ${f.properties.nameRu} ${f.properties.namePl}`).includes(q);
    if (state.areaGroup === 'districts') return g === 'district';
    if (state.areaGroup === 'suburbs') return g === 'suburb';
    return true;
  });
  // Sort districts/suburbs: selected first, then by venue count descending (or distance for suburbs)
  items.sort((a, b) => {
    const aSel = a.properties.id === state.filters.area ? 1 : 0;
    const bSel = b.properties.id === state.filters.area ? 1 : 0;
    if (aSel !== bSel) return bSel - aSel;
    if (a.properties.group === 'suburb' && b.properties.group === 'suburb' && !q) {
      return (counts.get(b.properties.id) || 0) - (counts.get(a.properties.id) || 0) || (a.properties.distKm - b.properties.distKm);
    }
    return (counts.get(b.properties.id) || 0) - (counts.get(a.properties.id) || 0);
  });

  const limit = (q || state.areaExpanded || state.areaGroup === 'districts') ? items.length : 18;
  const toggleBtn = $('toggleAllAreas');
  if (toggleBtn) {
    if (!q && state.areaGroup !== 'districts' && items.length > 18) {
      toggleBtn.hidden = false;
      toggleBtn.textContent = state.areaExpanded ? 'Свернуть ⌃' : `Все ${items.length} ⌄`;
    } else {
      toggleBtn.hidden = true;
    }
  }

  const fixed = [
    `<button class="area-pill ${state.filters.area === 'all' ? 'active' : ''}" data-area="all" type="button">Весь регион</button>`,
    `<button class="area-pill ${state.filters.area === 'Warszawa' ? 'active' : ''}" data-area="Warszawa" type="button">Вся Варшава <small>${counts.get('Warszawa') ?? ''}</small></button>`
  ];
  const pills = items.slice(0, limit).map(f => {
    const id = f.properties.id;
    const c = counts.get(id) || 0;
    const tip = f.properties.group === 'suburb'
      ? `${f.properties.namePl} (${f.properties.distKm > 0 ? `${f.properties.distKm} км от края Варшавы` : 'граничит с Варшавой'})`
      : `${f.properties.namePl} · район Варшавы`;
    return `<button class="area-pill ${state.filters.area === id ? 'active' : ''}" data-area="${escapeHtml(id)}" type="button" title="${escapeHtml(tip)}">${escapeHtml(f.properties.nameRu)} <small>${c}</small></button>`;
  });
  container.innerHTML = [...fixed, ...pills].join('');
}

async function loadSnapshot() {
  try {
    const response = await fetch('/data/places.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    addElements(data.elements);
    state.snapshotLoaded = state.places.size > 0;
    const date = data.generatedAt ? new Date(data.generatedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    $('statusText').textContent = `OpenStreetMap · ${state.places.size} мест${date ? ` · данные от ${date}` : ''}`;
    render();
  } catch {
    $('statusText').textContent = 'Загружаем места из OpenStreetMap…';
  }
  if (!state.snapshotLoaded) loadLiveArea();
}

/** Asks the server for fresh OSM data in the visible part of the map and merges it in. */
async function loadLiveArea({ manual = false } = {}) {
  const clamped = clampMapBounds({ ...Object.fromEntries(['south', 'west', 'north', 'east'].map((k, i) => [k, viewBounds()[i]])) });
  if (!clamped) { $('statusText').textContent = 'Передвинь карту в район Варшавы и пригородов'; return; }
  const box = snapBox(clamped);
  if (!manual && state.liveBoxes.some(b => boxContains(b, clamped))) return;
  liveController?.abort();
  liveController = new AbortController();
  const button = $('refreshArea');
  button.classList.add('loading'); button.disabled = true;
  $('statusText').textContent = 'Обновляем места в этой области из OpenStreetMap…';
  if (!state.places.size) $('placeList').innerHTML = '<div class="loading"><span class="spinner"></span> Ищем места в видимой области карты…</div>';
  try {
    const response = await fetch(`/api/places?bbox=${box.join(',')}`, { signal: liveController.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Сервис карты временно недоступен.');
    const added = addElements(data.elements);
    state.liveBoxes.push(data.box || clamped);
    $('statusText').textContent = `OpenStreetMap · ${state.places.size} мест${manual ? ` · область обновлена${added ? `, +${added} новых` : ''}` : ''}`;
    render();
  } catch (error) {
    if (error.name === 'AbortError') return;
    $('statusText').textContent = 'Не удалось обновить область карты';
    if (!state.places.size) {
      $('resultCount').textContent = 'Карта временно недоступна';
      $('placeList').innerHTML = `<div class="empty">${escapeHtml(error.message)}<br><br><button class="nearby" data-action="retry">Повторить поиск здесь</button></div>`;
    }
  } finally {
    button.classList.remove('loading'); button.disabled = false;
  }
}

/* ---------- controls ---------- */

function syncControls() {
  document.querySelectorAll('.chip').forEach(el => el.classList.toggle('active', el.dataset.sport === state.filters.sport));
  document.querySelectorAll('.chain-chip').forEach(el => el.classList.toggle('active', el.dataset.chain === state.filters.chain));
  document.querySelectorAll('.area, .area-pill').forEach(el => el.classList.toggle('active', el.dataset.area === state.filters.area));
  $('waterFilter').checked = state.filters.water;
  $('saunaFilter').checked = state.filters.sauna;
  $('jacuzziFilter').checked = state.filters.jacuzzi;
  $('clearSearch').hidden = !$('searchInput').value;
}

function setChain(key) {
  state.filters.chain = key;
  syncControls();
  render();
  if (key !== 'all' && !state.location && !visibleList().length) fitToMatches();
}

function setSport(key) {
  state.filters.sport = key;
  syncControls();
  render();
  if (key !== 'all' && !visibleList().length) fitToMatches();
}

function setArea(area, { move = true } = {}) {
  state.filters.area = area;
  // Auto-switch area explorer tab so the chosen suburb or district pill is visible
  const meta = state.areaMap.get(area)?.properties;
  if (meta?.group === 'suburb' && state.areaGroup === 'districts') {
    state.areaGroup = 'suburbs';
    document.querySelectorAll('.area-group-tab').forEach(t => t.classList.toggle('active', t.dataset.group === 'suburbs'));
  } else if (meta?.group === 'district' && state.areaGroup === 'suburbs') {
    state.areaGroup = 'districts';
    document.querySelectorAll('.area-group-tab').forEach(t => t.classList.toggle('active', t.dataset.group === 'districts'));
  }
  syncControls();
  if (move) {
    const box = meta?.bbox || areaBoxes[area];
    if (box) map.fitBounds([[box[1], box[0]], [box[3], box[2]]], { padding: 48, maxZoom: 14.8, duration: 750, essential: true });
    else map.fitBounds(REGION_VIEW, { padding: 20, duration: 750, essential: true });
  }
  render();
}

function resetFilters() {
  state.filters = { sport: 'all', area: 'all', chain: 'all', water: false, sauna: false, jacuzzi: false, search: '' };
  $('searchInput').value = '';
  syncControls();
  render();
}

function fitToMatches() {
  const all = filtered();
  if (!all.length) return;
  const bounds = new maplibregl.LngLatBounds();
  all.forEach(p => bounds.extend([p.lon, p.lat]));
  map.fitBounds(bounds, { padding: 60, maxZoom: 15.5, duration: 750, essential: true });
}

document.querySelectorAll('.chip').forEach(el => el.addEventListener('click', () => setSport(el.dataset.sport)));
document.querySelectorAll('.chain-chip').forEach(el => el.addEventListener('click', () => setChain(el.dataset.chain)));
document.querySelectorAll('.area').forEach(el => el.addEventListener('click', () => setArea(el.dataset.area)));
$('areaPills')?.addEventListener('click', e => {
  const pill = e.target.closest('.area-pill');
  if (pill) setArea(pill.dataset.area);
});
$('areaPills')?.addEventListener('mouseover', e => {
  const area = e.target.closest('.area-pill')?.dataset.area || null;
  if (area !== state.previewArea) { state.previewArea = area; updateAreaHighlightLayer(); }
});
$('areaPills')?.addEventListener('mouseleave', () => {
  if (state.previewArea) { state.previewArea = null; updateAreaHighlightLayer(); }
});
document.querySelectorAll('.area-group-tab').forEach(tab => tab.addEventListener('click', () => {
  state.areaGroup = tab.dataset.group;
  state.areaExpanded = false;
  document.querySelectorAll('.area-group-tab').forEach(t => t.classList.toggle('active', t === tab));
  renderAreaPills();
}));
$('areaSearchInput')?.addEventListener('input', () => renderAreaPills());
$('toggleAllAreas')?.addEventListener('click', () => { state.areaExpanded = !state.areaExpanded; renderAreaPills(); });
$('activeAreaBadge')?.addEventListener('click', () => setArea('all'));
[['waterFilter', 'water'], ['saunaFilter', 'sauna'], ['jacuzziFilter', 'jacuzzi']].forEach(([id, key]) => $(id).addEventListener('change', () => {
  state.filters[key] = $(id).checked;
  render();
  if ($(id).checked && !visibleList().length) fitToMatches();
}));

/** Enter / «Найти»: recognised sport, district and amenities become filters, the rest is a text search. */
let typingTimer = null;
function applyParsedSearch(raw, { commitChips = false, fly = false } = {}) {
  const parsed = parseSearch(raw);
  if (commitChips) {
    if (parsed.sport) state.filters.sport = parsed.sport;
    if (parsed.area) state.filters.area = parsed.area;
    if (parsed.chain) state.filters.chain = parsed.chain;
    if (parsed.water) state.filters.water = true;
    if (parsed.sauna) state.filters.sauna = true;
    if (parsed.jacuzzi) state.filters.jacuzzi = true;
    state.filters.search = parsed.text;
    syncControls();
    render();
    if (fly) {
      if (parsed.area) setArea(parsed.area);
      else if (!state.location && !visibleList().length) fitToMatches();
    }
    return;
  }
  // Live typing: filter with transient parsed tokens without wiping existing chip selections when backspace is pressed
  state.filters.search = raw.trim() ? parsed.text : '';
  state.filters.liveQuery = raw.trim() ? parsed : null;
  render();
}
function doSearch() {
  clearTimeout(typingTimer);
  state.filters.liveQuery = null;
  applyParsedSearch($('searchInput').value, { commitChips: true, fly: true });
}
$('searchButton').addEventListener('click', doSearch);
$('searchInput').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
$('searchInput').addEventListener('input', () => {
  $('clearSearch').hidden = !$('searchInput').value;
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => applyParsedSearch($('searchInput').value), 160);
});
$('clearSearch').addEventListener('click', () => {
  clearTimeout(typingTimer);
  $('searchInput').value = ''; state.filters.search = ''; state.filters.liveQuery = null;
  syncControls(); render(); $('searchInput').focus();
});

$('placeList').addEventListener('click', e => {
  if (e.target.closest('.card-route')) return; // let direct Google Maps route link open natively
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'reset') return resetFilters();
  if (action === 'fit') return fitToMatches();
  if (action === 'expand-radius') return setRadiusKm(10, { fit: true });
  if (action === 'retry') return loadLiveArea({ manual: true });
  const card = e.target.closest('.place-card');
  if (card) selectPlace(card.dataset.id, { fly: true });
});
$('placeList').addEventListener('keydown', e => {
  const card = e.target.closest('.place-card');
  if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectPlace(card.dataset.id, { fly: true }); }
});
$('placeList').addEventListener('mouseover', e => {
  const id = e.target.closest('.place-card')?.dataset.id || null;
  if (id !== state.hovered) { state.hovered = id; updateHighlight(); }
});
$('placeList').addEventListener('mouseleave', () => { state.hovered = null; updateHighlight(); });

$('sortButton').addEventListener('click', () => {
  state.sort = state.sort === 'distance' ? 'name' : 'distance';
  $('sortButton').textContent = state.sort === 'distance' ? 'Рядом сначала ⇅' : 'По названию ⇅';
  state.listKey = '';
  renderList();
});
$('refreshArea').addEventListener('click', () => loadLiveArea({ manual: true }));

/* ---------- live location & radius circle ---------- */

function formatRadiusLabel(km) {
  return km < 1 ? `${Math.round(km * 1000)} м` : `${Number(km.toFixed(1))} км`;
}

function fitToRadiusCircle(duration = 750) {
  if (!state.location) return;
  const [south, west, north, east] = radiusBounds(state.location[0], state.location[1], state.radiusKm);
  map.fitBounds([[west, south], [east, north]], { padding: 48, maxZoom: 16.2, duration, essential: true });
}

function updateRadiusLayer() {
  if (!state.location) {
    radiusGeo = EMPTY_GEO;
    map.getSource('user-radius')?.setData(radiusGeo);
    return;
  }
  radiusGeo = makeRadiusCircle(state.location[0], state.location[1], state.radiusKm * 1000);
  map.getSource('user-radius')?.setData(radiusGeo);
}

function syncRadiusControls() {
  const label = formatRadiusLabel(state.radiusKm);
  $('radiusValue').textContent = label;
  $('radiusRange').value = String(state.radiusKm);
  document.querySelectorAll('.radius-presets button').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.km) === state.radiusKm);
  });
}

function setRadiusKm(km, { fit = false } = {}) {
  const next = Math.max(0.5, Math.min(20, Number(km) || 3));
  state.radiusKm = next;
  syncRadiusControls();
  updateRadiusLayer();
  state.listKey = '';
  render();
  if (fit && state.location) fitToRadiusCircle(500);
}

function applyUserPosition(latitude, longitude, accuracy = 50, { fly = false } = {}) {
  state.location = [latitude, longitude];
  // When user enables "Near me", clear rigid district filter so the circle itself defines the search area
  if (state.filters.area !== 'all') {
    state.filters.area = 'all';
    syncControls();
  }
  accuracyGeo = makeAccuracyCircle(latitude, longitude, accuracy || 50);
  map.getSource('user-accuracy')?.setData(accuracyGeo);
  updateRadiusLayer();
  if (!userMarker) {
    const element = document.createElement('div');
    element.className = 'user-location-marker';
    element.title = 'Ваша текущая позиция';
    userMarker = new maplibregl.Marker({ element, anchor: 'center' }).setLngLat([longitude, latitude]).addTo(map);
  } else {
    userMarker.setLngLat([longitude, latitude]);
  }
  $('nearMe').classList.add('tracking');
  $('nearMe').textContent = '● Моя локация';
  $('radiusPanel').hidden = false;
  syncRadiusControls();
  $('statusText').textContent = `Рядом с вами (${formatRadiusLabel(state.radiusKm)}) · точность ±${Math.round(accuracy || 0)} м`;
  state.listKey = '';
  render();
  if (state.selected && popup.isOpen()) {
    const sel = state.places.get(state.selected);
    if (sel) popup.setHTML(popupHtml(sel));
  }
  if (fly) fitToRadiusCircle(850);
}

function stopTracking() {
  if (locationWatchId !== null) navigator.geolocation?.clearWatch(locationWatchId);
  locationWatchId = null;
  state.location = null;
  accuracyGeo = EMPTY_GEO;
  radiusGeo = EMPTY_GEO;
  userMarker?.remove();
  userMarker = null;
  map.getSource('user-accuracy')?.setData(accuracyGeo);
  map.getSource('user-radius')?.setData(radiusGeo);
  $('nearMe').classList.remove('tracking');
  $('nearMe').textContent = '◎ Рядом со мной';
  $('radiusPanel').hidden = true;
  state.listKey = '';
  render();
}

function startTracking({ flyOnFirst = true } = {}) {
  if (!navigator.geolocation) {
    $('statusText').textContent = 'Геолокация недоступна в этом браузере';
    return;
  }
  if (locationWatchId !== null && state.location) {
    // Already tracking: keep location active and fly directly to current location & radius circle!
    fitToRadiusCircle(750);
    return;
  }
  $('nearMe').textContent = '◌ Определяем…';
  let firstFix = flyOnFirst;
  locationWatchId = navigator.geolocation.watchPosition(pos => {
    const { latitude, longitude, accuracy } = pos.coords;
    const shouldFly = firstFix;
    firstFix = false;
    applyUserPosition(latitude, longitude, accuracy || 50, { fly: shouldFly });
  }, err => {
    stopTracking();
    $('statusText').textContent = err.code === 1 ? 'Разреши доступ к геолокации в браузере' : 'Не удалось определить локацию';
  }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
}

$('nearMe').addEventListener('click', () => startTracking({ flyOnFirst: true }));
$('stopLocation').addEventListener('click', () => {
  stopTracking();
  $('statusText').textContent = 'Варшава и пригороды';
});
$('radiusRange').addEventListener('input', () => setRadiusKm(Number($('radiusRange').value), { fit: false }));
$('radiusRange').addEventListener('change', () => fitToRadiusCircle(550));
document.querySelectorAll('.radius-presets button').forEach(btn => {
  btn.addEventListener('click', () => setRadiusKm(Number(btn.dataset.km), { fit: true }));
});

// Auto-restore live location if geolocation permission was already granted by the user
if (navigator.permissions?.query) {
  navigator.permissions.query({ name: 'geolocation' }).then(p => {
    if (p.state === 'granted') startTracking({ flyOnFirst: true });
  }).catch(() => {});
}

/* ---------- map tools ---------- */

$('recenter').addEventListener('click', () => {
  state.filters.area = 'all'; syncControls(); render();
  map.flyTo({ center: [WARSAW[1], WARSAW[0]], zoom: 11.4, bearing: 0, pitch: 0, duration: 900, essential: true });
  $('tiltMap').classList.remove('active');
});
$('styleToggle').addEventListener('click', e => { e.stopPropagation(); $('styleMenu').classList.toggle('open'); });
document.querySelectorAll('.style-option').forEach(button => button.addEventListener('click', () => {
  map.setStyle(`https://tiles.openfreemap.org/styles/${button.dataset.style}`, { diff: false });
  document.querySelectorAll('.style-option').forEach(item => item.classList.toggle('active', item === button));
  $('styleMenu').classList.remove('open');
}));
document.addEventListener('click', e => { if (!$('styleMenu').contains(e.target) && !$('styleToggle').contains(e.target)) $('styleMenu').classList.remove('open'); });
$('tiltMap').addEventListener('click', () => { const active = $('tiltMap').classList.toggle('active'); map.easeTo({ pitch: active ? 54 : 0, bearing: active ? -18 : 0, duration: 900, essential: true }); });
$('fullscreenMap').addEventListener('click', async () => {
  const frame = document.querySelector('.map-frame');
  try { if (!document.fullscreenElement) await frame.requestFullscreen?.(); else await document.exitFullscreen?.(); } catch { /* not allowed */ }
});
document.addEventListener('fullscreenchange', () => setTimeout(() => map.resize(), 50));

/* ---------- AI drawer (Agentic Sports Assistant) ---------- */

const chatHistory = [];
function openDrawer() { $('aiDrawer').classList.add('open'); $('drawerBackdrop').classList.add('open'); setTimeout(() => $('chatInput').focus(), 200); }
function closeDrawer() { $('aiDrawer').classList.remove('open'); $('drawerBackdrop').classList.remove('open'); }

function formatAgentText(text) {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\n/g, '<br>');
}

function addMessage(text, { user = false, recommendedIds = [], appliedBadge = '' } = {}) {
  const div = document.createElement('div');
  div.className = user ? 'user-message' : 'bot-message';
  if (user) {
    div.textContent = text;
  } else {
    let html = '';
    if (appliedBadge) html += `<div class="agent-action-badge">✦ ${escapeHtml(appliedBadge)}</div>`;
    html += `<div class="agent-text">${formatAgentText(text)}</div>`;
    const recs = recommendedIds.map(id => state.places.get(id)).filter(Boolean);
    if (recs.length) {
      html += `<div class="agent-picks">${recs.map(p =>
        `<span class="agent-pick-group"><button type="button" class="agent-pick" data-place-id="${escapeHtml(p.id)}">${iconFor(p)} <span>${escapeHtml(p.name)}</span></button><a class="agent-route" href="${escapeHtml(googleMapsRouteUrl(p, state.location))}" target="_blank" rel="noreferrer" title="Маршрут в Google Maps">Маршрут ↗</a></span>`
      ).join('')}</div>`;
    }
    div.innerHTML = html;
  }
  $('chatBody').append(div);
  $('chatBody').scrollTop = $('chatBody').scrollHeight;
}

$('chatBody').addEventListener('click', e => {
  const pick = e.target.closest('.agent-pick');
  if (!pick) return;
  const id = pick.dataset.placeId;
  if (window.innerWidth <= 680) closeDrawer();
  selectPlace(id, { fly: true, scrollCard: true });
});

function buildAgentCandidatePlaces(question) {
  const all = [...state.places.values()];
  if (!all.length) return [];
  const parsed = parseSearch(question);
  const distBase = state.location || WARSAW;
  const byDist = list => [...list].sort((a, b) => (b.named - a.named) || (distanceKm(a, distBase) - distanceKm(b, distBase)));

  const candidates = new Map();
  const push = list => { for (const p of list) { if (candidates.size >= 60) break; candidates.set(p.id, p); } };

  // 1. Exact matches for question's parsed intent (sport + area + amenities)
  const radiusFilter = state.location ? { location: state.location, radiusKm: state.radiusKm } : {};
  const strictIntent = { ...radiusFilter };
  if (parsed.sport) strictIntent.sport = parsed.sport;
  if (parsed.area) strictIntent.area = parsed.area;
  if (parsed.chain) strictIntent.chain = parsed.chain;
  if (parsed.water) strictIntent.water = true;
  if (parsed.sauna) strictIntent.sauna = true;
  if (parsed.jacuzzi) strictIntent.jacuzzi = true;
  if (Object.keys(strictIntent).length) {
    push(byDist(all.filter(p => matchesPlace(p, strictIntent))));
    // Also relax amenities if strict sport+amenity yielded few OSM matches (e.g. padel + sauna)
    if (parsed.sport && candidates.size < 25) {
      push(byDist(all.filter(p => matchesPlace(p, { ...radiusFilter, sport: parsed.sport, area: parsed.area || 'all' }))));
    }
    if ((parsed.sauna || parsed.jacuzzi || parsed.water) && candidates.size < 35) {
      push(byDist(all.filter(p => matchesPlace(p, { ...radiusFilter, area: parsed.area || 'all', sauna: parsed.sauna, jacuzzi: parsed.jacuzzi, water: parsed.water }))));
    }
  }
  // 2. Currently visible / filtered places on the map
  const vis = visibleList();
  push(byDist(vis.length ? vis : filtered()));
  // 3. Fallback named places across the region
  if (candidates.size < 30) push(byDist(all));

  return [...candidates.values()].slice(0, 60).map(p => ({
    id: p.id,
    name: p.name,
    chain: p.chainLabel || undefined,
    sports: p.sport.filter(s => s !== 'other').map(s => sportNames[s]),
    amenities: p.amenities,
    address: [p.address, areaLabel(p.area)].filter(Boolean).join(', '),
    area: areaLabel(p.area),
    distanceKm: +distanceKm(p, distBase).toFixed(1),
    hours: p.hours,
    website: p.website
  }));
}

function applyAgentFilters(af) {
  if (!af || typeof af !== 'object') return '';
  const applied = [];
  if (af.sport && (af.sport === 'all' || sportNames[af.sport])) {
    state.filters.sport = af.sport;
    if (af.sport !== 'all') applied.push(sportNames[af.sport]);
  }
  if (af.area) {
    state.filters.area = af.area;
    if (af.area !== 'all') applied.push(areaLabel(af.area));
  }
  if (af.chain && (af.chain === 'all' || clubChains[af.chain])) {
    state.filters.chain = af.chain;
    if (af.chain !== 'all') applied.push(clubChains[af.chain].label);
  }
  if (typeof af.water === 'boolean') { state.filters.water = af.water; if (af.water) applied.push('Бассейн'); }
  if (typeof af.sauna === 'boolean') { state.filters.sauna = af.sauna; if (af.sauna) applied.push('Сауна'); }
  if (typeof af.jacuzzi === 'boolean') { state.filters.jacuzzi = af.jacuzzi; if (af.jacuzzi) applied.push('Джакузи'); }
  state.filters.search = '';
  state.filters.liveQuery = null;
  $('searchInput').value = '';
  syncControls();
  // If strict combination yields 0 in OSM (e.g. padel + sauna tagged together), relax amenities on the map so pins appear
  if (!filtered().length && state.filters.sport !== 'all' && (state.filters.sauna || state.filters.jacuzzi || state.filters.water)) {
    state.filters.sauna = false; state.filters.jacuzzi = false; state.filters.water = false;
    syncControls();
  }
  render();
  if (af.area && af.area !== 'all') setArea(af.area);
  else if (filtered().length) fitToMatches();
  return applied.length ? `Фильтр карты: ${applied.join(' · ')}` : '';
}

async function askAI(question) {
  addMessage(question, { user: true });
  const waiting = document.createElement('div');
  waiting.className = 'bot-message agent-thinking';
  waiting.textContent = 'Анализирую площадки на карте…';
  $('chatBody').append(waiting);
  $('chatBody').scrollTop = $('chatBody').scrollHeight;
  try {
    const matches = buildAgentCandidatePlaces(question);
    const response = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, places: matches, filters: activeFilters(), history: chatHistory.slice(-6) })
    });
    const data = await response.json();
    waiting.remove();
    if (!response.ok) {
      addMessage(data.error || 'Не получилось ответить.');
      return;
    }
    const appliedBadge = applyAgentFilters(data.applyFilters);
    const recs = Array.isArray(data.recommendedIds) ? data.recommendedIds : [];
    const answer = data.answer || 'Не получилось ответить.';
    addMessage(answer, { recommendedIds: recs, appliedBadge });
    chatHistory.push({ role: 'user', text: question }, { role: 'assistant', text: answer });
    if (recs[0] && state.places.has(recs[0])) {
      selectPlace(recs[0], { fly: true, scrollCard: true });
    }
  } catch {
    waiting.remove();
    addMessage('Не получилось связаться с AI-агентом. Проверь интернет или подключение OpenAI на сервере.');
  }
}
$('aiOpen').addEventListener('click', openDrawer); $('closeDrawer').addEventListener('click', closeDrawer); $('drawerBackdrop').addEventListener('click', closeDrawer);
document.querySelectorAll('.suggestions button').forEach(b => b.addEventListener('click', () => { $('chatInput').value = b.textContent; $('chatForm').requestSubmit(); }));
$('chatForm').addEventListener('submit', e => { e.preventDefault(); const q = $('chatInput').value.trim(); if (!q) return; $('chatInput').value = ''; askAI(q); });
function settingsOpen() { $('settingsModal').classList.add('open'); }
function settingsClose() { $('settingsModal').classList.remove('open'); }
['settingsButton', 'footerSettings'].forEach(id => $(id).addEventListener('click', settingsOpen)); $('closeSettings').addEventListener('click', settingsClose); $('doneSettings').addEventListener('click', settingsClose); $('settingsModal').addEventListener('click', e => { if (e.target === $('settingsModal')) settingsClose(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeDrawer(); settingsClose(); clearSelection(); } });
fetch('/api/status').then(r => r.json()).then(d => { const el = $('keyStatus'); el.classList.toggle('ready', d.aiReady); el.innerHTML = `<span class="status-light"></span><span>${d.aiReady ? 'OpenAI подключён — AI-гид готов' : 'Ключ не настроен — добавь OPENAI_API_KEY на сервере'}</span>`; if (!d.aiReady) document.querySelector('.privacy-note').textContent = 'Для ответов AI сначала подключи OPENAI_API_KEY.'; }).catch(() => {});

map.on('load', () => {
  document.querySelector('#map .maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  ensureAccuracyLayer(); ensurePlaceLayers(map, placesGeo, highlightGeo, areaHighlightGeo);
  loadAreas(); loadSnapshot();
});
