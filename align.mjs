// Row alignment: a sequence alignment (Gotoh, affine gaps) over the pixel rows of two images.
// Text diffs align lines; this aligns rows, so inserted content does not make everything below it "changed".

const BUCKETS = 16;
const GAP_OPEN = 6; // High enough that antialiasing noise never looks like an inserted row.
const GAP_EXTEND = 0.15;
const EDGE_OPEN = 1; // Rows pushed past the bottom edge are a consequence of a shift, so they cost almost nothing.
const EDGE_EXTEND = 0.02;
const PAIR_BASE = 0.08;
const PAIR_SPREAD = 0.2;
const MAX_CELLS = 50_000_000;

/** Summarise rows in columns [x0, x1) as a hash plus a coarse colour profile. */
function profileRows({ width, height, data }, x0, x1) {
  const hashes = new Uint32Array(height);
  const profile = new Uint8Array(height * BUCKETS);
  const span = x1 - x0;
  const sums = new Float64Array(BUCKETS);
  const counts = new Float64Array(BUCKETS);
  for (let x = 0; x < span; x++) counts[Math.floor((x * BUCKETS) / span)] += 3;
  for (let y = 0; y < height; y++) {
    let hash = 0x811c9dc5;
    sums.fill(0);
    for (let x = 0, i = (y * width + x0) * 4; x < span; x++, i += 4) {
      const pixel = data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24);
      hash = Math.imul(hash ^ pixel, 0x01000193);
      hash ^= hash >>> 15;
      sums[Math.floor((x * BUCKETS) / span)] += data[i] + data[i + 1] + data[i + 2];
    }
    hashes[y] = hash;
    for (let k = 0; k < BUCKETS; k++) profile[y * BUCKETS + k] = counts[k] ? sums[k] / counts[k] : 0;
  }
  return { hashes, profile };
}

/**
 * Align rows of `a` and `b` inside columns [x0, x1).
 * Returns runs of { type: 'keep' | 'add' | 'cut', a, b, n }, or null when the images are too tall to align.
 */
export function alignRows(a, b, x0, x1) {
  const A = profileRows(a, x0, x1);
  const B = profileRows(b, x0, x1);
  const shortest = Math.min(a.height, b.height);
  let head = 0;
  while (head < shortest && A.hashes[head] === B.hashes[head]) head++;
  let tail = 0;
  while (tail < shortest - head && A.hashes[a.height - 1 - tail] === B.hashes[b.height - 1 - tail]) tail++;
  // At equal heights a shift always reaches the bottom edge, and matching blank rows down there would hide that.
  if (a.height === b.height && (a.height - head) ** 2 <= MAX_CELLS) tail = 0;

  const n = a.height - head - tail;
  const m = b.height - head - tail;
  if (n * m > MAX_CELLS) return null;

  const pairCost = (i, j) => {
    if (A.hashes[i] === B.hashes[j]) return 0;
    let differing = 0;
    for (let k = 0, p = i * BUCKETS, q = j * BUCKETS; k < BUCKETS; k++) {
      if (Math.abs(A.profile[p + k] - B.profile[q + k]) > 4) differing++;
    }
    return PAIR_BASE + (PAIR_SPREAD * differing) / BUCKETS;
  };

  // trace bits: 0-1 = best move (0 keep, 1 add, 2 cut), 4 = add extends an add, 8 = cut extends a cut.
  const stride = m + 1;
  const trace = new Uint8Array((n + 1) * stride);
  const [edgeOpen, edgeExtend] = tail ? [GAP_OPEN, GAP_EXTEND] : [EDGE_OPEN, EDGE_EXTEND];
  let previous = new Float32Array(stride);
  let current = new Float32Array(stride);
  const cut = new Float32Array(stride).fill(Infinity);
  for (let j = 1; j <= m; j++) {
    previous[j] = n === 0 ? edgeOpen + edgeExtend * j : GAP_OPEN + GAP_EXTEND * j;
    trace[j] = j > 1 ? 1 | 4 : 1;
  }
  for (let i = 1; i <= n; i++) {
    let add = Infinity;
    const [addOpen, addExtend] = i === n ? [edgeOpen, edgeExtend] : [GAP_OPEN, GAP_EXTEND];
    for (let j = 0; j <= m; j++) {
      let flags = 0;
      const cutOpen = previous[j] + (j === m ? edgeOpen : GAP_OPEN);
      if (cut[j] <= cutOpen) flags |= 8;
      else cut[j] = cutOpen;
      cut[j] += j === m ? edgeExtend : GAP_EXTEND;
      let best = cut[j];
      let move = 2;
      if (j > 0) {
        const opened = current[j - 1] + addOpen;
        if (add <= opened) flags |= 4;
        else add = opened;
        add += addExtend;
        if (add <= best) { best = add; move = 1; }
        const keep = previous[j - 1] + pairCost(head + i - 1, head + j - 1);
        if (keep <= best) { best = keep; move = 0; }
      }
      current[j] = best;
      trace[i * stride + j] = move | flags;
    }
    [previous, current] = [current, previous];
  }

  const runs = [];
  const push = (type, rowA, rowB, count) => {
    const last = runs.at(-1);
    if (last?.type === type) { last.a = rowA; last.b = rowB; last.n += count; }
    else if (count) runs.push({ type, a: rowA, b: rowB, n: count });
  };
  push('keep', a.height - tail, b.height - tail, tail);
  let i = n;
  let j = m;
  let forced = -1;
  while (i > 0 || j > 0) {
    const bits = trace[i * stride + j];
    const move = forced >= 0 ? forced : bits & 3;
    if (move === 0) { i--; j--; forced = -1; push('keep', head + i, head + j, 1); }
    else if (move === 1) { forced = bits & 4 ? 1 : -1; j--; push('add', head + i, head + j, 1); }
    else { forced = bits & 8 ? 2 : -1; i--; push('cut', head + i, head + j, 1); }
  }
  push('keep', 0, 0, head);
  const settled = pairReplacements(runs.reverse());
  settleGaps(settled, A.hashes, B.hashes);
  return settled;
}

/** Rows removed and added at the same spot are an edit, so pair them up and keep only the leftover as a gap. */
function pairReplacements(runs) {
  const out = [];
  const push = run => {
    const last = out.at(-1);
    if (last?.type === 'keep' && run.type === 'keep' && last.b - last.a === run.b - run.a) last.n += run.n;
    else if (run.n) out.push(run);
  };
  for (let r = 0; r < runs.length; r++) {
    const [run, next] = [runs[r], runs[r + 1]];
    if (run.type === 'keep' || !next || next.type === 'keep') { push(run); continue; }
    const paired = Math.min(run.n, next.n);
    const longer = run.n > next.n ? run : next;
    push({ type: 'keep', a: run.a, b: run.b, n: paired });
    push({ type: longer.type, a: run.a + paired, b: run.b + paired, n: longer.n - paired });
    r++;
  }
  return out;
}

/**
 * Equal rows around a gap make its position ambiguous: removing a table row can start at its divider or mid-text.
 * Slide each gap up to the start of the element, which is where blank rows end.
 */
function settleGaps(runs, hashesA, hashesB) {
  for (let r = 1; r < runs.length - 1; r++) {
    const [above, gap, below] = [runs[r - 1], runs[r], runs[r + 1]];
    if (gap.type === 'keep' || above.type !== 'keep' || below.type !== 'keep') continue;
    const [rows, start] = gap.type === 'add' ? [hashesB, gap.b] : [hashesA, gap.a];
    let best = 0;
    let longest = -1;
    for (let up = 0; up < above.n; up++) {
      if (up && rows[start - up] !== rows[start - up + gap.n]) break;
      const first = start - up;
      if (rows[first] === rows[first - 1]) continue;
      let blank = 0;
      while (blank < above.n - up - 1 && rows[first - 1 - blank] === rows[first - 2 - blank]) blank++;
      if (blank >= longest) { longest = blank; best = up; }
    }
    above.n -= best;
    gap.a -= best; gap.b -= best;
    below.a -= best; below.b -= best; below.n += best;
  }
}
