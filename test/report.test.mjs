import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport } from '../report.mjs';

test('the report lists entries and escapes names', () => {
  const result = { changedRows: 40, flatRows: 300, after: { width: 9, height: 340 }, tolerance: 16, entries: [{ kind: 'moved', x: 0, y: 8, h: 12, shift: 48 }] };
  const html = buildReport({ title: '<Example>', result, before: 'data:image/png;base64,AA', after: 'b"', marks: 'c' });
  assert.match(html, /&lt;Example&gt;/);
  assert.doesNotMatch(html, /<Example>|b""/);
  assert.match(html, /40 of 340 rows changed; .* flag 300/);
  assert.match(html, /12 rows moved down 48 px/);
});
