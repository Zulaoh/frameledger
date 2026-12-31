// Row alignment: a sequence alignment (Gotoh, affine gaps) over the pixel rows of two images.
// Text diffs align lines; this aligns rows, so inserted content does not make everything below it "changed".

const BUCKETS = 16;
const GAP_OPEN = 6; // High enough that antialiasing noise never looks like an inserted row.
const GAP_EXTEND = 0.15;
const EDGE_OPEN = 1; // Rows pushed past the bottom edge are a consequence of a shift, so they cost almost nothing.
const EDGE_EXTEND = 0.02;
const PAIR_BASE = 0.08;
const PAIR_SPREAD = 0.2;
const MAX_CELLS = 100_000_000; // Two cells share a byte, so this is 50 MB.
const EXACT_CELLS = 2_000_000; // Above this, rows that occur once in both images split the page into smaller problems.
const MIN_STREAK = 8; // Fewer unique rows than this in one streak can be a coincidence.

/** Summarise rows in columns [x0, x1) as a hash plus a coarse colour profile. */
function profileRows({ width, height, data }, x0, x1) {
  const hashes = new Uint32Array(height);
  const profile = new Uint8Array(height * BUCKETS);
  const span = x1 - x0;
  const ends = Array.from({ length: BUCKETS }, (_, k) => Math.ceil(((k + 1) * span) / BUCKETS));
  for (let y = 0; y < height; y++) {
    let hash = 0x811c9dc5;
    let i = (y * width + x0) * 4;
    let x = 0;
    for (let k = 0; k < BUCKETS; k++) {
      const start = x;
      let sum = 0;
      for (; x < ends[k]; x++, i += 4) {
        const red = data[i], green = data[i + 1], blue = data[i + 2];
        hash = Math.imul(hash ^ (red | (green << 8) | (blue << 16) | (data[i + 3] << 24)), 0x01000193);
        hash ^= hash >>> 15;
        sum += red + green + blue;
      }
      profile[y * BUCKETS + k] = x > start ? sum / ((x - start) * 3) : 0;
    }
    hashes[y] = hash;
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
  const runs = (a.height === b.height && tail ? alignMiddle(A, B, head, 0) : null) ?? alignMiddle(A, B, head, tail);
  if (!runs) return null;
  const settled = pairReplacements(runs);
  settleGaps(settled, A.hashes, B.hashes);
  return settled;
}

/** Everything between the shared head and tail, cut at anchors when it is large. */
function alignMiddle(A, B, head, tail) {
  const [endA, endB] = [A.hashes.length - tail, B.hashes.length - tail];
  const runs = [];
  const push = run => {
    const last = runs.at(-1);
    if (last?.type === run.type && last.a + (run.type === 'add' ? 0 : last.n) === run.a && last.b + (run.type === 'cut' ? 0 : last.n) === run.b) last.n += run.n;
    else if (run.n) runs.push({ ...run });
  };
  push({ type: 'keep', a: 0, b: 0, n: head });
  let [i, j] = [head, head];
  const anchors = (endA - head) * (endB - head) > EXACT_CELLS ? findAnchors(A.hashes, B.hashes, head, endA, endB) : [];
  for (const anchor of [...anchors, { a: endA, b: endB, n: tail }]) {
    const segment = alignSegment(A, B, i, anchor.a - i, j, anchor.b - j, !tail && anchor.a === endA && anchor.b === endB);
    if (!segment) return null;
    segment.forEach(push);
    push({ type: 'keep', ...anchor });
    [i, j] = [anchor.a + anchor.n, anchor.b + anchor.n];
  }
  return runs;
}

/** Streaks of rows that occur exactly once in each image and keep their order, longest chain first (patience diff). */
function findAnchors(hashesA, hashesB, head, endA, endB) {
  const index = (hashes, end) => {
    const rows = new Map();
    for (let y = head; y < end; y++) rows.set(hashes[y], rows.has(hashes[y]) ? -1 : y);
    return rows;
  };
  const [inA, inB] = [index(hashesA, endA), index(hashesB, endB)];
  const pairs = [];
  for (const [hash, a] of inA) if (a >= 0 && inB.get(hash) >= 0) pairs.push({ a, b: inB.get(hash), before: null });
  // Map order is row order in A, so the longest increasing run of B positions is the common order.
  const piles = [];
  for (const pair of pairs) {
    let [low, high] = [0, piles.length];
    while (low < high) { const mid = (low + high) >> 1; if (piles[mid].b < pair.b) low = mid + 1; else high = mid; }
    pair.before = low ? piles[low - 1] : null;
    piles[low] = pair;
  }
  const chain = [];
  for (let pair = piles.at(-1); pair; pair = pair.before) chain.push(pair);
  // Blank and repeated rows between two unique ones join the streak when they match too.
  const joins = (last, a, b) => {
    if (a - last.a !== b - last.b) return false;
    for (let r = last.n; last.a + r < a; r++) if (hashesA[last.a + r] !== hashesB[last.b + r]) return false;
    return true;
  };
  const streaks = [];
  for (const { a, b } of chain.reverse()) {
    const last = streaks.at(-1);
    if (last && joins(last, a, b)) { last.n = a - last.a + 1; last.unique++; }
    else streaks.push({ a, b, n: 1, unique: 1 });
  }
  return streaks.filter(streak => streak.unique >= MIN_STREAK).map(({ a, b, n }) => ({ a, b, n }));
}

/** The exact alignment of n rows from startA with m rows from startB. Null when it would need too much memory. */
function alignSegment(A, B, startA, n, startB, m, atEdge) {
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
  const trace = new Uint8Array(((n + 1) * stride + 1) >> 1);
  const note = (cell, bits) => { trace[cell >> 1] |= cell & 1 ? bits << 4 : bits; };
  const [edgeOpen, edgeExtend] = atEdge ? [EDGE_OPEN, EDGE_EXTEND] : [GAP_OPEN, GAP_EXTEND];
  let previous = new Float32Array(stride);
  let current = new Float32Array(stride);
  const cut = new Float32Array(stride).fill(Infinity);
  for (let j = 1; j <= m; j++) {
    previous[j] = n === 0 ? edgeOpen + edgeExtend * j : GAP_OPEN + GAP_EXTEND * j;
    note(j, j > 1 ? 1 | 4 : 1);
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
        const keep = previous[j - 1] + pairCost(startA + i - 1, startB + j - 1);
        if (keep <= best) { best = keep; move = 0; }
      }
      current[j] = best;
      note(i * stride + j, move | flags);
    }
    [previous, current] = [current, previous];
  }

  const runs = [];
  const push = (type, rowA, rowB, count) => {
    const last = runs.at(-1);
    if (last?.type === type) { last.a = rowA; last.b = rowB; last.n += count; }
    else if (count) runs.push({ type, a: rowA, b: rowB, n: count });
  };
  let i = n;
  let j = m;
  let forced = -1;
  while (i > 0 || j > 0) {
    const cell = i * stride + j;
    const bits = (trace[cell >> 1] >> (cell & 1 ? 4 : 0)) & 15;
    const move = forced >= 0 ? forced : bits & 3;
    if (move === 0) { i--; j--; forced = -1; push('keep', startA + i, startB + j, 1); }
    else if (move === 1) { forced = bits & 4 ? 1 : -1; j--; push('add', startA + i, startB + j, 1); }
    else { forced = bits & 8 ? 2 : -1; i--; push('cut', startA + i, startB + j, 1); }
  }
  return runs.reverse();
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
