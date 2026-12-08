import test from 'node:test';
import assert from 'node:assert/strict';
import placesHandler from '../api/places.js';
import askHandler from '../api/ask.js';
import { clearPlacesCache } from '../lib/overpass.js';

function responseMock() {
  return {
    code: 200, headers: {}, body: null,
    setHeader(key, value) { this.headers[key] = value; return this; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('places API validates map bounds before querying external map data', async () => {
  const res = responseMock();
  await placesHandler({ url: '/api/places?bbox=50,20,51,21' }, res);
  assert.equal(res.code, 400);
  assert.match(res.body.error, /outside the Warsaw area/);
});

test('places API queries Overpass mirrors, compacts elements and returns cached headers', async () => {
  clearPlacesCache();
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true, status: 200,
      text: async () => JSON.stringify({ elements: [{ type: 'node', id: 7, lat: 52.23, lon: 21.01, tags: { name: 'Club', sport: 'padel', 'tiger:cfcc': 'drop' } }] })
    };
  };
  try {
    const res = responseMock();
    await placesHandler({ url: '/api/places?bbox=52.20,20.95,52.26,21.08' }, res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body.elements, [{ type: 'node', id: 7, lat: 52.23, lon: 21.01, tags: { name: 'Club', sport: 'padel' } }]);
    assert.ok(requests.length >= 1);
    assert.match(decodeURIComponent(requests[0].options.body), /52\.20000,20\.95000,52\.26000,21\.08000/);
    assert.match(res.headers['Cache-Control'], /s-maxage=300/);
  } finally { globalThis.fetch = originalFetch; }
});

test('places API falls back across broken Overpass mirrors and reports failure when all fail', async () => {
  clearPlacesCache();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ remark: 'query timed out' }) });
  try {
    const res = responseMock();
    await placesHandler({ url: '/api/places?bbox=52.21,20.96,52.25,21.07' }, res);
    assert.equal(res.code, 502);
    assert.match(res.body.error, /query timed out/);
  } finally { globalThis.fetch = originalFetch; }
});

test('AI route enforces method and missing-key behavior', async () => {
  const oldKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const methodRes = responseMock();
    await askHandler({ method: 'GET', headers: {} }, methodRes);
    assert.equal(methodRes.code, 405);
    const keyRes = responseMock();
    await askHandler({ method: 'POST', headers: {}, body: { question: 'Where can I play?' } }, keyRes);
    assert.equal(keyRes.code, 503);
  } finally { if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});

test('AI route validates question, caps context and returns the model response', async () => {
  const oldKey = process.env.OPENAI_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = 'test-key';
  let sent;
  globalThis.fetch = async (_url, options) => {
    sent = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => ({ output: [{ content: [{ type: 'output_text', text: 'Попробуй клуб рядом.' }] }] }) };
  };
  try {
    const invalid = responseMock();
    await askHandler({ method: 'POST', headers: { 'x-forwarded-for': 'test-invalid-question' }, body: { question: ' ' } }, invalid);
    assert.equal(invalid.code, 400);

    const res = responseMock();
    const places = Array.from({ length: 65 }, (_, i) => ({ id: `node/${i}`, name: `Venue ${i}` }));
    await askHandler({ method: 'POST', headers: { 'x-forwarded-for': 'test-valid-question' }, body: { question: 'падел', places } }, res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body, { answer: 'Попробуй клуб рядом.', applyFilters: null, recommendedIds: [] });
    const context = sent.input;
    assert.match(context, /падел/);
    assert.equal((context.match(/"name":"Venue /g) || []).length, 60);

    // Structured JSON agent response with applyFilters and recommendedIds
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({
        output_text: JSON.stringify({
          answer: 'Рекомендую **Venue 1** и **Venue 2**.',
          applyFilters: { sport: 'padel', area: 'Warszawa', chain: null, water: null, sauna: true, jacuzzi: null },
          recommendedIds: ['node/1', 'node/2', 'node/999']
        })
      })
    });
    const agentRes = responseMock();
    await askHandler({ method: 'POST', headers: { 'x-forwarded-for': 'test-structured-agent' }, body: { question: 'падел с сауной', places } }, agentRes);
    assert.equal(agentRes.code, 200);
    assert.equal(agentRes.body.answer, 'Рекомендую **Venue 1** и **Venue 2**.');
    assert.deepEqual(agentRes.body.applyFilters, { sport: 'padel', area: 'Warszawa', sauna: true });
    assert.deepEqual(agentRes.body.recommendedIds, ['node/1', 'node/2']);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey;
  }
});
