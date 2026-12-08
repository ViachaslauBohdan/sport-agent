import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');

test('all map, location, search, district and amenity controls exist and have handlers', () => {
  for (const id of ['map', 'searchInput', 'searchButton', 'nearMe', 'recenter', 'tiltMap', 'fullscreenMap', 'styleToggle', 'styleMenu', 'waterFilter', 'saunaFilter', 'jacuzziFilter', 'placeList', 'resultCount']) {
    assert.match(html, new RegExp(`id="${id}"`), `markup includes #${id}`);
  }
  for (const area of ['Warszawa', 'Pruszków', 'Piastów', 'Piaseczno']) assert.match(html, new RegExp(`data-area="${area}"`));
  assert.match(app, /watchPosition\(/, 'live location follows position updates');
  assert.match(app, /clearWatch\(/, 'live location can be stopped');
  assert.match(app, /setStyle\(/, 'map style selector changes map style');
  assert.match(app, /pitch:active\?54:0/, '3D control toggles map pitch');
  assert.match(app, /requestFullscreen/, 'fullscreen control expands the map');
  assert.match(app, /selectPlace\(el\.dataset\.id, true\)/, 'clicking a result focuses the map on that venue');
  assert.match(app, /distanceKm\(a,state\.location\)/, 'sorting follows live location');
});

test('browser loads the app as an ES module and the core logic is shared with tests', () => {
  assert.match(html, /<script type="module" src="\/app\.js"><\/script>/);
  assert.match(app, /from '\.\/app-core\.js'/);
});
