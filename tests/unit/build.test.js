import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { serviceWorker } from '../../tools/build.js';
const read = (f) => readFileSync(new URL(`../../docs/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('the offline file list is up to date (run: node tools/build.js)', () => assert.equal(read('sw.js'), serviceWorker()));
test('no path is absolute, so the app works from a subfolder', () => {
  for (const f of ['index.html', 'manifest.webmanifest', 'css/app.css', 'sw.js']) assert.doesNotMatch(read(f), /(src|href)="\/|"\/(?!\/)|url\(\//, f);
});
