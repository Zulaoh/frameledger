// What a review session keeps: which screenshots the list shows, and the decisions made so far.
// Plain data and no page, so the studio, the report and the tests share it.

const FILTERS = {
  all: () => true,
  open: frame => !frame.verdict,
  accepted: frame => frame.verdict === 'accepted',
  rejected: frame => frame.verdict === 'rejected',
};

/** Screenshots that match the search and the filter. The open one always stays, so a decision does not pull it away. */
export function listed(frames, { query = '', show = 'all' }, open) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return frames.filter(frame => frame === open || (FILTERS[show](frame) && words.every(word => frame.name.toLowerCase().includes(word))));
}

/** Write a decision down, newest first. Each frame remembers the entry its verdict came from. */
export function record(log, frames, verdict, at = Date.now()) {
  if (!frames.length) return;
  const entry = { frames: [...frames], verdict, at };
  for (const frame of frames) frame.decision = verdict ? entry : undefined;
  if (verdict) log.unshift(entry);
}

/** The screenshots an entry still decides. Later decisions and undos take them away from it. */
export const standing = entry => entry.frames.filter(frame => frame.decision === entry);
