import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildReport, loadParts } from '../report.mjs';

const parts = await loadParts(name => readFile(new URL(`../${name}`, import.meta.url), 'utf8'));
const result = { changedRows: 40, flatRows: 300, after: { width: 9, height: 340 }, tolerance: 16, entries: [{ kind: 'moved', x: 0, y: 8, h: 12, shift: 48 }] };

test('the viewer becomes one script without imports or repeated names', () => {
  assert.doesNotMatch(parts.script, /^(import|export) |<\/script/m);
  assert.doesNotThrow(() => new Function(parts.script)); // Parses it, which also finds a name declared twice.
});

test('names cannot leave the page or the data', () => {
  const html = buildReport({ title: '<Example>', parts, frames: [{ name: '</script><img src=x>', result, before: 'data:image/png;base64,AA', after: 'b' }] });
  assert.match(html, /<title>&lt;Example&gt;/);
  assert.doesNotMatch(html, /<Example>|<\/script><img|<img src=x>/);
  const [, data] = html.match(/id="data">(.*?)<\/script>/);
  assert.equal(JSON.parse(data)[0].name, '</script><img src=x>');
  assert.doesNotMatch(data, /changedRows/, 'the page compares the images itself');
});

test('the changes are readable without scripts', () => {
  const html = buildReport({ title: 'x', parts, frames: [{ name: 'a', result }, { name: 'b', status: 'new' }] });
  assert.match(html, /<noscript>.*40 of 340 rows changed; .* flag 300/);
  assert.match(html, /12 rows moved down 48 px/);
  assert.match(html, /New screenshot, with no baseline yet/);
});
