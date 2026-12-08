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
  sauna: '♨️', climbing: '🧗', multi: '🏅', sports_centre: '🏟️', other: '🏃'
};

export const SPORT_COLORS = {
  padel: '#1f8a5b', squash: '#7a4fc9', tennis: '#c2a100', table_tennis: '#d9534f', football: '#2e7d32',
  basketball: '#e67e22', volleyball: '#1e88e5', badminton: '#8e44ad', swimming: '#0288d1', fitness: '#37474f',
  sauna: '#c0392b', climbing: '#6d4c41', multi: '#327850', sports_centre: '#327850', other: '#5f7a6a'
};

export const CLUB_CHAINS = {
  zdrofit: { label: 'Zdrofit', pattern: /\bzdrofit\b|здрофит|здорофит/i },
  calypso: { label: 'Calypso', pattern: /\bcalypso\b|калипсо/i },
  well_fitness: { label: 'Well Fitness', pattern: /\bwell\s*fitness\b/i },
  cityfit: { label: 'CityFit', pattern: /\bcity\s*fit\b|ситифит/i },
  just_gym: { label: 'Just GYM', pattern: /\bjust\s*gym\b/i },
  xtreme: { label: 'Xtreme Fitness', pattern: /\bxtreme\s*fitness\b/i },
  energy: { label: 'Energy Fitness', pattern: /\benergy\s*fitness\b/i },
  total_fitness: { label: 'Total Fitness', pattern: /\btotal\s*fitness\b/i },
  osir: { label: 'OSiR / CRS', pattern: /\bg?osir\b|\bcrs\b|ośrodek sportu i rekreacji|osrodek sportu i rekreacji/i },
  other_club: { label: 'Другие клубы' }
};

export function detectClubChain(tags = {}) {
  const hay = `${tags.brand || ''} ${tags.operator || ''} ${tags.name || ''} ${tags['name:pl'] || ''} ${tags['name:en'] || ''}`;
  for (const [key, meta] of Object.entries(CLUB_CHAINS)) {
    if (meta.pattern && meta.pattern.test(hay)) return key;
  }
  const named = Boolean(tags.name || tags['name:en'] || tags['name:pl'] || tags.brand);
  if (named && /fitness_centre|sports_centre|swimming_pool|water_park|sauna|sports_hall|stadium/.test(`${tags.leisure || ''} ${tags.amenity || ''}`)) {
    return 'other_club';
  }
  return null;
}

export function matchChainFromSearch(search) {
  const value = String(search || '');
  return Object.keys(CLUB_CHAINS).find(key => CLUB_CHAINS[key].pattern?.test(value)) || null;
}

// [south, west, north, east]
export const AREA_BOXES = {
  'Warszawa': [52.08, 20.85, 52.38, 21.28],
  'Pruszków': [52.155, 20.75, 52.19, 20.84],
  'Piastów': [52.18, 20.82, 52.21, 20.87],
  'Piaseczno': [52.05, 20.98, 52.11, 21.08]
};

const AREA_TERMS = {
  'Śródmieście': /srodmiesc|средмест|центр\s+варшав/i,
  'Mokotów': /mokotow|мокот/i,
  'Wola': /\bwola\b|\bwoli\b|вол[яиею]\b/i,
  'Ursynów': /ursynow|урсын/i,
  'Bielany': /bielan|белян/i,
  'Praga-Południe': /praga[- ]?poludnie|праг\S*\s*полудн|саска|saska/i,
  'Praga-Północ': /praga[- ]?polnoc|праг\S*\s*пулноц/i,
  'Targówek': /targowek|таргув/i,
  'Bemowo': /bemow|бемов/i,
  'Ochota': /ochot|охот[аеыу]\b/i,
  'Białołęka': /bialolek|бялоленк/i,
  'Wawer': /\bwawer|вавер/i,
  'Żoliborz': /zoliborz|жолибож/i,
  'Wilanów': /wilanow|вилян/i,
  'Włochy': /wloch|влох[иах]/i,
  'Ursus': /\bursus|урсус/i,
  'Wesoła': /wesol|весол/i,
  'Rembertów': /rembertow|ремберт/i,
  'Konstancin-Jeziorna': /konstancin|констанцин/i,
  'Ożarów Mazowiecki': /ozarow|ожарув/i,
  'Grodzisk Mazowiecki': /grodzisk|гродзиск/i,
  'Nowy Dwór Mazowiecki': /nowy\s*dwor|новы[- ]?двур/i,
  'Mińsk Mazowiecki': /minsk\s*maz|миньск/i,
  'Góra Kalwaria': /gora\s*kalwaria|гура[- ]?кальвар/i,
  'Podkowa Leśna': /podkowa|подкова/i,
  'Stare Babice': /babice|бабице/i,
  'Pruszków': /pruszk|прушк/i,
  'Piastów': /piast|пяст/i,
  'Piaseczno': /piaseczn|пясечн/i,
  'Legionowo': /legionow|легионов/i,
  'Otwock': /otwock|отвоцк/i,
  'Józefów': /jozefow|юзефув/i,
  'Marki': /\bmarki\b|\bmarkach\b|марк(и|ах)\b/i,
  'Ząbki': /zabki|зомбк/i,
  'Zielonka': /zielonk|зелёнк|зеленк/i,
  'Kobyłka': /kobylk|кобылк/i,
  'Wołomin': /wolomin|воломин/i,
  'Radzymin': /radzymin|радзымин/i,
  'Łomianki': /lomiank|ломянк/i,
  'Jabłonna': /jablonn|яблонн/i,
  'Nieporęt': /nieporet|непорент/i,
  'Wieliszew': /wieliszew|велишев/i,
  'Izabelin': /izabelin|изабелин/i,
  'Raszyn': /raszyn|рашин/i,
  'Lesznowola': /lesznowol|лешновол/i,
  'Michałowice': /michalowic|михаловиц/i,
  'Nadarzyn': /nadarzyn|надажин/i,
  'Brwinów': /brwinow|брвинув/i,
  'Milanówek': /milanowek|милянув/i,
  'Sulejówek': /sulejowek|сулеюв/i,
  'Wiązowna': /wiazown|вёнзовн|вязовн/i,
  'Halinów': /halinow|халинув/i,
  'Karczew': /karczew|карчев/i,
  'Błonie': /\bbloni|блоне/i,
  'Serock': /serock|сероцк/i,
  'Tarczyn': /tarczyn|тарчин/i,
  'Warszawa': /warsz|warsaw|варшав/i
};

const SPORT_TAGS = {
  padel: ['padel'], squash: ['squash'], tennis: ['tennis'], table_tennis: ['table_tennis', 'table tennis', 'ping_pong'],
  football: ['football', 'soccer', 'futsal'], basketball: ['basketball'], volleyball: ['volleyball', 'beachvolleyball'],
  badminton: ['badminton'], swimming: ['swimming'], fitness: ['fitness', 'gym', 'crossfit'], sauna: ['sauna'],
  climbing: ['climbing', 'boulder', 'bouldering'], multi: ['multi']
};

// Order matters: more specific terms first ("настольный теннис" before "теннис").
export const SPORT_TERMS = {
  table_tennis: /table[ _-]?tennis|ping[ _-]?pong|настольн\S*(\s+теннис\S*)?|пинг[ -]?понг/i,
  padel: /padel|падел\S*/i,
  squash: /squash|сквош\S*/i,
  tennis: /\btennis\b|теннис\S*|корт\S*/i,
  football: /football|soccer|futsal|футбол\S*|футзал\S*/i,
  basketball: /basketball|баскетбол\S*/i,
  volleyball: /volleyball|волейбол\S*/i,
  badminton: /badminton|бадминтон\S*/i,
  swimming: /swimming|\bpool\b|бассейн\S*|плаван\S*/i,
  fitness: /fitness|\bgym\b|фитнес\S*|тренажер\S*|тренажёр\S*|качалк\S*/i,
  sauna: /sauna|саун\S*|бан[яиюе]\b/i,
  climbing: /climbing|boulder\S*|скалолаз\S*|скалодром\S*|боулдер\S*/i
};

const STOP_WORDS = new Set(['рядом', 'около', 'возле', 'хочу', 'найди', 'найти', 'где', 'в', 'на', 'и', 'с', 'со', 'для', 'по', 'у', 'мне', 'поиграть', 'играть', 'сходить', 'есть', 'что-нибудь', 'места', 'место', 'near', 'me', 'in', 'the', 'a', 'and', 'with']);

export const normalizeText = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/ё/g, 'е');

export function sportsFromTags(tags = {}) {
  const values = [tags.sport, tags.sports, tags['sport:primary']]
    .filter(Boolean).flatMap(value => String(value).split(/[;,]/).map(s => s.trim().toLowerCase()));
  const found = Object.entries(SPORT_TAGS)
    .filter(([, aliases]) => values.some(value => aliases.includes(value)))
    .map(([key]) => key);
  const name = normalizeText(tags.name);
  if (/padel/.test(name)) found.push('padel');
  if (/squash/.test(name)) found.push('squash');
  if (tags.leisure === 'swimming_pool' || tags.amenity === 'swimming_pool' || tags.leisure === 'water_park') found.push('swimming');
  if (tags.amenity === 'sauna' || tags.leisure === 'sauna' || tags.sauna === 'yes' || tags.amenity === 'public_bath') found.push('sauna');
  if (tags.leisure === 'fitness_centre' || tags.amenity === 'fitness_centre') found.push('fitness');
  if (/sports_centre|stadium|sports_hall/.test(`${tags.leisure || ''} ${tags.amenity || ''} ${tags.building || ''}`)) found.push('sports_centre');
  const unique = [...new Set(found)];
  // "multi" alone is vague; keep it only when nothing more specific is known.
  const specific = unique.filter(s => s !== 'multi');
  return specific.length ? specific : (unique.length ? unique : ['other']);
}

export function amenitiesFromTags(tags = {}) {
  const amenities = [];
  const yes = v => v && v !== 'no';
  const name = normalizeText(tags.name);
  if (tags.leisure === 'swimming_pool' || tags.amenity === 'swimming_pool' || tags.leisure === 'water_park' || yes(tags.swimming_pool) || yes(tags.water) || /(^|;)swimming(;|$)/.test(tags.sport || '') || /aquapark|aquaspa|plywalnia|wodny park/.test(name)) amenities.push('Вода / бассейн');
  if (yes(tags.sauna) || tags.amenity === 'sauna' || tags.leisure === 'sauna' || tags.amenity === 'public_bath' || /(^|;)sauna(;|$)/.test(tags.sport || '') || /\bsaun|\btermy\b|aquaspa/.test(name)) amenities.push('Сауна');
  if (yes(tags.jacuzzi) || yes(tags.hot_tub) || yes(tags.whirlpool) || yes(tags.spa) || /jacuzzi|aquapark|aquaspa|wodny park|\btermy\b|\bspa\b/.test(name) || (tags.leisure === 'water_park' && !/odkryta|letnie|plac zabaw|tor przeszkod/.test(name))) amenities.push('Джакузи');
  return amenities;
}

export function detectArea(lat, lon, tags = {}) {
  const locality = normalizeText(`${tags['addr:city'] || ''} ${tags['addr:suburb'] || ''} ${tags['addr:town'] || ''}`);
  if (/piaseczno/.test(locality)) return 'Piaseczno';
  if (/pruszk/.test(locality)) return 'Pruszków';
  if (/piast/.test(locality)) return 'Piastów';
  for (const name of ['Pruszków', 'Piastów', 'Piaseczno', 'Warszawa']) {
    const box = AREA_BOXES[name];
    if (lat >= box[0] && lat <= box[2] && lon >= box[1] && lon <= box[3]) return name;
  }
  return 'Окрестности Варшавы';
}

export const AREA_LABELS = {
  'Warszawa': 'Варшава',
  'Śródmieście': 'Средместье', 'Mokotów': 'Мокотув', 'Wola': 'Воля', 'Ursynów': 'Урсынув',
  'Bielany': 'Беляны', 'Praga-Południe': 'Прага-Полудне', 'Praga-Północ': 'Прага-Пулноц',
  'Targówek': 'Таргувек', 'Bemowo': 'Бемово', 'Ochota': 'Охота', 'Białołęka': 'Бялоленка',
  'Wawer': 'Вавер', 'Żoliborz': 'Жолибож', 'Wilanów': 'Вилянув', 'Włochy': 'Влохи',
  'Ursus': 'Урсус', 'Wesoła': 'Весола', 'Rembertów': 'Рембертув',
  'Pruszków': 'Прушкув', 'Piastów': 'Пястув', 'Piaseczno': 'Пясечно',
  'Konstancin-Jeziorna': 'Констанцин-Езёрна', 'Lesznowola': 'Лешноволя', 'Raszyn': 'Рашин',
  'Michałowice': 'Михаловице', 'Nadarzyn': 'Надажин', 'Brwinów': 'Брвинув',
  'Podkowa Leśna': 'Подкова-Лесьна', 'Milanówek': 'Милянувек', 'Grodzisk Mazowiecki': 'Гродзиск-Мазовецки',
  'Ożarów Mazowiecki': 'Ожарув-Мазовецки', 'Stare Babice': 'Старе-Бабице', 'Izabelin': 'Изабелин',
  'Łomianki': 'Ломянки', 'Czosnów': 'Чоснув', 'Jabłonna': 'Яблонна', 'Legionowo': 'Легионово',
  'Wieliszew': 'Велишев', 'Nieporęt': 'Непорент', 'Marki': 'Марки', 'Ząbki': 'Зомбки',
  'Zielonka': 'Зелёнка', 'Kobyłka': 'Кобылка', 'Wołomin': 'Воломин', 'Radzymin': 'Радзымин',
  'Sulejówek': 'Сулеювек', 'Halinów': 'Халинув', 'Wiązowna': 'Вёнзовна', 'Józefów': 'Юзефув',
  'Otwock': 'Отвоцк', 'Karczew': 'Карчев', 'Celestynów': 'Целестынув', 'Góra Kalwaria': 'Гура-Кальвария',
  'Prażmów': 'Пражмув', 'Tarczyn': 'Тарчин', 'Żabia Wola': 'Жабя-Воля', 'Błonie': 'Блоне',
  'Leszno': 'Лешно', 'Nowy Dwór Mazowiecki': 'Новы-Двур-Мазовецки', 'Dębe Wielkie': 'Дембе-Вельке',
  'Klembów': 'Клембув', 'Dąbrówka': 'Домбрувка', 'Serock': 'Сероцк', 'Pomiechówek': 'Помехувек',
  'Zakroczym': 'Закрочим', 'Kołbiel': 'Колбель', 'Mińsk Mazowiecki': 'Миньск-Мазовецки',
  'Stanisławów': 'Станиславув', 'Poświętne': 'Посвентне', 'Nasielsk': 'Насельск',
  'Sobienie-Jeziory': 'Собене-Езёры', 'Somianka': 'Сомянка', 'Tłuszcz': 'Тлущ',
  'Chynów': 'Хынув', 'Leoncin': 'Леонцин', 'Siennica': 'Сенница', 'Osieck': 'Осецк',
  'Pokrzywnica': 'Покшивница', 'Grójec': 'Груец'
};
export const areaLabel = area => AREA_LABELS[area] || area;

export function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    const intersect = ((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInAreaFeature(lon, lat, feature) {
  const b = feature?.properties?.bbox;
  if (b && (lat < b[0] || lon < b[1] || lat > b[2] || lon > b[3])) return false;
  const geom = feature?.geometry;
  if (!geom) return false;
  if (geom.type === 'Polygon') return pointInRing(lon, lat, geom.coordinates[0]);
  if (geom.type === 'MultiPolygon') return geom.coordinates.some(poly => pointInRing(lon, lat, poly[0]));
  return false;
}

/** Assigns exact Warsaw district or suburb polygon to a place using data/areas.json features. */
export function assignAreaFromPolygons(place, areaFeatures = []) {
  for (const f of areaFeatures) {
    const g = f.properties?.group;
    if (g === 'city') continue; // check specific 18 districts and 61 suburbs first
    if (pointInAreaFeature(place.lon, place.lat, f)) {
      const id = f.properties.id;
      place.areaId = id;
      if (g === 'district') {
        place.district = id;
        place.area = 'Warszawa';
      } else {
        place.district = null;
        place.area = id;
      }
      const extra = normalizeText(`${id} ${areaLabel(id)} ${f.properties.nameRu || ''}`);
      if (!place.raw.includes(extra)) place.raw += ` ${extra}`;
      return id;
    }
  }
  return place.area;
}

export function placeFromElement(element) {
  const tags = element?.tags || {};
  const lat = element?.lat ?? element?.center?.lat;
  const lon = element?.lon ?? element?.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const sports = sportsFromTags(tags);
  const amenities = amenitiesFromTags(tags);
  const fallbackName = sports[0] && sports[0] !== 'other' ? `${SPORT_NAMES[sports[0]]} · площадка` : 'Спортивная площадка';
  const named = Boolean(tags.name || tags['name:en'] || tags['name:pl'] || tags.brand);
  const name = tags.name || tags['name:en'] || tags['name:pl'] || tags.brand || fallbackName;
  const address = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const area = detectArea(lat, lon, tags);
  const chain = detectClubChain(tags);
  const chainLabel = chain && chain !== 'other_club' ? CLUB_CHAINS[chain]?.label : '';
  const raw = normalizeText([name, tags.brand, chainLabel, ...sports.map(sport => SPORT_NAMES[sport]), ...amenities, tags.leisure, tags.sport, address, tags['addr:city'], tags['addr:suburb'], area, areaLabel(area)].filter(Boolean).join(' '));
  return {
    id: `${element.type}/${element.id}`, lat, lon, name, named, chain, chainLabel, tags, sport: sports, amenities,
    address: address || tags['addr:suburb'] || tags['addr:city'] || '', area, raw,
    website: tags.website || tags['contact:website'] || '', phone: tags.phone || tags['contact:phone'] || '',
    hours: tags.opening_hours || ''
  };
}

export function distanceKm(place, location = WARSAW) {
  const radians = value => value * Math.PI / 180;
  const [lat, lon] = location;
  const dLat = radians(place.lat - lat), dLon = radians(place.lon - lon);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat)) * Math.cos(radians(place.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function matchesPlace(place, filters = {}) {
  const lq = filters.liveQuery;
  const sport = (filters.sport && filters.sport !== 'all') ? filters.sport : lq?.sport;
  const area = (filters.area && filters.area !== 'all') ? filters.area : lq?.area;
  const chain = (filters.chain && filters.chain !== 'all') ? filters.chain : lq?.chain;
  if (sport && sport !== 'all' && !place.sport.includes(sport)) return false;
  if (area && area !== 'all') {
    if (area === 'Warszawa') {
      if (place.area !== 'Warszawa' && !place.district) return false;
    } else if (place.area !== area && place.areaId !== area && place.district !== area) {
      return false;
    }
  }
  if (chain && chain !== 'all' && place.chain !== chain) return false;
  if ((filters.water || lq?.water) && !place.amenities.includes('Вода / бассейн')) return false;
  if ((filters.sauna || lq?.sauna) && !place.amenities.includes('Сауна')) return false;
  if ((filters.jacuzzi || lq?.jacuzzi) && !place.amenities.includes('Джакузи')) return false;
  if (filters.named && !place.named) return false;
  if (filters.location && Number.isFinite(filters.radiusKm) && filters.radiusKm > 0) {
    if (distanceKm(place, filters.location) > filters.radiusKm) return false;
  }
  if (filters.bounds && !inBounds(place, filters.bounds)) return false;
  const words = normalizeText(filters.search).trim().split(/\s+/).filter(Boolean);
  return words.every(word => place.raw.includes(word));
}

export function inBounds(place, [south, west, north, east]) {
  return place.lat >= south && place.lat <= north && place.lon >= west && place.lon <= east;
}

export function filterAndSortPlaces(places, filters = {}, location = WARSAW, sort = 'distance') {
  const list = places.filter(place => matchesPlace(place, filters));
  if (sort === 'name') return list.sort((a, b) => (b.named - a.named) || a.name.localeCompare(b.name, 'pl'));
  return list.sort((a, b) => distanceKm(a, location) - distanceKm(b, location));
}

export function matchSportFromSearch(search) {
  const value = String(search || '');
  return Object.keys(SPORT_TERMS).find(key => SPORT_TERMS[key].test(value)) || null;
}

/**
 * Turns free text like "падел с сауной в Пясечно" into structured filters:
 * the recognised sport, district and amenities become filters, the rest stays a text search.
 */
export function parseSearch(search) {
  let rest = String(search || '');
  const result = { sport: null, area: null, chain: null, water: false, sauna: false, jacuzzi: false, text: '' };
  if (/джакузи|jacuzzi|hot.?tub|гидромассаж/i.test(rest)) { result.jacuzzi = true; rest = rest.replace(/джакузи|jacuzzi|hot.?tub|гидромассаж\S*/gi, ' '); }
  const chain = matchChainFromSearch(rest);
  if (chain) { result.chain = chain; rest = rest.replace(new RegExp(CLUB_CHAINS[chain].pattern.source, 'gi'), ' '); }
  const sport = matchSportFromSearch(rest);
  if (sport) {
    // When a club chain is already matched (e.g. "Здорофит с сауной"), treat sauna/swimming as amenity checkboxes
    if (chain && sport === 'sauna') result.sauna = true;
    else if (chain && sport === 'swimming') result.water = true;
    else result.sport = sport;
    rest = rest.replace(new RegExp(SPORT_TERMS[sport].source, 'gi'), ' ');
  }
  // A second sport-like word (e.g. "падел и сауна") becomes an amenity when possible.
  if (SPORT_TERMS.sauna.test(rest)) { result.sauna = true; rest = rest.replace(new RegExp(SPORT_TERMS.sauna.source, 'gi'), ' '); }
  if (SPORT_TERMS.swimming.test(rest)) { result.water = true; rest = rest.replace(new RegExp(SPORT_TERMS.swimming.source, 'gi'), ' '); }
  for (const [area, term] of Object.entries(AREA_TERMS)) {
    const normRest = normalizeText(rest);
    if (term.test(rest) || term.test(normRest)) {
      result.area = area;
      rest = rest.replace(new RegExp(`\\S*(${term.source})\\S*`, 'gi'), ' ');
      break;
    }
  }
  result.text = rest.split(/[\s,.!?]+/).filter(word => word && !STOP_WORDS.has(word.toLowerCase())).join(' ');
  return result;
}

export function clampMapBounds(bounds, limits = { south: 51.82, west: 20.40, north: 52.68, east: 21.71, halfLat: 0.105, halfLon: 0.145 }) {
  let south = Math.max(limits.south, bounds.south), west = Math.max(limits.west, bounds.west);
  let north = Math.min(limits.north, bounds.north), east = Math.min(limits.east, bounds.east);
  if (![south, west, north, east].every(Number.isFinite) || south >= north || west >= east) return null;
  const centerLat = (south + north) / 2, centerLon = (west + east) / 2;
  const halfLat = Math.min((north - south) / 2, limits.halfLat), halfLon = Math.min((east - west) / 2, limits.halfLon);
  south = +(centerLat - halfLat).toFixed(5); north = +(centerLat + halfLat).toFixed(5);
  west = +(centerLon - halfLon).toFixed(5); east = +(centerLon + halfLon).toFixed(5);
  return [south, west, north, east];
}

/** Snaps a box outward to a coarse grid so small pans reuse the same request (and server cache). */
export function snapBox([south, west, north, east], step = 0.02) {
  const down = v => +(Math.floor(v / step) * step).toFixed(5), up = v => +(Math.ceil(v / step) * step).toFixed(5);
  return [down(south), down(west), up(north), up(east)];
}

export function boxContains(outer, inner) {
  return outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
}

export function placesToGeoJSON(places, selectedId = null) {
  return {
    type: 'FeatureCollection',
    features: places.map(p => {
      const icon = p.sport.find(s => s !== 'other' && s !== 'sports_centre') || p.sport[0] || 'other';
      return { type: 'Feature', id: p.id, geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { id: p.id, icon, name: p.name, named: p.named ? 1 : 0, selected: p.id === selectedId ? 1 : 0 } };
    })
  };
}

export function makeRadiusCircle(lat, lon, radiusMeters, stepDeg = 4) {
  const points = [], earth = 6371008.8, lat1 = lat * Math.PI / 180, lon1 = lon * Math.PI / 180;
  const angular = Math.max(12, Math.min(Number(radiusMeters) || 50, 50_000)) / earth;
  for (let bearing = 0; bearing <= 360; bearing += stepDeg) {
    const brng = Math.min(bearing, 360) * Math.PI / 180;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(brng));
    const lon2 = lon1 + Math.atan2(Math.sin(brng) * Math.sin(angular) * Math.cos(lat1), Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2));
    points.push([lon2 * 180 / Math.PI, lat2 * 180 / Math.PI]);
  }
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [points] } }] };
}

export function radiusBounds(lat, lon, radiusKm) {
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
  return [lat - dLat, lon - dLon, lat + dLat, lon + dLon];
}

export function googleMapsRouteUrl(place, userLocation = null) {
  const params = new URLSearchParams({ api: '1', destination: `${place.lat},${place.lon}` });
  if (Array.isArray(userLocation) && userLocation.length === 2 && userLocation.every(Number.isFinite)) {
    params.set('origin', `${userLocation[0].toFixed(6)},${userLocation[1].toFixed(6)}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function makeAccuracyCircle(lat, lon, radiusMeters) {
  return makeRadiusCircle(lat, lon, Math.min(Number(radiusMeters) || 50, 5000), 8);
}
