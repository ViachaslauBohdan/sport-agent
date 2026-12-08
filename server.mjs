import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 4173);
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

async function body(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 100_000) throw new Error('Request too large'); }
  return JSON.parse(raw || '{}');
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/api/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ aiReady: Boolean(process.env.OPENAI_API_KEY) }));
    }
    if (url.pathname === '/api/places') {
      const rawBox = url.searchParams.get('bbox');
      let box=[52.20,20.95,52.26,21.08];
      if(rawBox){const parsed=rawBox.split(',').map(Number);if(parsed.length!==4||parsed.some(n=>!Number.isFinite(n)))throw new Error('Invalid map bounds');const [south,west,north,east]=parsed;if(south<52.02||north>52.48||west<20.62||east>21.38||south>=north||west>=east)throw new Error('Map bounds are outside the Warsaw area');const lat=(south+north)/2,lon=(west+east)/2,halfLat=Math.min((north-south)/2,.105),halfLon=Math.min((east-west)/2,.145);box=[lat-halfLat,lon-halfLon,lat+halfLat,lon+halfLon];}
      const [south,west,north,east]=box;const area=`${south.toFixed(5)},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)}`;
      const query = `[out:json][timeout:8];(nwr[leisure~"sports_centre|stadium|pitch|fitness_centre|swimming_pool"](${area});nwr[amenity~"sauna|public_bath|fitness_centre|swimming_pool"](${area});nwr[sport~"padel|squash|tennis|table_tennis|football|basketball|volleyball|badminton|climbing|swimming|fitness"](${area}););out center tags 300;`;
      const upstream = await fetch('https://ovp.dresel.systems/api/interpreter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json', 'User-Agent': 'Sportly-Warsaw/1.0 (+https://sportly-warsaw.vercel.app/)' }, body: new URLSearchParams({data:query}).toString(), signal: AbortSignal.timeout(9_000) });
      const raw = await upstream.text();
      if (!upstream.ok) throw new Error(`Map data service returned ${upstream.status}: ${raw.slice(0,300)}`);
      let data; try { data=JSON.parse(raw); } catch { throw new Error(`Map service returned an unexpected response: ${raw.slice(0,300)}`); }
      if(data.remark)throw new Error(data.remark);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' });
      return res.end(JSON.stringify(data));
    }
    if (url.pathname === '/api/ask' && req.method === 'POST') {
      if (!process.env.OPENAI_API_KEY) { res.writeHead(503, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'Добавьте OPENAI_API_KEY в переменные окружения сервера.' })); }
      const { question, places = [], filters = {} } = await body(req);
      const compactPlaces = places.slice(0, 60).map(p => ({ name: p.name, sports: p.sports, amenities: p.amenities, address: p.address }));
      const payload = {
        model: process.env.OPENAI_MODEL || 'gpt-5.4-mini',
        instructions: 'Ты — русскоязычный спортивный гид по Варшаве и ближайшим пригородам. Отвечай кратко и полезно. Используй только переданный список площадок, не выдумывай адреса, цены, часы работы или доступность. Объясняй, что данные OpenStreetMap могут быть неполными и сведения о сауне/джакузи стоит уточнить у клуба. Подбирай варианты под запрос и сообщай, если точных совпадений нет.',
        input: `Запрос пользователя: ${String(question || '').slice(0, 1500)}\nТекущие фильтры: ${JSON.stringify(filters)}\nНайденные места на карте: ${JSON.stringify(compactPlaces)}`,
        max_output_tokens: 500
      };
      const upstream = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(45_000) });
      const result = await upstream.json();
      if (!upstream.ok) { res.writeHead(upstream.status, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: result.error?.message || 'Ошибка OpenAI API' })); }
      const answer = (result.output || []).flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('\n');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ answer: answer || 'Не удалось получить ответ.' }));
    }
    const pathname = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    const safePath = normalize(pathname).replace(/^([/\\])+/, '');
    const file = await readFile(join(root, safePath));
    res.writeHead(200, { 'Content-Type': mime[extname(safePath)] || 'application/octet-stream' });
    return res.end(file);
  } catch (error) {
    const status = error.message === 'Request too large' ? 413 : 500;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: error.message || 'Ошибка сервера' }));
  }
});

server.listen(port, () => console.log(`Sportly открыт: http://localhost:${port}`));
