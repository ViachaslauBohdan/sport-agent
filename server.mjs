import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import placesHandler from './api/places.js';
import askHandler from './api/ask.js';
import statusHandler from './api/status.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 4173);
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const routes = { '/api/places': placesHandler, '/api/ask': askHandler, '/api/status': statusHandler };
const PUBLIC = new Set(['/index.html', '/app.js', '/app-core.js', '/map-layers.js', '/styles.css', '/data/places.json', '/data/areas.json']);

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 100_000) throw Object.assign(new Error('Request too large'), { status: 413 }); }
  try { return JSON.parse(raw || '{}'); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

/** Gives Node's ServerResponse the small Vercel-style API (status/json) the handlers in /api expect. */
function vercelResponse(res) {
  res.status = code => { res.statusCode = code; return res; };
  res.json = body => { if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); return res; };
  return res;
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  vercelResponse(res);
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const handler = routes[url.pathname];
    if (handler) {
      if (req.method === 'POST') req.body = await readJson(req);
      return await handler(req, res);
    }
    const pathname = url.pathname === '/' ? '/index.html' : normalize(decodeURIComponent(url.pathname));
    if (!PUBLIC.has(pathname)) return res.status(404).json({ error: 'Not found' });
    const file = await readFile(join(root, pathname));
    res.writeHead(200, { 'Content-Type': mime[extname(pathname)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    return res.end(file);
  } catch (error) {
    if (!res.headersSent) res.status(error.status || 500).json({ error: error.message || 'Ошибка сервера' });
    else res.end();
  }
});

server.listen(port, () => console.log(`Sportly открыт: http://localhost:${port}`));
