// Draws the icons and writes sw.js with the current file list. Run after changing anything in docs/: node tools/build.js
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const docs = fileURLToPath(new URL('../docs/', import.meta.url));

export function serviceWorker() {
  const files = ['index.html', 'manifest.webmanifest', ...['css', 'icons', 'js'].flatMap((d) => readdirSync(docs + d).sort().map((f) => `${d}/${f}`))];
  const hash = createHash('sha256');
  for (const f of files) { const b = readFileSync(docs + f); hash.update(f).update(f.endsWith('.png') ? b : b.toString('utf8').replace(/\r\n/g, '\n')); }
  return `// Written by tools/build.js. Do not edit by hand.
const CACHE = 'flipside-${hash.digest('hex').slice(0, 12)}';
const FILES = ${JSON.stringify(['./', ...files.map((f) => `./${f}`)], null, 2)};
self.addEventListener('install', (e) => {
  // "reload" skips the browser's own cache, so a new version never mixes old and new files.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('flipside-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true }) ?? (e.request.mode === 'navigate' ? await c.match('./index.html') : null);
    return hit ?? fetch(e.request);
  }));
});
`;
}

async function icons() {
  const { chromium } = await import('playwright');
  const b = await chromium.launch(), page = await b.newPage();
  // The same score facing each player across the table.
  const seven = '<path d="M-10 -12.5H10L-3.5 12.5" />';
  const svg = (k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><rect width="100" height="50" fill="#d62f24"/><rect y="50" width="100" height="50" fill="#1c5fe5"/>
    <g transform="translate(50 50) scale(${k})" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(0 24)">${seven}</g><g transform="rotate(180) translate(0 24)">${seven}</g></g></svg>`;
  for (const [name, px, k] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['apple-touch-icon', 180, 1], ['icon-maskable-512', 512, .78]]) {
    await page.setViewportSize({ width: px, height: px });
    await page.setContent(`<style>*{margin:0}body{overflow:hidden}svg{display:block}</style>${svg(k)}`);
    await page.screenshot({ path: `${docs}icons/${name}.png` });
  }
  await b.close();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--icons')) await icons();
  writeFileSync(`${docs}sw.js`, serviceWorker());
  console.log('sw.js written');
}
