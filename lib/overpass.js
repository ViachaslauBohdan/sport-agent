// Shared OpenStreetMap (Overpass) loader used by the local server and the Vercel function.
export const FALLBACK_BOX = [52.20, 20.95, 52.26, 21.08];
export const REGION = { south: 51.82, west: 20.40, north: 52.68, east: 21.71 };
export const MAX_HALF = { lat: 0.105, lon: 0.145 };

export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://ovp.dresel.systems/api/interpreter'
];

const KEEP_TAGS = /^(name|name:en|name:pl|brand|operator|sport|sports|sport:primary|leisure|amenity|building|sauna|swimming_pool|jacuzzi|hot_tub|whirlpool|spa|water|addr:.*|website|contact:website|phone|contact:phone|opening_hours|fee|access|indoor|covered|surface)$/;
const SPORT_REGEX = 'padel|squash|tennis|table_tennis|soccer|football|futsal|basketball|volleyball|badminton|climbing|swimming|fitness|multi';

export class BoundsError extends Error {}

/** Validates "south,west,north,east" and shrinks it around its centre to the allowed query window. */
export function parseBox(rawBox) {
  if (!rawBox) return FALLBACK_BOX;
  const parsed = String(rawBox).split(',').map(Number);
  if (parsed.length !== 4 || parsed.some(n => !Number.isFinite(n))) throw new BoundsError('Invalid map bounds');
  const [south, west, north, east] = parsed;
  if (south < REGION.south || north > REGION.north || west < REGION.west || east > REGION.east || south >= north || west >= east) {
    throw new BoundsError('Map bounds are outside the Warsaw area');
  }
  const lat = (south + north) / 2, lon = (west + east) / 2;
  const halfLat = Math.min((north - south) / 2, MAX_HALF.lat), halfLon = Math.min((east - west) / 2, MAX_HALF.lon);
  return [lat - halfLat, lon - halfLon, lat + halfLat, lon + halfLon];
}

export function buildQuery(box, timeoutSec = 25) {
  const area = box.map(n => n.toFixed(5)).join(',');
  const open = '[access!~"^(private|no)$"]';
  return `[out:json][timeout:${timeoutSec}];(` +
    `nwr[leisure~"^(sports_centre|stadium|fitness_centre|swimming_pool|sauna|water_park|sports_hall)$"]${open}(${area});` +
    `nwr[leisure=pitch]${open}[sport~"${SPORT_REGEX}"](${area});` +
    `nwr[amenity~"^(sauna|public_bath)$"]${open}(${area});` +
    `nwr[sport~"padel|squash|climbing|badminton|swimming"][!leisure]${open}(${area});` +
    `);out center tags;`;
}

/** Keeps only the fields the client needs, which shrinks the payload ~5x. */
export function compactElements(elements = []) {
  const out = [];
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !el.tags) continue;
    const tags = {};
    for (const [key, value] of Object.entries(el.tags)) if (KEEP_TAGS.test(key)) tags[key] = value;
    out.push({ type: el.type, id: el.id, lat: +lat.toFixed(6), lon: +lon.toFixed(6), tags });
  }
  return out;
}

const cache = new Map();
const CACHE_MS = 10 * 60_000;

async function queryEndpoint(endpoint, query, signal) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
      'User-Agent': 'Sportly-Warsaw/1.1 (+https://sportly-warsaw.vercel.app/)'
    },
    body: new URLSearchParams({ data: query }).toString(),
    signal
  });
  const raw = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${cleanText(raw).slice(0, 160)}`);
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error(`unexpected response: ${cleanText(raw).slice(0, 160)}`); }
  if (!Array.isArray(data.elements) || (data.remark && !data.elements.length)) throw new Error(data.remark || 'no elements in response');
  return data;
}

/**
 * Fetches sport venues for a box. Public Overpass mirrors are often slow or broken, so all of them
 * are queried at once and the first valid answer wins; the rest are aborted.
 * If every mirror fails, a recent (even expired) cached answer is returned instead of an error.
 */
export async function fetchPlaces(box, { endpoints = OVERPASS_ENDPOINTS, timeoutMs = 25_000, queryTimeoutSec = 25 } = {}) {
  const query = buildQuery(box, queryTimeoutSec);
  const hit = cache.get(query);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const controllers = endpoints.map(() => new AbortController());
  const timer = setTimeout(() => controllers.forEach(c => c.abort(new Error('timeout'))), timeoutMs);
  const errors = [];
  try {
    const data = await Promise.any(endpoints.map((endpoint, i) => queryEndpoint(endpoint, query, controllers[i].signal)
      .then(result => { controllers.forEach((c, j) => j !== i && c.abort()); return result; })
      .catch(error => { errors.push(`${new URL(endpoint).host}: ${error.message}`); throw error; })));
    const result = { box: box.map(n => +n.toFixed(5)), elements: compactElements(data.elements) };
    cache.set(query, { at: Date.now(), data: result });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return result;
  } catch {
    if (hit) return { ...hit.data, stale: true };
    throw new Error(`OpenStreetMap сейчас не отвечает, попробуй ещё раз через минуту. (${errors.join(' | ')})`);
  } finally {
    clearTimeout(timer);
  }
}

export function clearPlacesCache() { cache.clear(); }

function cleanText(raw) {
  return String(raw)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}
