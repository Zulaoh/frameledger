import test from 'node:test';
import assert from 'node:assert/strict';
import { compareImages, describeEntry, paintMarks, toMarkdown } from '../compare.mjs';

const WHITE = [255, 255, 255];

/** A synthetic page: each block has distinct content per row, separated by blank rows. */
function page(width, height, blocks) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const image = { width, height, data };
  for (const { x = 0, y, w = width, h, seed, color } of blocks) {
    for (let r = y; r < Math.min(height, y + h); r++) {
      for (let c = x; c < x + w; c++) {
        const ink = color ?? ((Math.imul((c - x + 1) * 7919 + (r - y + 1) * 104729 + seed * 1299709, 2654435761) >>> 28) < 6 ? [seed * 20, 40, 90] : WHITE);
        data.set(ink, (r * width + c) * 4);
      }
    }
  }
  return image;
}
const kinds = result => result.entries.map(e => e.kind);

test('identical images have no entries', () => {
  const a = page(80, 60, [{ y: 10, h: 20, seed: 1 }]);
  const r = compareImages(a, a);
  assert.equal(r.identical, true);
  assert.equal(r.changedRows, 0);
  assert.deepEqual(r.entries, []);
});

test('an inserted band is one addition and one move, not a changed page', () => {
  const a = page(120, 300, [{ y: 10, h: 40, seed: 1 }, { y: 70, h: 60, seed: 2 }, { y: 150, h: 120, seed: 3 }]);
  const b = page(120, 340, [{ y: 10, h: 40, seed: 1 }, { y: 60, h: 30, seed: 7 }, { y: 110, h: 60, seed: 2 }, { y: 190, h: 120, seed: 3 }]);
  const r = compareImages(a, b);
  assert.deepEqual(kinds(r), ['added', 'moved']);
  assert.equal(r.entries[0].h, 40);
  assert.equal(r.entries[1].shift, 40);
  assert.equal(r.changedRows, 40);
  assert.ok(r.flatRows > 200, `only ${r.flatRows} rows flagged by position`);
});

test('removed rows are reported at their baseline position', () => {
  const b = page(120, 200, [{ y: 10, h: 40, seed: 1 }, { y: 70, h: 100, seed: 3 }]);
  const a = page(120, 250, [{ y: 10, h: 40, seed: 1 }, { y: 60, h: 40, seed: 5 }, { y: 120, h: 100, seed: 3 }]);
  const removed = compareImages(a, b).entries.find(e => e.kind === 'removed');
  assert.equal(removed.ah, 50);
  assert.ok(removed.ay >= 50 && removed.ay <= 60);
});

test('fixed-height screenshots mark overflow as an edge effect, not an edit', () => {
  const a = page(120, 200, [{ y: 10, h: 30, seed: 1 }, { y: 50, h: 140, seed: 2 }]);
  const b = page(120, 200, [{ y: 10, h: 30, seed: 1 }, { y: 50, h: 24, seed: 9 }, { y: 74, h: 126, seed: 2 }]);
  const r = compareImages(a, b);
  assert.equal(r.entries.find(e => e.kind === 'added').h, 24);
  assert.equal(r.entries.find(e => e.kind === 'removed').edge, true);
  assert.equal(r.changedRows, 24);
});

test('a fixed sidebar does not hide a shift in the main column', () => {
  const sidebar = { x: 0, y: 0, w: 40, h: 300, seed: 4 };
  const a = page(200, 300, [sidebar, { x: 60, y: 20, w: 140, h: 40, seed: 1 }, { x: 60, y: 80, w: 140, h: 200, seed: 2 }]);
  const b = page(200, 300, [sidebar, { x: 60, y: 20, w: 140, h: 40, seed: 1 }, { x: 60, y: 80, w: 140, h: 32, seed: 8 }, { x: 60, y: 112, w: 140, h: 188, seed: 2 }]);
  const r = compareImages(a, b);
  assert.equal(r.entries.find(e => e.kind === 'moved').shift, 32);
  assert.ok(r.entries.every(e => e.x >= 60));
});

test('a recoloured block names both colours and stays in place', () => {
  const block = color => page(100, 80, [{ y: 5, h: 10, seed: 1 }, { x: 20, y: 40, w: 50, h: 20, color }]);
  const r = compareImages(block([0, 0, 255]), block([0, 128, 0]));
  assert.deepEqual(kinds(r), ['recolored']);
  assert.equal(describeEntry(r.entries[0]), '#0000ff became #008000');
  const { x, y, w, h } = r.entries[0];
  assert.deepEqual([x, y, w, h], [20, 40, 50, 20]);
});

test('a removed table row starts at its divider, not inside its text', () => {
  const table = seeds => page(100, 40 + seeds.length * 40, seeds.flatMap((seed, i) => [{ y: 20 + i * 40, h: 1, color: [200, 200, 200] }, { y: 34 + i * 40, h: 12, seed }]));
  const removed = compareImages(table([1, 2, 3, 4]), table([1, 2, 4])).entries.find(e => e.kind === 'removed');
  assert.deepEqual([removed.at, removed.ah], [100, 40]);
});

test('a short band on a sparse fixed-height page is still an insertion', () => {
  const lines = tops => tops.map((y, i) => ({ y, w: 60, h: 12, seed: i + 1 }));
  const a = page(200, 300, lines([20, 60, 100, 140]));
  const b = page(200, 300, [...lines([20, 130, 170, 210]), { y: 50, h: 50, color: [255, 215, 0] }]);
  assert.equal(compareImages(a, b).entries.find(e => e.kind === 'moved').shift, 70);
});

test('a replaced bottom section is an edit, not rows crossing the edge', () => {
  const build = seed => page(120, 300, [{ y: 10, h: 40, seed: 1 }, { y: 100, h: 200, seed }]);
  assert.deepEqual(kinds(compareImages(build(2), build(3))), ['changed']);
});

test('distant edits are separate entries', () => {
  const a = page(200, 100, []);
  const b = page(200, 100, [{ x: 10, y: 10, w: 20, h: 10, seed: 1 }, { x: 150, y: 70, w: 20, h: 10, seed: 2 }]);
  assert.equal(compareImages(a, b).entries.length, 2);
});

test('tolerance ignores small channel changes', () => {
  const tone = v => page(10, 10, [{ y: 0, h: 10, color: [v, v, v] }]);
  assert.equal(compareImages(tone(100), tone(116), 16).identical, true);
  assert.equal(compareImages(tone(100), tone(117), 16).changedRows, 10);
});

test('different widths are compared and reported', () => {
  const r = compareImages(page(100, 50, [{ y: 10, h: 10, seed: 1 }]), page(90, 50, [{ y: 10, h: 10, seed: 1 }]));
  assert.equal(r.entries[0].kind, 'resized');
  assert.equal(r.identical, false);
});

test('invalid input is rejected', () => {
  const ok = page(4, 4, []);
  assert.throws(() => compareImages({ width: 4, height: 4, data: [1] }, ok), RangeError);
  assert.throws(() => compareImages(ok, ok, 256), RangeError);
});

test('marks and Markdown reflect the entries', () => {
  const a = page(40, 40, []);
  const b = page(40, 40, [{ x: 0, y: 0, w: 8, h: 8, color: [0, 0, 0] }]);
  const r = compareImages(a, b);
  assert.ok(paintMarks(b, r)[0] > 150);
  assert.match(toMarkdown('home', r, 'accepted'), /\*\*home\*\* \(accepted\).*\n\n\| No\./);
});
