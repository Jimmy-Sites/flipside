// Serves the app under a subfolder, exactly as GitHub Pages does: http://localhost:4173/flipside/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../docs/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
export const serve = (port = 4173) => new Promise((ok) => {
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!path.startsWith('/flipside/')) { res.writeHead(404).end('Not found'); return; }
    path = normalize(path.slice('/flipside/'.length) || 'index.html');
    if (path.startsWith('..')) { res.writeHead(403).end(); return; }
    try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': types[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' }).end(body); } catch { res.writeHead(404).end('Not found'); }
  }).listen(port, '127.0.0.1', () => ok(server));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) serve().then(() => console.log('http://localhost:4173/flipside/'));
