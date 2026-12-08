export const WARSAW = [52.2297, 21.0122];

export const SPORT_NAMES = {
  padel: 'Падел', squash: 'Сквош', tennis: 'Теннис', table_tennis: 'Настольный теннис',
  football: 'Футбол', basketball: 'Баскетбол', volleyball: 'Волейбол', badminton: 'Бадминтон',
  swimming: 'Бассейн', fitness: 'Фитнес', sauna: 'Сауна', climbing: 'Скалолазание',
  multi: 'Мультиспорт', sports_centre: 'Спортклуб', other: 'Спорт'
};

export const SPORT_ICONS = {
  padel: '🎾', squash: '🏸', tennis: '🎾', table_tennis: '🏓', football: '⚽',
  basketball: '🏀', volleyball: '🏐', badminton: '🏸', swimming: '🏊', fitness: '🏋️',
  sauna: '♨', climbing: '🧗', multi: '✦', sports_centre: '🏟️', other: '🏃'
};

export const AREA_BOXES = {
  'Warszawa': [52.08, 20.85, 52.38, 21.28],
  'Pruszków': [52.155, 20.75, 52.19, 20.84],
  'Piastów': [52.18, 20.82, 52.21, 20.87],
  'Piaseczno': [52.05, 20.98, 52.11, 21.08]
};

const SPORT_TAGS = {
  padel: ['padel'], squash: ['squash'], tennis: ['tennis'], table_tennis: ['table_tennis', 'table tennis', 'ping_pong'],
  football: ['football', 'soccer', 'futsal'], basketball: ['basketball'], volleyball: ['volleyball'],
  badminton: ['badminton'], swimming: ['swimming'], fitness: ['fitness', 'gym'], sauna: ['sauna'],
  climbing: ['climbing', 'boulder']
};

export const SPORT_TERMS = {
  padel: /padel|падел/i, squash: /squash|сквош/i, table_tennis: /table[ _-]?tennis|ping[ _-]?pong|настольн\w*\s+теннис|настольный\s+теннис/i,
  tennis: /(^|[;\s])tennis($|[;\s])/i, football: /football|soccer|futsal/i,
  basketball: /basketball|баскетбол/i, volleyball: /volleyball|волейбол/i, badminton: /badminton|бадминтон/i,
  swimming: /swimming|pool|бассейн/i, fitness: /fitness|gym|training|фитнес/i, sauna: /sauna|steam.?bath|саун/i,
  climbing: /climbing|boulder|скалолаз/i, football: /football|soccer|futsal|футбол/i,
  tennis: /(^|[;\s])tennis($|[;\s])|теннис/i
};

export function sportsFromTags(tags = {}) {
  const values = [tags.sport, tags.sports, tags['sport:primary']]
    .filter(Boolean).flatMap(value => String(value).split(/[;,]/).map(s => s.trim().toLowerCase()));
  const found = Object.entries(SPORT_TAGS)
    .filter(([, aliases]) => values.some(value => aliases.includes(value)))
    .map(([key]) => key);
  if (tags.leisure === 'swimming_pool' || tags.amenity === 'swimming_pool') found.push('swimming');
  if (tags.amenity === 'sauna' || tags.sauna === 'yes') found.push('sauna');
  if (/sports_centre|stadium|fitness_centre/.test(`${tags.leisure || ''} ${tags.amenity || ''}`)) found.push('sports_centre');
  return [...new Set(found.length ? found : ['other'])];
}

export function amenitiesFromTags(tags = {}) {
  const serialized = JSON.stringify(tags).toLowerCase();
  const amenities = [];
  if (tags.leisure === 'swimming_pool' || tags.amenity === 'swimming_pool' || tags.swimming_pool === 'yes' || tags.water === 'yes' || /swimming_pool/.test(serialized)) amenities.push('Вода / бассейн');
  if (tags.sauna === 'yes' || tags.amenity === 'sauna' || /sauna/.test(serialized)) amenities.push('Сауна');
  if (tags.jacuzzi === 'yes' || tags.hot_tub === 'yes' || /jacuzzi|hot_tub/.test(serialized)) amenities.push('Джакузи');
  return amenities;
}

export function detectArea(lat, lon, tags = {}) {
  const locality = `${tags['addr:city'] || ''} ${tags['addr:suburb'] || ''} ${tags['addr:town'] || ''}`.toLowerCase();
  if (/piaseczno/.test(locality)) return 'Piaseczno';
  if (/pruszk/.test(locality)) return 'Pruszków';
  if (/piast/.test(locality)) return 'Piastów';
  for (const name of ['Pruszków', 'Piastów', 'Piaseczno', 'Warszawa']) {
    const box = AREA_BOXES[name];
    if (lat >= box[0] && lat <= box[2] && lon >= box[1] && lon <= box[3]) return name;
  }
  return 'Окрестности Варшавы';
}

export function placeFromElement(element) {
  const tags = element?.tags || {};
  const lat = element?.lat ?? element?.center?.lat;
  const lon = element?.lon ?? element?.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const name = tags.name || tags['name:en'] || tags['name:pl'] || tags.brand || 'Спортивная площадка без названия';
  const sports = sportsFromTags(tags);
  const amenities = amenitiesFromTags(tags);
  const address = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const area = detectArea(lat, lon, tags);
  const raw = [name, ...sports.map(sport => SPORT_NAMES[sport]), ...amenities, tags.leisure, tags.sport].filter(Boolean).join(' ').toLowerCase();
  return { id: `${element.type}/${element.id}`, lat, lon, name, tags, sport: sports, amenities, address: address || tags['addr:suburb'] || tags['addr:city'] || '', area, raw };
}

export function distanceKm(place, location = WARSAW) {
  const radians = value => value * Math.PI / 180;
  const [lat, lon] = location;
  const dLat = radians(place.lat - lat), dLon = radians(place.lon - lon);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat)) * Math.cos(radians(place.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function matchesPlace(place, filters = {}) {
  if (filters.sport && filters.sport !== 'all' && !place.sport.includes(filters.sport)) return false;
  if (filters.area && filters.area !== 'all' && place.area !== filters.area) return false;
  if (filters.water && !place.amenities.includes('Вода / бассейн')) return false;
  if (filters.sauna && !place.amenities.includes('Сауна')) return false;
  if (filters.jacuzzi && !place.amenities.includes('Джакузи')) return false;
  const words = String(filters.search || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return words.every(word => place.raw.includes(word));
}

export function filterAndSortPlaces(places, filters = {}, location = WARSAW) {
  return places.filter(place => matchesPlace(place, filters)).sort((a, b) => distanceKm(a, location) - distanceKm(b, location));
}

export function matchSportFromSearch(search) {
  const value = String(search || '').toLowerCase();
  const priority = ['table_tennis', ...Object.keys(SPORT_TERMS).filter(key => key !== 'table_tennis')];
  return priority.find(key => SPORT_TERMS[key].test(value)) || null;
}

export function clampMapBounds(bounds, limits = { south: 52.02, west: 20.62, north: 52.48, east: 21.38, halfLat: 0.105, halfLon: 0.145 }) {
  let south = Math.max(limits.south, bounds.south), west = Math.max(limits.west, bounds.west);
  let north = Math.min(limits.north, bounds.north), east = Math.min(limits.east, bounds.east);
  if (![south, west, north, east].every(Number.isFinite) || south >= north || west >= east) return null;
  const centerLat = (south + north) / 2, centerLon = (west + east) / 2;
  const halfLat = Math.min((north - south) / 2, limits.halfLat), halfLon = Math.min((east - west) / 2, limits.halfLon);
  south = +(centerLat - halfLat).toFixed(5); north = +(centerLat + halfLat).toFixed(5);
  west = +(centerLon - halfLon).toFixed(5); east = +(centerLon + halfLon).toFixed(5);
  return [south, west, north, east];
}

export function makeAccuracyCircle(lat, lon, radiusMeters) {
  const points = [], earth = 6371008.8, lat1 = lat * Math.PI / 180, lon1 = lon * Math.PI / 180;
  const angular = Math.max(12, Math.min(Number(radiusMeters) || 50, 5000)) / earth;
  for (let bearing = 0; bearing <= 360; bearing += 8) {
    const brng = bearing * Math.PI / 180;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(brng));
    const lon2 = lon1 + Math.atan2(Math.sin(brng) * Math.sin(angular) * Math.cos(lat1), Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2));
    points.push([lon2 * 180 / Math.PI, lat2 * 180 / Math.PI]);
  }
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [points] } }] };
}
