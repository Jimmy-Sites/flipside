// Puts screenshots on one contact sheet: node tools/sheet.js out.png name1 name2 ...
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const [out, ...names] = process.argv.slice(2);
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1500, height: 100 } });
await p.setContent(`<body style="margin:8px;background:#999;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:12px">${names.map((n) => `<figure style="margin:0"><img style="height:430px;display:block;max-width:930px" src="data:image/png;base64,${readFileSync(`tests/screenshots/${n}.png`).toString('base64')}">${n}</figure>`).join('')}`);
await p.screenshot({ path: out, fullPage: true });
await b.close();
