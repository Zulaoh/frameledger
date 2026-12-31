import test from 'node:test';
import assert from 'node:assert/strict';
import { changeKey, compareImages, countChanges, describeEntry, gather, paintMarks, toMarkdown } from '../compare.mjs';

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

test('an ignored area hides its own changes and nothing else', () => {
  const a = page(100, 80, [{ y: 5, h: 10, seed: 1 }]);
  const b = page(100, 80, [{ y: 5, h: 10, seed: 1 }, { x: 10, y: 30, w: 20, h: 10, seed: 2 }, { x: 60, y: 60, w: 20, h: 10, seed: 3 }]);
  const r = compareImages(a, b, 16, [[10, 30, 20, 10]]);
  assert.equal(r.entries.length, 1);
  assert.ok(r.entries[0].y >= 60);
  assert.equal(compareImages(a, b, 16, [[0, 0, 500, 500]]).identical, true);
});

test('an ignored area follows its rows when they move', () => {
  const blocks = (push, clock) => [{ y: 10, h: 40, seed: 1 }, { x: 10, y: 70 + push, w: 60, h: 20, seed: clock }, { y: 110 + push, h: 100, seed: 3 }];
  const a = page(120, 240, blocks(0, 4));
  const b = page(120, 280, [...blocks(40, 5), { y: 55, h: 30, seed: 8 }]);
  assert.ok(kinds(compareImages(a, b)).includes('changed'));
  assert.deepEqual(kinds(compareImages(a, b, 16, [[10, 70, 60, 20]])), ['added', 'moved']);
});

test('invalid ignored areas are rejected', () => {
  const a = page(4, 4, []);
  for (const region of [[0, 0, 0, 1], [0, 0, 1], [-1, 0, 1, 1], [0, 0, 1.5, 1], [NaN, 0, 1, 1]]) assert.throws(() => compareImages(a, a, 16, [region]), RangeError);
});

test('a page too tall for one exact alignment is split at unique rows', () => {
  // Like text, no two of these rows are the same.
  const rows = (list, height) => {
    const image = page(64, height, []);
    list.forEach((seed, i) => { for (let r = 0; r < 20; r++) image.data.set([seed & 255, seed >> 8, r * 10], ((i * 30 + r) * 64 + (r % 7) * 5) * 4); });
    return image;
  };
  const list = Array.from({ length: 400 }, (_, i) => i + 1);
  const a = rows(list, 12000);
  const b = rows([...list.slice(0, 5), 900, 901, ...list.slice(5, 300), 950, ...list.slice(301)], 12060);
  const r = compareImages(a, b);
  assert.equal(r.tooTall, false);
  assert.deepEqual(kinds(r), ['added', 'moved', 'changed']);
  assert.equal(r.entries[0].h, 60);
  assert.equal(r.runs.reduce((sum, run) => sum + (run.type === 'cut' ? 0 : run.n), 0), 12060, 'every row of the revision is covered once');
});

const key = (a, b) => changeKey(a, b, compareImages(a, b));
/** A page of its own below a shared header, with or without a notice pushing it down. */
const site = (seed, height, notice, extra = []) => page(160, height + (notice ? 40 : 0), [{ y: 0, h: 20, color: [30, 30, 60] }, ...(notice ? [{ x: 10, y: 30, w: 140, h: 30, seed: notice }] : []),
  { x: 10, y: notice ? 70 : 30, w: 100 + seed, h: 60, seed }, { x: 10, y: notice ? 150 : 110, w: 120, h: 30, seed: seed + 1 }, ...extra]);

test('the same notice on different pages gives the same key', () => {
  const keys = [[1, 200], [3, 260], [5, 340]].map(([seed, height]) => key(site(seed, height), site(seed, height, 9)));
  assert.ok(keys[0]);
  assert.deepEqual(new Set(keys).size, 1);
});

test('screenshots are not alike when anything new differs', () => {
  const same = key(site(1, 200), site(1, 200, 9));
  assert.notEqual(key(site(3, 200), site(3, 200, 8)), same, 'another notice');
  assert.notEqual(key(site(3, 200), site(3, 200, 9, [{ x: 40, y: 205, w: 12, h: 9, color: [200, 0, 0] }])), same, 'the same notice and one more edit');
  const lower = page(160, 240, [{ y: 0, h: 20, color: [30, 30, 60] }, { x: 10, y: 30, w: 103, h: 60, seed: 3 }, { x: 10, y: 95, w: 140, h: 30, seed: 9 }, { x: 10, y: 150, w: 120, h: 30, seed: 4 }]);
  assert.notEqual(key(site(3, 200), lower), same, 'the same notice in another place');
  assert.equal(key(site(1, 200), site(1, 200)), null, 'no change');
  assert.equal(key(page(80, 60, []), page(90, 60, [])), null, 'another width');
});

test('the color of a button counts, and so does the background of a notice', () => {
  const button = color => page(160, 200, [{ x: 10, y: 20, w: 140, h: 60, seed: 2 }, { x: 20, y: 120, w: 60, h: 20, color }]);
  const [blue, green, red] = [[36, 86, 199], [11, 110, 79], [190, 30, 30]].map(button);
  assert.notEqual(key(blue, green), key(blue, red));
  const band = color => page(160, 240, [{ x: 10, y: 0, w: 140, h: 20, seed: 1 }, { y: 20, h: 40, color }, { x: 40, y: 30, w: 50, h: 9, color: [0, 0, 0] }, { x: 10, y: 60, w: 140, h: 90, seed: 2 }]);
  const plain = page(160, 200, [{ x: 10, y: 0, w: 140, h: 20, seed: 1 }, { x: 10, y: 20, w: 140, h: 90, seed: 2 }]);
  assert.notEqual(key(plain, band([255, 230, 150])), key(plain, band([255, 150, 150])));
});

test('content that enters the picture from below has to match too', () => {
  const view = (last, notice) => { const full = site(1, 300, notice, [{ x: 10, y: notice ? 200 : 160, w: 120, h: 100, seed: last }]); return { width: 160, height: 200, data: full.data.slice(0, 160 * 200 * 4) }; };
  assert.equal(key(view(4), view(4, 9)), key(view(6), view(6, 9)), 'rows that left are a side effect');
  assert.notEqual(key(view(4, 9), view(4)), key(view(6, 9), view(6)), 'rows that came in were never seen');
});

test('a longer page with something unlisted at its side is never alike', () => {
  const side = (height, mark) => ({ x: 0, y: height - 12, w: 6, h: mark ? 8 : 0, color: [250, 0, 0] });
  const [a, b] = [site(1, 200), site(1, 200, 9)];
  assert.ok(key(a, b));
  assert.equal(key(a, site(1, 200, 9, [side(240, true)])), null);
});

test('alike screenshots are listed together, in the place of the first', () => {
  const list = [{ n: 1, alike: 'x' }, { n: 2, alike: null }, { n: 3, alike: 'x' }, { n: 4, status: 'new' }];
  assert.deepEqual(gather(list).map(f => f.n), [1, 3, 2, 4]);
  assert.equal(countChanges(list), 3);
});

test('entries that say nothing of their own make no key', () => {
  const image = page(20, 20, []);
  assert.equal(changeKey(image, image, { identical: false, entries: [{ kind: 'moved', x: 0, y: 5, w: 20, h: 9, ay: 0, ah: 9 }] }), null);
});
