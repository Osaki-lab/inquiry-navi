// 手元で動かすための小さなサーバー（node server.js）。公開時は Vercel が api/search.js を使う。
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from './api/search.js';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

// Vercel と同じ形（res.status().json()）にそろえる
function wrap(res) {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); };
  return res;
}

http.createServer(async (req, res) => {
  wrap(res);
  if (req.url.startsWith('/api/search')) {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 10_000) req.destroy(); });
    req.on('end', () => {
      try { req.body = JSON.parse(data || '{}'); } catch { req.body = {}; }
      handler(req, res);
    });
    return;
  }
  const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  const file = join(root, path === '/' ? 'index.html' : path);
  if (!file.startsWith(root)) { res.statusCode = 403; res.end(); return; }
  try {
    const body = await readFile(file);
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end('not found');
  }
}).listen(Number(process.env.PORT) || 3000, () => {
  console.log(`探究ナビ: http://localhost:${Number(process.env.PORT) || 3000}`);
});
