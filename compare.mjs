// Compare two RGBA images and describe the result as a list of ledger entries.
// Pure functions: the browser worker and the CLI run exactly this code.
import { alignRows } from './align.mjs';

const TILE = 8;
const REACH = 2; // Tiles this close belong to the same region, so a word is one entry and not six letters.

function checkImage({ width, height, data }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4) {
    throw new RangeError('Images need a positive width and height and matching RGBA data.');
  }
}

/** Regions are [x, y, width, height] in the baseline. Returns a byte per baseline pixel, or null when nothing is ignored. */
function ignoreMask({ width, height }, regions) {
  if (!regions.length) return null;
  const mask = new Uint8Array(width * height);
  for (const region of regions) {
    if (!isRegion(region)) throw new RangeError('An ignored region needs four whole numbers: x, y, width and height.');
    const [x, y, w, h] = region;
    for (let row = y; row < Math.min(height, y + h); row++) mask.fill(1, row * width + Math.min(width, x), row * width + Math.min(width, x + w));
  }
  return mask;
}
export const isRegion = r => Array.isArray(r) && r.length === 4 && r.every(Number.isInteger) && r[0] >= 0 && r[1] >= 0 && r[2] > 0 && r[3] > 0;

/** Compare position by position, the way a plain pixel diff does. */
function flatDiff(a, b, tolerance, ignored) {
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  const mask = new Uint8Array(b.width * b.height);
  let changedRows = Math.max(0, a.height - b.height);
  const rows = new Uint8Array(b.height);
  let left = width;
  let right = 0;
  for (let y = 0; y < b.height; y++) {
    let touched = a.width > b.width;
    for (let x = 0; x < b.width; x++) {
      const inside = x < width && y < height;
      if (inside && (ignored?.[y * a.width + x] || !differs(a, x, y, b, x, y, tolerance))) continue;
      mask[y * b.width + x] = 1;
      touched = true;
      if (inside) { if (x < left) left = x; if (x >= right) right = x + 1; }
    }
    if (touched) { changedRows++; rows[y] = 1; }
  }
  return { mask, changedRows, rows, left, right };
}

function differs(a, ax, ay, b, bx, by, tolerance) {
  const p = (ay * a.width + ax) * 4;
  const q = (by * b.width + bx) * 4;
  for (let c = 0; c < 4; c++) if (Math.abs(a.data[p + c] - b.data[q + c]) > tolerance) return true;
  return false;
}

/** Group changed pixels of one aligned run into rectangles. */
function findRegions(mask, width, top, rows) {
  const cols = Math.ceil(width / TILE);
  const lines = Math.ceil(rows / TILE);
  const tiles = new Map();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[(top + y) * width + x]) continue;
      const key = Math.floor(y / TILE) * cols + Math.floor(x / TILE);
      const tile = tiles.get(key);
      if (!tile) tiles.set(key, { x0: x, x1: x, y0: y, y1: y, pixels: 1 });
      else {
        tile.x0 = Math.min(tile.x0, x); tile.x1 = Math.max(tile.x1, x);
        tile.y1 = y; tile.pixels++;
      }
    }
  }
  const regions = [];
  for (const start of [...tiles.keys()]) {
    if (!tiles.has(start)) continue;
    const region = { ...tiles.get(start) };
    tiles.delete(start);
    const queue = [start];
    while (queue.length) {
      const key = queue.pop();
      const col = key % cols;
      const line = Math.floor(key / cols);
      for (let l = Math.max(0, line - REACH); l <= Math.min(lines - 1, line + REACH); l++) {
        for (let c = Math.max(0, col - REACH); c <= Math.min(cols - 1, col + REACH); c++) {
          const next = l * cols + c;
          const tile = tiles.get(next);
          if (!tile) continue;
          tiles.delete(next);
          queue.push(next);
          region.x0 = Math.min(region.x0, tile.x0); region.x1 = Math.max(region.x1, tile.x1);
          region.y0 = Math.min(region.y0, tile.y0); region.y1 = Math.max(region.y1, tile.y1);
          region.pixels += tile.pixels;
        }
      }
    }
    regions.push({ x: region.x0, y: top + region.y0, w: region.x1 - region.x0 + 1, h: region.y1 - region.y0 + 1, pixels: region.pixels });
  }
  return regions;
}

const hex = value => '#' + value.toString(16).padStart(6, '0');

/** If most changed pixels went from one colour to one other colour, name both. */
function findRecolor(a, b, mask, region, shift) {
  const from = new Map();
  const to = new Map();
  const tally = (map, { data, width }, x, y) => {
    const i = (y * width + x) * 4;
    const color = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    map.set(color, (map.get(color) ?? 0) + 1);
  };
  for (let y = region.y; y < region.y + region.h; y++) {
    for (let x = region.x; x < region.x + region.w; x++) {
      if (!mask[y * b.width + x]) continue;
      tally(from, a, x, y - shift);
      tally(to, b, x, y);
    }
  }
  const top = map => [...map].reduce((best, item) => (item[1] > best[1] ? item : best));
  const [oldColor, oldCount] = top(from);
  const [newColor, newCount] = top(to);
  const most = region.pixels * 0.6;
  return oldCount >= most && newCount >= most && oldColor !== newColor ? { from: hex(oldColor), to: hex(newColor) } : null;
}

/** Changed pixels inside the kept runs, compared at their aligned position. */
function alignedMask(a, b, runs, left, right, tolerance, ignored) {
  const mask = new Uint8Array(b.width * b.height);
  let changedRows = 0;
  for (const run of runs) {
    if (run.type !== 'keep') continue;
    for (let r = 0; r < run.n; r++) {
      let touched = false;
      for (let x = left; x < right; x++) {
        if (!ignored?.[(run.a + r) * a.width + x] && differs(a, x, run.a + r, b, x, run.b + r, tolerance)) { mask[(run.b + r) * b.width + x] = 1; touched = true; }
      }
      if (touched) changedRows++;
    }
  }
  return { mask, changedRows };
}

/**
 * @param {{width:number,height:number,data:ArrayLike<number>}} a Baseline.
 * @param {{width:number,height:number,data:ArrayLike<number>}} b Revision.
 * @param {number} tolerance Largest per-channel difference that still counts as equal, 0 to 255.
 * @param {number[][]} ignore Regions [x, y, width, height] in the baseline. They follow their rows when those move.
 */
export function compareImages(a, b, tolerance = 16, ignore = []) {
  checkImage(a);
  checkImage(b);
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 255) throw new RangeError('Tolerance must be between 0 and 255.');

  const ignored = ignoreMask(a, ignore);
  const flat = flatDiff(a, b, tolerance, ignored);
  const sameWidth = a.width === b.width;
  // Columns that never differ (a fixed sidebar, page margins) must not vote on row alignment.
  const left = flat.right ? flat.left : 0;
  const right = sameWidth && flat.right ? flat.right : Math.min(a.width, b.width);
  const span = right - left;

  const rows = Math.min(a.height, b.height);
  const positional = [{ type: 'keep', a: 0, b: 0, n: rows }];
  if (a.height > rows) positional.push({ type: 'cut', a: rows, b: rows, n: a.height - rows });
  if (b.height > rows) positional.push({ type: 'add', a: rows, b: rows, n: b.height - rows });

  let runs = flat.changedRows ? alignRows(a, b, left, right) : positional;
  const tooTall = !runs;
  runs ??= positional;

  // Rows that only entered or left through the bottom edge are a side effect of a shift, not an edit.
  const isEdge = run => {
    if (a.height !== b.height || run !== runs.at(-1) || run.type === 'keep') return false;
    return runs.some(other => other.type === (run.type === 'cut' ? 'add' : 'cut'));
  };
  const editedRows = () => runs.reduce((sum, run) => sum + (run.type === 'keep' || isEdge(run) ? 0 : run.n), 0);
  let inner = alignedMask(a, b, runs, left, right, tolerance, ignored);
  let changedRows = inner.changedRows + editedRows();
  // Alignment has to earn its place: if it barely explains anything, positions are the honest reading.
  // Blank rows inside a gap are left out, because the flat count cannot see them either.
  const visible = run => { let count = 0; for (let y = 0; y < run.n; y++) count += flat.rows[(run.type === 'cut' ? run.a : run.b) + y]; return count; };
  const explained = () => runs.reduce((sum, run) => sum + (run.type === 'keep' || isEdge(run) ? 0 : visible(run)), inner.changedRows);
  if (a.height === b.height && runs.length > 1 && explained() > flat.changedRows * 0.85) {
    runs = positional;
    inner = alignedMask(a, b, runs, left, right, tolerance, ignored);
    changedRows = inner.changedRows;
  }

  const entries = [];
  if (!sameWidth) entries.push({ kind: 'resized', x: 0, y: 0, w: b.width, h: b.height, ay: 0, ah: a.height, from: a.width, to: b.width });
  for (const run of runs) {
    const shift = run.b - run.a;
    if (run.type === 'add') entries.push({ kind: 'added', x: left, y: run.b, w: span, h: run.n, ay: run.a, ah: 0, edge: isEdge(run) });
    if (run.type === 'cut') entries.push({ kind: 'removed', x: left, y: run.b, w: span, h: 0, ay: run.a, ah: run.n, edge: isEdge(run) });
    if (run.type !== 'keep') continue;
    if (shift) entries.push({ kind: 'moved', x: left, y: run.b, w: span, h: run.n, ay: run.a, ah: run.n, shift });
    for (const region of findRegions(inner.mask, b.width, run.b, run.n)) {
      const recolor = findRecolor(a, b, inner.mask, region, shift);
      entries.push({ kind: recolor ? 'recolored' : 'changed', ...region, ay: region.y - shift, ah: region.h, ...recolor });
    }
  }
  entries.sort((p, q) => p.y - q.y || p.x - q.x);
  // Removed rows only exist in the baseline, so that is where their position points.
  for (const e of entries) e.at = e.kind === 'removed' ? e.ay : e.y;

  return {
    identical: flat.changedRows === 0,
    before: { width: a.width, height: a.height },
    after: { width: b.width, height: b.height },
    tolerance,
    ignore,
    changedRows,
    flatRows: flat.changedRows,
    tooTall,
    runs,
    entries,
    flatMask: flat.mask,
    mask: inner.mask,
  };
}

export function describeEntry(e) {
  const rows = n => `${n} row${n === 1 ? '' : 's'}`;
  switch (e.kind) {
    case 'added': return e.edge ? `${rows(e.h)} entered at the bottom edge` : `${rows(e.h)} added`;
    case 'removed': return e.edge ? `${rows(e.ah)} pushed past the bottom edge` : `${rows(e.ah)} removed`;
    case 'moved': return `${rows(e.h)} moved ${e.shift > 0 ? 'down' : 'up'} ${Math.abs(e.shift)} px`;
    case 'recolored': return `${e.from} became ${e.to}`;
    case 'resized': return `Width went from ${e.from} to ${e.to} px`;
    default: return `${e.w} × ${e.h} px area edited`;
  }
}

/** The headline: how much a reviewer has to look at, with and without alignment. */
export function summarize(r) {
  return `${r.changedRows} of ${r.after.height} rows changed; a position-by-position diff would flag ${r.flatRows}${r.ignore?.length ? `; ${r.ignore.length} ignored area${r.ignore.length === 1 ? '' : 's'}` : ''}`;
}

/** Marked copy of the revision as RGBA: faded image, solid marks. `mask` picks the flat or aligned reading. */
export function paintMarks(b, result, flat = false) {
  const data = new Uint8ClampedArray(b.data.length);
  const mask = flat ? result.flatMask : result.mask;
  const added = new Uint8Array(b.height);
  if (!flat) for (const e of result.entries) if (e.kind === 'added' && !e.edge) added.fill(1, e.y, e.y + e.h);
  const band = result.entries.find(e => e.kind === 'added');
  for (let y = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++) {
      const m = y * b.width + x;
      const i = m * 4;
      // Plain numbers, not arrays: this runs for every pixel of the page.
      let red = 255, green = 255, blue = 255, strength = 0.62;
      if (mask[m]) { red = 208; green = 52; blue = 28; strength = 0.85; }
      else if (added[y] && x >= band.x && x < band.x + band.w) { red = 22; green = 128; blue = 78; strength = 0.35; }
      const keep = 1 - strength;
      data[i] = b.data[i] * keep + red * strength;
      data[i + 1] = b.data[i + 1] * keep + green * strength;
      data[i + 2] = b.data[i + 2] * keep + blue * strength;
      data[i + 3] = 255;
    }
  }
  return data;
}

/** Screenshots that have only one side. */
export const STATUS = { new: 'New screenshot, with no baseline yet', removed: 'Baseline without a new screenshot' };

/** Plain Markdown, ready for a pull request comment. */
export function toMarkdown(name, result, verdict = '') {
  const title = `**${name}**${verdict ? ` (${verdict})` : ''}`;
  if (result.status) return `${title}: ${STATUS[result.status].toLowerCase()}.`;
  if (result.identical) return `${title}: no differences${result.ignore?.length ? ' outside the ignored areas' : ''}.`;
  const lines = result.entries.map((e, i) => `| ${i + 1} | ${e.kind} | ${e.x}, ${e.at} | ${describeEntry(e)} |`);
  return [`${title}: ${summarize(result)}.`, '',
    '| No. | Kind | x, y | Detail |', '| ---: | --- | --- | --- |', ...lines].join('\n');
}
