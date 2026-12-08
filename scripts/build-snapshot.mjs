// Downloads every sport venue in Warsaw and the nearby suburbs from OpenStreetMap into data/places.json.
// The app loads this snapshot instantly, so the map and filters never wait on slow public Overpass servers.
// Usage: npm run snapshot
import { writeFile, mkdir } from 'node:fs/promises';
import { fetchPlaces, REGION } from '../lib/overpass.js';

const box = [REGION.south, REGION.west, REGION.north, REGION.east];
console.log('Загружаю спортивные места для', box.join(','), '— это может занять до 3 минут…');
const started = Date.now();
const data = await fetchPlaces(box, { timeoutMs: 240_000, queryTimeoutSec: 180 });
const snapshot = { generatedAt: new Date().toISOString(), source: 'OpenStreetMap contributors (ODbL)', box, elements: data.elements };
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/places.json', import.meta.url), JSON.stringify(snapshot));
console.log(`Готово: ${data.elements.length} мест за ${Math.round((Date.now() - started) / 1000)} с → data/places.json`);
