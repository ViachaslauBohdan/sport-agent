import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const layers = await readFile(new URL('../map-layers.js', import.meta.url), 'utf8');

test('all map, location, search, district, sort and amenity controls exist and have handlers', () => {
  for (const id of ['map', 'searchInput', 'clearSearch', 'searchButton', 'chainChips', 'areaExplorer', 'areaGroupTabs', 'areaPills', 'areaSearchInput', 'activeAreaBadge', 'nearMe', 'radiusPanel', 'radiusRange', 'radiusValue', 'stopLocation', 'recenter', 'tiltMap', 'fullscreenMap', 'styleToggle', 'styleMenu', 'sortButton', 'refreshArea', 'waterFilter', 'saunaFilter', 'jacuzziFilter', 'placeList', 'resultCount']) {
    assert.match(html, new RegExp(`id="${id}"`), `markup includes #${id}`);
  }
  for (const chain of ['all', 'zdrofit', 'calypso', 'well_fitness', 'cityfit', 'just_gym', 'xtreme', 'osir', 'other_club']) {
    assert.match(html, new RegExp(`data-chain="${chain}"`), `chain chip exists for ${chain}`);
  }
  for (const area of ['Warszawa', 'Pruszków', 'Piastów', 'Piaseczno']) assert.match(html, new RegExp(`data-area="${area}"`));
  for (const sport of ['padel', 'squash', 'tennis', 'table_tennis', 'football', 'basketball', 'volleyball', 'badminton', 'climbing', 'swimming', 'fitness', 'sauna']) {
    assert.match(html, new RegExp(`data-sport="${sport}"`), `chip exists for ${sport}`);
  }
  assert.match(app, /watchPosition\(/, 'live location follows position updates');
  assert.match(app, /clearWatch\(/, 'live location can be stopped');
  assert.match(app, /setStyle\(/, 'map style selector changes map style');
  assert.match(app, /pitch: active \? 54 : 0/, '3D control toggles map pitch');
  assert.match(app, /requestFullscreen/, 'fullscreen control expands the map');
  assert.match(app, /selectPlace\(card\.dataset\.id, \{ fly: true \}\)/, 'clicking a result focuses the map on that venue');
  assert.match(app, /filterAndSortPlaces\(/, 'sorting and filtering use shared core logic');
});

test('uses Tenerifly OpenFreeMap Liberty tiles by default and GPU-clustered markers', () => {
  assert.match(app, /https:\/\/tiles\.openfreemap\.org\/styles\/liberty/);
  assert.match(html, /data-style="liberty" class="style-option active"/);
  assert.match(layers, /cluster:\s*true/);
  assert.match(layers, /styleimagemissing/);
});

test('browser loads the app as an ES module and the core logic is shared with tests', () => {
  assert.match(html, /<script type="module" src="\/app\.js"><\/script>/);
  assert.match(app, /from '\.\/app-core\.js'/);
  assert.match(app, /from '\.\/map-layers\.js'/);
});
