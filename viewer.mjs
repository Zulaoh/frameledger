// What the studio and the standalone report share: the two lists, the stage and the keys that move around them.
import { STATUS, describeEntry, gather } from './compare.mjs';
import { calm, cropPair, views } from './stage.mjs';

export const $ = id => document.getElementById(id);
const SIGNS = { added: '+', removed: '−', moved: '↕', changed: '≠', resized: '↔' };

export const state = {
  frames: [],
  index: 0,
  pair: null, // { before, after, result } for the frame on screen
  view: 'aligned',
  stage: null,
  selected: -1, // ledger entry in focus
  linkable: false, // true when opening the same address again would find the same screenshots
};
/** The page fills these in. */
export const hooks = { show() {}, viewChanged() {}, detail: () => [], stageProps: {} };

/** Keys act on the page only when nothing else wants them. */
export const keysFree = event => !(event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open], :popover-open'));

const make = (tag, props = {}, ...children) => { const element = Object.assign(document.createElement(tag), props); element.append(...children); return element; };

/* Screenshots */

/** The screenshots with exactly the same change as this one, itself included. */
export const alikes = frame => (frame.alike ? state.frames.filter(f => f.alike === frame.alike) : [frame]);

/** Put screenshots with the same change next to each other, without losing the one on screen. */
export function gatherFrames() {
  const open = state.frames[state.index];
  const old = new Map([...$('frames').querySelectorAll('[data-name]')].map(row => [row.dataset.name, row.getBoundingClientRect().top]));
  state.frames = gather(state.frames);
  state.index = state.frames.indexOf(open);
  renderFrames();
  if (calm.matches) return;
  for (const row of $('frames').querySelectorAll('[data-name]')) {
    const moved = old.get(row.dataset.name) - row.getBoundingClientRect().top;
    if (moved) row.animate([{ translate: `0 ${moved}px` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

export function renderFrames() {
  const { frames, index } = state;
  const decided = frames.filter(f => f.verdict).length;
  const deciding = $('progress'); // A report has decisions only when it was exported with them.
  $('frameCount').textContent = deciding || decided ? `${decided} of ${frames.length} decided` : frames.length;
  deciding?.replaceChildren(...frames.map(f => make('i', { className: f.verdict ?? '' })));
  const rows = [];
  frames.forEach((frame, i) => {
    const group = alikes(frame);
    if (group.length > 1 && group[0] === frame) rows.push(groupRow(group, i));
    if (group.length > 1 && !group.includes(frames[index])) return; // Closed until one of its screenshots is open.
    const button = make('button', { type: 'button' },
      make('span', { className: 'name', textContent: frame.name, title: frame.name }),
      make('span', { className: `mark ${frame.verdict ?? ''}`, textContent: frame.verdict ?? frame.status ?? '' }));
    if (i === index) button.setAttribute('aria-current', 'true');
    button.onclick = () => hooks.show(i);
    const row = make('li', { className: group.length > 1 ? 'member' : '' }, button);
    row.dataset.name = frame.name;
    rows.push(row);
  });
  $('frames').replaceChildren(...rows);
  const row = $('frames').querySelector('[aria-current]').parentElement;
  $('frames').scrollTop = row.offsetTop - $('frames').offsetTop - $('frames').clientHeight / 2;
  if (state.linkable) history.replaceState(null, '', `#${encodeURIComponent(frames[index].name)}`);
}

/** One line for all screenshots with the same change. */
function groupRow(group, first) {
  const open = group.includes(state.frames[state.index]);
  const decided = group.filter(f => f.verdict);
  const same = decided.length === group.length && group.every(f => f.verdict === group[0].verdict);
  const button = make('button', { type: 'button' },
    make('span', { className: 'name', textContent: `Same change in ${group.length} screenshots` }),
    make('span', { className: `mark ${same ? group[0].verdict : ''}`, textContent: same ? group[0].verdict : decided.length ? `${decided.length} decided` : '' }));
  button.setAttribute('aria-expanded', String(open));
  button.onclick = () => { if (!open) hooks.show(first); };
  return make('li', { className: 'group' }, button);
}

/** The screenshot named in the address, or the first one. */
export function linkedIndex() {
  let name;
  try { name = decodeURIComponent(location.hash.slice(1)); } catch { return 0; }
  return Math.max(0, state.frames.findIndex(frame => frame.name === name));
}
addEventListener('hashchange', () => { if (state.linkable && linkedIndex() !== state.index) hooks.show(linkedIndex()); });

/* What changed */

export function renderEntries() {
  const { result } = state.pair;
  renderStepper();
  $('entries').replaceChildren();
  if (result.status) { $('summary').textContent = `${STATUS[result.status]}.`; return; }
  if (result.identical) { $('summary').textContent = result.ignore.length ? 'No differences outside the ignored areas.' : 'No differences at this tolerance.'; return; }
  $('summary').replaceChildren(make('strong', { textContent: result.changedRows.toLocaleString('en') }),
    ` of ${result.after.height.toLocaleString('en')} rows changed. By position, ${result.flatRows.toLocaleString('en')} would be flagged.`);
  $('entries').append(...result.entries.map((e, i) => {
    const sign = make('span', { className: 'sign', textContent: SIGNS[e.kind] ?? '' });
    sign.setAttribute('aria-hidden', 'true');
    if (e.kind === 'recolored') sign.append(...[e.from, e.to].map(color => { const swatch = make('i'); swatch.style.background = color; return swatch; }));
    const button = make('button', { type: 'button', className: e.kind }, make('span', { className: 'no', textContent: i + 1 }), sign,
      make('span', { className: 'what', textContent: describeEntry(e) }), make('span', { className: 'where', textContent: `y ${e.at}` }));
    button.dataset.entry = i;
    button.onclick = () => pick(i);
    return make('li', {}, button);
  }));
}

export function pick(i) {
  state.selected = i;
  $('entries').querySelector('.detail')?.remove();
  [...$('entries').children].forEach((item, n) => {
    const button = item.firstChild;
    if (n !== i) return button.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'true');
    const detail = entryDetail(state.pair.result.entries[i]);
    if (detail) item.append(detail);
    const list = $('entries');
    if (list.scrollHeight > list.clientHeight) list.scrollTop = item.offsetTop - list.offsetTop - 40;
  });
  renderStepper();
  state.stage.reveal(i);
}

/** Enlarged before and after of one entry: a 9 px edit cannot be judged at page scale. */
function entryDetail(entry) {
  const crops = cropPair(state.pair.before, state.pair.after, entry);
  return crops && make('div', { className: 'detail' }, ...crops, ...hooks.detail(entry));
}

export function renderStepper() {
  const { pair, selected } = state;
  const total = pair?.result.entries.length ?? 0;
  $('stepper').hidden = Boolean(pair?.result.status);
  $('entryCount').value = selected < 0 ? `${total} difference${total === 1 ? '' : 's'}` : `${selected + 1} of ${total}`;
  $('previousEntry').disabled = selected <= 0;
  $('nextEntry').disabled = selected >= total - 1;
}
export function step(by) {
  const next = state.selected < 0 && by > 0 ? 0 : state.selected + by;
  if (state.pair?.result.entries[next]) pick(next);
}
$('previousEntry').onclick = () => step(-1);
$('nextEntry').onclick = () => step(1);

/** Pointing at a row lights up its place on the page, and the other way round. */
function hint(event) {
  const entry = event.type === 'pointerover' ? event.target.closest('[data-entry]')?.dataset.entry : undefined;
  for (const element of document.querySelectorAll('[data-entry]')) element.classList.toggle('hint', element.dataset.entry === entry);
}
for (const list of [$('entries'), $('stage')]) for (const type of ['pointerover', 'pointerleave']) list.addEventListener(type, hint);

/* The stage */

/** Both images travel from their old place to the new one, so a change of view reads as the same two pictures. */
function travel(render) {
  const { before, after } = state.pair;
  const stage = $('stage');
  const place = canvas => (canvas.isConnected ? canvas : stage.querySelector('canvas'))?.getBoundingClientRect();
  const from = [place(before), place(after)];
  render();
  const moving = before.isConnected ? [[before, from[0]], [after, from[1]]] : [...stage.querySelectorAll('canvas')].map(canvas => [canvas, from[1]]);
  const paths = moving.map(([canvas, old]) => [canvas, old, canvas.getBoundingClientRect()]); // Measured before the first one moves.
  for (const [canvas, old, now] of paths) {
    if (!old?.width || !now.width) continue;
    canvas.animate([{ transformOrigin: '0 0', transform: `translate(${old.left - now.left}px, ${old.top - now.top}px) scale(${old.width / now.width})` }, { transformOrigin: '0 0', transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

export function renderStage({ moving = false } = {}) {
  const { pair, view } = state;
  const single = Boolean(pair?.result.status);
  for (const button of document.querySelectorAll('[data-view]')) { button.setAttribute('aria-pressed', String(!single && button.dataset.view === view)); button.disabled = single; }
  $('followControl').hidden = view !== 'marks' || single;
  if (!pair) return;
  const render = () => {
    for (const canvas of [pair.before, pair.after]) canvas?.removeAttribute('style');
    state.stage = views[single ? 'single' : view]($('stage'), { ...pair, onPick: pick, follow: $('follow').checked, ...hooks.stageProps });
  };
  if (moving && !single && !calm.matches) travel(render); else render();
  if (state.selected >= 0) state.stage.reveal(state.selected);
  renderOverview();
}

export function showMessage(text) {
  state.pair = null;
  $('entries').replaceChildren();
  $('summary').textContent = '';
  renderStepper();
  $('overview').hidden = true;
  $('stage').replaceChildren(make('p', { className: 'empty', textContent: text }));
}

/** A map of the whole page beside the scrollbar. The ledger already lists the same entries for the keyboard. */
function renderOverview() {
  const [strip, stage] = [$('overview'), $('stage')];
  const { entries } = state.pair.result;
  const total = stage.scrollHeight;
  strip.hidden = !entries.length || total <= stage.clientHeight + 1;
  if (strip.hidden) return;
  const marks = entries.map((e, i) => ({ e, i })).filter(({ e }) => !['moved', 'resized'].includes(e.kind)).map(({ e, i }) => {
    const mark = make('b', { className: e.kind, title: describeEntry(e) });
    const { top, height } = state.stage.locate(i);
    mark.style.top = `${(100 * top) / total}%`;
    mark.style.height = `${(100 * height) / total}%`;
    mark.onclick = () => pick(i);
    return mark;
  });
  strip.firstElementChild.style.height = `${(100 * stage.clientHeight) / total}%`;
  strip.replaceChildren(strip.firstElementChild, ...marks);
  moveOverview();
}
const moveOverview = () => { const [strip, stage] = [$('overview'), $('stage')]; strip.firstElementChild.style.translate = `0 ${(strip.clientHeight * stage.scrollTop) / stage.scrollHeight}px`; };
$('stage').addEventListener('scroll', moveOverview, { passive: true });
new ResizeObserver(() => { if (state.pair && state.stage) renderOverview(); }).observe($('stage'));

/* Toolbar, theme and keys */

for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => {
  const moving = state.view !== button.dataset.view;
  state.view = button.dataset.view;
  hooks.viewChanged();
  renderStage({ moving });
};
$('follow').onchange = () => state.stage?.setFollow?.($('follow').checked);
$('zoom').onclick = () => {
  const actual = $('stage').classList.toggle('actual');
  $('zoom').setAttribute('aria-pressed', String(actual));
  if (state.pair) renderOverview();
};

const root = document.documentElement;
const isLight = () => getComputedStyle(root).colorScheme === 'light' || (getComputedStyle(root).colorScheme !== 'dark' && !matchMedia('(prefers-color-scheme: dark)').matches);
$('theme').onclick = () => {
  root.dataset.theme = isLight() ? 'dark' : 'light';
  try { localStorage.setItem('frameledger-theme', root.dataset.theme); } catch { /* The choice lasts until the page closes. */ }
};
try { const theme = localStorage.getItem('frameledger-theme'); if (theme) root.dataset.theme = theme; } catch { /* Follow the system theme. */ }

document.addEventListener('keydown', event => {
  if (!keysFree(event)) return;
  const key = event.key.toLowerCase();
  const by = { j: 1, k: -1 }[key];
  if (by && state.frames[state.index + by]) hooks.show(state.index + by);
  else if (key === 'n') step(1);
  else if (key === 'p') step(-1);
  else if (['1', '2', '3'].includes(key)) document.querySelectorAll('[data-view]')[key - 1].click();
});
