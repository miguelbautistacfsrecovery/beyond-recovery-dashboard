import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

// Local only: pick the service-account key up off disk so the dev server can
// exercise the same live-read path the deployment uses.
if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
  const keyPath = path.resolve(root, '../thriver-dashboard-2-bfaf80f04026.json');
  try {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = await fs.readFile(keyPath, 'utf8');
    console.log('Loaded service account key from', keyPath);
  } catch {
    console.log('No local service account key; the snapshot fallback will be used.');
  }
}
if (!process.env.DASH_PASSWORD) process.env.DASH_PASSWORD = 'beyondgrowth2026';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); return res; };

  if (url.pathname.startsWith('/api/')) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    req.body = raw ? JSON.parse(raw) : {};
    req.query = Object.fromEntries(url.searchParams);
    try {
      const mod = await import(`./api/${url.pathname.slice(5)}.js?t=${Date.now()}`);
      await mod.default(req, res);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'dev_error', message: error.message });
    }
    return;
  }

  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  try {
    const body = await fs.readFile(path.join(root, 'public', file));
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
});

server.listen(3200, () => console.log('http://localhost:3200'));
