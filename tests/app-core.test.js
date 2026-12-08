import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  AREA_BOXES, CLUB_CHAINS, SPORT_NAMES, amenitiesFromTags, assignAreaFromPolygons, clampMapBounds, detectArea, detectClubChain, distanceKm,
  filterAndSortPlaces, googleMapsRouteUrl, makeAccuracyCircle, makeRadiusCircle, matchSportFromSearch, matchesPlace,
  parseSearch, placeFromElement, placesToGeoJSON, radiusBounds, sportsFromTags
} from '../app-core.js';

const sportTags = {
  padel: { sport: 'padel' }, squash: { sport: 'squash' }, tennis: { sport: 'tennis' },
  table_tennis: { sport: 'table_tennis' }, football: { sport: 'football' }, basketball: { sport: 'basketball' },
  volleyball: { sport: 'volleyball' }, badminton: { sport: 'badminton' }, swimming: { sport: 'swimming' },
  fitness: { sport: 'fitness' }, sauna: { amenity: 'sauna' }, climbing: { sport: 'climbing' }
};

test('recognizes every sport category supported by the filters', () => {
  for (const [sport, tags] of Object.entries(sportTags)) assert.ok(sportsFromTags(tags).includes(sport), `tag maps to ${sport}`);
  assert.ok(sportsFromTags({ leisure: 'swimming_pool' }).includes('swimming'));
  assert.ok(sportsFromTags({ leisure: 'sports_centre' }).includes('sports_centre'));
  assert.ok(sportsFromTags({ sport: 'tennis;padel' }).includes('padel'));
});

test('detects water, sauna and jacuzzi amenities independently', () => {
  assert.deepEqual(amenitiesFromTags({ swimming_pool: 'yes' }), ['Вода / бассейн']);
  assert.deepEqual(amenitiesFromTags({ sauna: 'yes' }), ['Сауна']);
  assert.deepEqual(amenitiesFromTags({ hot_tub: 'yes' }), ['Джакузи']);
  assert.deepEqual(amenitiesFromTags({ water: 'yes', amenity: 'sauna', jacuzzi: 'yes' }), ['Вода / бассейн', 'Сауна', 'Джакузи']);
});

const venues = [
  placeFromElement({ type: 'node', id: 1, lat: 52.23, lon: 21.01, tags: { name: 'Central padel', sport: 'padel', sauna: 'yes', jacuzzi: 'yes', swimming_pool: 'yes', 'addr:city': 'Warszawa' } }),
  placeFromElement({ type: 'node', id: 2, lat: 52.18, lon: 20.80, tags: { name: 'Pruszkow Tennis', sport: 'tennis', 'addr:city': 'Pruszków' } }),
  placeFromElement({ type: 'node', id: 3, lat: 52.08, lon: 21.03, tags: { name: 'Piaseczno pool', leisure: 'swimming_pool', 'addr:city': 'Piaseczno' } })
];

test('sport, district and text filters compose as AND conditions', () => {
  assert.deepEqual(venues.filter(p => matchesPlace(p, { sport: 'padel' })).map(p => p.id), ['node/1']);
  assert.deepEqual(venues.filter(p => matchesPlace(p, { area: 'Piaseczno' })).map(p => p.id), ['node/3']);
  assert.deepEqual(venues.filter(p => matchesPlace(p, { search: 'central padel' })).map(p => p.id), ['node/1']);
  assert.deepEqual(venues.filter(p => matchesPlace(p, { sport: 'padel', area: 'Piaseczno' })), []);
  assert.deepEqual(venues.filter(p => matchesPlace(p, { search: 'does not exist' })), []);
});

test('water, sauna and jacuzzi checkboxes each filter and combine correctly', () => {
  assert.deepEqual(venues.filter(p => matchesPlace(p, { water: true })).map(p => p.id), ['node/1', 'node/3']);
  for (const filter of ['sauna', 'jacuzzi']) assert.deepEqual(venues.filter(p => matchesPlace(p, { [filter]: true })).map(p => p.id), ['node/1']);
  assert.deepEqual(venues.filter(p => matchesPlace(p, { water: true, sauna: true, jacuzzi: true })).map(p => p.id), ['node/1']);
  assert.deepEqual(venues.filter(p => matchesPlace(p, { sauna: true, sport: 'tennis' })), []);
});

test('assigns nearby districts and maps known Russian sport searches', () => {
  assert.equal(detectArea(52.18, 20.80, {}), 'Pruszków');
  assert.equal(detectArea(52.195, 20.84, {}), 'Piastów');
  assert.equal(detectArea(52.08, 21.03, {}), 'Piaseczno');
  assert.equal(matchSportFromSearch('Падел рядом'), 'padel');
  assert.equal(matchSportFromSearch('сквош'), 'squash');
  assert.equal(matchSportFromSearch('настольный теннис'), 'table_tennis');
  assert.equal(matchSportFromSearch('бассейн'), 'swimming');
  assert.equal(matchSportFromSearch('сауна'), 'sauna');
  assert.equal(matchSportFromSearch('хочу волейбол'), 'volleyball');
  assert.equal(matchSportFromSearch('что-нибудь рядом'), null);
  assert.ok(Object.keys(AREA_BOXES).length >= 4);
  assert.ok(Object.keys(SPORT_NAMES).length >= 12);
});

test('distance is measured from live location and nearest places sort first', () => {
  const live = [52.18, 20.80];
  const sorted = filterAndSortPlaces(venues, {}, live);
  assert.equal(sorted[0].id, 'node/2');
  assert.equal(distanceKm(venues[1], live), 0);
  assert.ok(distanceKm(venues[0], live) > 1);
});

test('map request bounds are clamped to Greater Warsaw (<= 20 km) and reject non-overlapping bounds', () => {
  const bounds = clampMapBounds({ south: 51.9, west: 20.4, north: 52.7, east: 21.7 });
  assert.deepEqual(bounds, [52.185, 20.905, 52.395, 21.195]);
  assert.equal(clampMapBounds({ south: 50, west: 20, north: 51, east: 21 }), null);
  assert.equal(clampMapBounds({ south: NaN, west: 20.9, north: 52.3, east: 21.1 }), null);
});

test('live location accuracy geometry is a closed GeoJSON polygon', () => {
  const geo = makeAccuracyCircle(52.23, 21.01, 50);
  const ring = geo.features[0].geometry.coordinates[0];
  assert.equal(geo.type, 'FeatureCollection');
  assert.ok(ring.length > 30);
  assert.deepEqual(ring[0], ring.at(-1));
  assert.ok(ring.every(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat)));
});

test('parseSearch extracts sport, district and amenities without leaving stale keywords that zero out results', () => {
  const parsed = parseSearch('Падел с сауной в Пясечно рядом');
  assert.equal(parsed.sport, 'padel');
  assert.equal(parsed.sauna, true);
  assert.equal(parsed.area, 'Piaseczno');
  assert.equal(parsed.text, '');

  const nearby = parseSearch('бассейн и джакузи рядом');
  assert.equal(nearby.sport, 'swimming');
  assert.equal(nearby.jacuzzi, true);
  assert.equal(nearby.text, '');
});

test('amenitiesFromTags ignores negative tags and street names containing sauna/pool', () => {
  assert.deepEqual(amenitiesFromTags({ sauna: 'no', 'addr:street': 'Saunowa' }), []);
  assert.deepEqual(amenitiesFromTags({ swimming_pool: 'no', jacuzzi: 'no' }), []);
});

test('placesToGeoJSON outputs valid point features with sport icon keys', () => {
  const geo = placesToGeoJSON(venues, 'node/1');
  assert.equal(geo.features.length, 3);
  assert.equal(geo.features[0].properties.icon, 'padel');
  assert.equal(geo.features[0].properties.selected, 1);
  assert.deepEqual(geo.features[0].geometry.coordinates, [21.01, 52.23]);
});

test('radius filtering keeps only venues inside the blue circle around user location', () => {
  const userLoc = [52.23, 21.01]; // right at venues[0]
  assert.deepEqual(venues.filter(p => matchesPlace(p, { location: userLoc, radiusKm: 2 })).map(p => p.id), ['node/1']);
  assert.equal(venues.filter(p => matchesPlace(p, { location: userLoc, radiusKm: 30 })).length, 3);
  const circle = makeRadiusCircle(userLoc[0], userLoc[1], 3000);
  assert.ok(circle.features[0].geometry.coordinates[0].length > 80);
  const box = radiusBounds(userLoc[0], userLoc[1], 3);
  assert.ok(box[0] < userLoc[0] && box[2] > userLoc[0] && box[1] < userLoc[1] && box[3] > userLoc[1]);
});

test('googleMapsRouteUrl builds Google Maps directions with origin when user location is active', () => {
  const urlWithoutLoc = googleMapsRouteUrl(venues[0], null);
  assert.match(urlWithoutLoc, /google\.com\/maps\/dir\/\?api=1&destination=52\.23%2C21\.01/);
  assert.doesNotMatch(urlWithoutLoc, /origin=/);

  const urlWithLoc = googleMapsRouteUrl(venues[0], [52.2297, 21.0122]);
  assert.match(urlWithLoc, /origin=52\.229700%2C21\.012200/);
  assert.match(urlWithLoc, /destination=52\.23%2C21\.01/);
});

test('detects and filters sports club chains (Zdrofit, Calypso, Well Fitness, CityFit, OSiR, other clubs)', () => {
  assert.equal(detectClubChain({ name: 'Zdrofit Mokotów', leisure: 'fitness_centre' }), 'zdrofit');
  assert.equal(detectClubChain({ name: 'Calypso Klub Fitness', leisure: 'fitness_centre' }), 'calypso');
  assert.equal(detectClubChain({ brand: 'Well Fitness', leisure: 'fitness_centre' }), 'well_fitness');
  assert.equal(detectClubChain({ name: 'CityFit Rondo ONZ', leisure: 'fitness_centre' }), 'cityfit');
  assert.equal(detectClubChain({ name: 'Pływalnia OSiR Żoliborz', leisure: 'swimming_pool' }), 'osir');
  assert.equal(detectClubChain({ name: 'Local Gym Studio', leisure: 'fitness_centre' }), 'other_club');
  assert.equal(detectClubChain({ leisure: 'pitch', sport: 'soccer' }), null);

  const chainVenues = [
    placeFromElement({ type: 'node', id: 10, lat: 52.23, lon: 21.01, tags: { name: 'Zdrofit Krucza', leisure: 'fitness_centre', sauna: 'yes' } }),
    placeFromElement({ type: 'node', id: 11, lat: 52.22, lon: 21.02, tags: { name: 'Calypso Europlex', leisure: 'fitness_centre' } }),
    placeFromElement({ type: 'node', id: 12, lat: 52.21, lon: 21.03, tags: { name: 'Boutique Pilates', leisure: 'fitness_centre' } })
  ];
  assert.deepEqual(chainVenues.filter(p => matchesPlace(p, { chain: 'zdrofit' })).map(p => p.id), ['node/10']);
  assert.deepEqual(chainVenues.filter(p => matchesPlace(p, { chain: 'calypso' })).map(p => p.id), ['node/11']);
  assert.deepEqual(chainVenues.filter(p => matchesPlace(p, { chain: 'other_club' })).map(p => p.id), ['node/12']);

  // Russian/typo search "Здорофит с сауной" maps to Zdrofit chain + sauna
  const parsed = parseSearch('Здорофит с сауной рядом');
  assert.equal(parsed.chain, 'zdrofit');
  assert.equal(parsed.sauna, true);
  assert.equal(parsed.text, '');
  assert.ok(Object.keys(CLUB_CHAINS).length >= 10);
});

test('data/areas.json includes all 18 Warsaw districts and suburbs <= 20 km and assigns places by polygon', async () => {
  const areas = JSON.parse(await readFile(new URL('../data/areas.json', import.meta.url), 'utf8'));
  const districts = areas.features.filter(f => f.properties.group === 'district');
  const suburbs = areas.features.filter(f => f.properties.group === 'suburb');
  assert.equal(districts.length, 18, 'all 18 Warsaw dzielnice present');
  assert.ok(suburbs.length >= 50, 'all suburbs within 20 km present');
  assert.ok(suburbs.every(f => f.properties.distKm <= 20), 'every suburb is within 20 km of Warsaw border');

  const mokotowPlace = placeFromElement({ type: 'node', id: 101, lat: 52.193, lon: 21.035, tags: { name: 'Mokotów Gym', leisure: 'fitness_centre' } });
  assignAreaFromPolygons(mokotowPlace, areas.features);
  assert.equal(mokotowPlace.district, 'Mokotów');
  assert.ok(matchesPlace(mokotowPlace, { area: 'Mokotów' }));
  assert.ok(matchesPlace(mokotowPlace, { area: 'Warszawa' }), 'Warsaw city filter includes all 18 districts');
  assert.ok(!matchesPlace(mokotowPlace, { area: 'Wola' }));

  const legionowoPlace = placeFromElement({ type: 'node', id: 102, lat: 52.404, lon: 20.928, tags: { name: 'Legionowo Arena', leisure: 'sports_centre' } });
  assignAreaFromPolygons(legionowoPlace, areas.features);
  assert.equal(legionowoPlace.area, 'Legionowo');
  assert.ok(matchesPlace(legionowoPlace, { area: 'Legionowo' }));
  assert.ok(!matchesPlace(legionowoPlace, { area: 'Warszawa' }));

  assert.equal(parseSearch('фитнес на Мокотуве').area, 'Mokotów');
  assert.equal(parseSearch('бассейн в Легионово').area, 'Legionowo');
});
