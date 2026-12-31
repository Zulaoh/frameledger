// What the studio and the standalone report share: the two lists, the stage and the keys that move around them.
import { STATUS, describeEntry, describeNone, gather } from './compare.mjs';
import { calm, cropPair, icon, quiet, views } from './stage.mjs';
import { listed } from './session.mjs';

export const $ = id => document.getElementById(id);
const EASE = 'cubic-bezier(.23, 1, .32, 1)'; // The same curve as --ease in styles.css.
const ZOOMS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];

export const state = {
  frames: [],
  index: 0,
  pair: null, // { before, after, result } for the frame on screen
  view: matchMedia('(max-width: 600px)').matches ? 'marks' : 'aligned', // Two images side by side are unreadable on a phone.
  stage: null,
  selected: -1, // ledger entry in focus
  zoom: null, // screen pixels per image pixel, or null to fit
  linkable: false, // true when opening the same address again would find the same screenshots
};
/** The page fills these in. */
export const hooks = { show() {}, viewChanged() {}, detail: () => [], faint: () => [], stageProps: {} };

/** Keys act on the page only when nothing else wants them. */
export const keysFree = event => !(event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input[type=search], select') || document.querySelector('dialog[open], :popover-open'));

const make = (tag, props = {}, ...children) => { const element = Object.assign(document.createElement(tag), props); element.append(...children); return element; };
const spoken = text => make('span', { className: 'spoken', textContent: text });

for (const element of document.querySelectorAll('[data-icon]')) element.prepend(icon(element.dataset.icon));

/* Screenshots */

/** The screenshots with exactly the same change as this one, itself included. */
export const alikes = frame => (frame.alike ? state.frames.filter(f => f.alike === frame.alike) : [frame]);
const shown = () => listed(state.frames, { query: $('find').value, show: $('show').value }, state.frames[state.index]);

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
    if (moved) row.animate([{ translate: `0 ${moved}px` }, { translate: '0 0' }], { duration: 220, easing: EASE });
  }
}

export function renderFrames() {
  const { frames, index } = state;
  const decided = frames.filter(f => f.verdict).length;
  const deciding = $('progress'); // A report has decisions only when it was exported with them.
  $('frameCount').textContent = deciding || decided ? `${decided} of ${frames.length} decided` : frames.length;
  if (deciding) {
    while (deciding.children.length > frames.length) deciding.lastChild.remove();
    while (deciding.children.length < frames.length) deciding.append(make('i'));
    frames.forEach((frame, i) => { deciding.children[i].className = frame.verdict ?? ''; }); // The same cells, so the color can fade in.
  }
  $('finder').hidden = frames.length < 2;
  const visible = shown();
  $('noFrames').hidden = visible.length > 1 || frames.length < 2 || (visible[0] && !$('find').value && $('show').value === 'all');
  const rows = [];
  for (const frame of visible) {
    const group = alikes(frame).filter(f => visible.includes(f));
    if (group.length > 1 && group[0] === frame) rows.push(groupRow(group));
    if (group.length > 1 && !group.includes(frames[index])) continue; // Closed until one of its screenshots is open.
    rows.push(frameRow(frame, group.length > 1));
  }
  $('frames').replaceChildren(...rows);
  const row = $('frames').querySelector('[aria-current]')?.parentElement;
  if (row) $('frames').scrollTop = row.offsetTop - $('frames').offsetTop - $('frames').clientHeight / 2;
  if (state.linkable) history.replaceState(null, '', `#${encodeURIComponent(frames[index].name)}`);
}

function frameRow(frame, member) {
  const cut = frame.name.lastIndexOf('/') + 1;
  const name = make('span', { className: 'name', title: frame.name }, make('span', { textContent: frame.name.slice(cut) }));
  if (cut) name.append(make('small', { textContent: frame.name.slice(0, cut - 1) }));
  const mark = make('span', { className: `mark ${frame.verdict ?? ''}`, textContent: frame.verdict ?? frame.status ?? '' });
  if (frame.verdict) mark.prepend(icon(frame.verdict === 'accepted' ? 'check' : 'cross'));
  else if (!frame.status && frame.count !== undefined) mark.append(`${frame.count}`, spoken(frame.count === 1 ? ' difference' : ' differences'));
  const button = make('button', { type: 'button' }, name, mark);
  if (frame === state.frames[state.index]) button.setAttribute('aria-current', 'true');
  button.onclick = () => hooks.show(state.frames.indexOf(frame));
  const row = make('li', { className: member ? 'member' : '' }, button);
  row.dataset.name = frame.name;
  return row;
}

/** One line for all screenshots with the same change. */
function groupRow(group) {
  const open = group.includes(state.frames[state.index]);
  const decided = group.filter(f => f.verdict);
  const same = decided.length === group.length && group.every(f => f.verdict === group[0].verdict);
  const mark = make('span', { className: `mark ${same ? group[0].verdict : ''}`, textContent: same ? group[0].verdict : decided.length ? `${decided.length} decided` : '' });
  const button = make('button', { type: 'button' }, icon('chevron'), make('span', { className: 'name', textContent: `Same change in ${group.length} screenshots` }), mark);
  button.setAttribute('aria-expanded', String(open));
  button.onclick = () => { if (!open) hooks.show(state.frames.indexOf(group[0])); };
  return make('li', { className: 'group' }, button);
}

/** The next or previous screenshot in the list as it is filtered. */
function walk(by) {
  const visible = shown();
  const next = visible[visible.indexOf(state.frames[state.index]) + by];
  if (next) hooks.show(state.frames.indexOf(next));
}

$('find').oninput = $('show').onchange = () => renderFrames();
$('find').onkeydown = event => {
  if (event.key === 'Escape') { $('find').value = ''; renderFrames(); $('stage').focus({ preventScroll: true }); }
  if (event.key !== 'Enter') return;
  const first = shown().find(frame => frame !== state.frames[state.index]);
  if (first) hooks.show(state.frames.indexOf(first));
  $('stage').focus({ preventScroll: true });
};

/** The screenshot named in the address, or the first one. */
export function linkedIndex() {
  let name;
  try { name = decodeURIComponent(location.hash.slice(1)); } catch { return 0; }
  return Math.max(0, state.frames.findIndex(frame => frame.name === name));
}
addEventListener('hashchange', () => { if (state.linkable && linkedIndex() !== state.index) hooks.show(linkedIndex()); });

/* What changed */

const SIGNS = { added: 'plus', removed: 'minus', moved: 'vertical', changed: 'unequal', resized: 'horizontal', shifted: 'arrow' };
function signOf(e) {
  const sign = make('span', { className: 'sign' });
  sign.setAttribute('aria-hidden', 'true');
  if (e.kind === 'recolored') sign.append(...[e.from, e.to].map(color => { const swatch = make('i'); swatch.style.background = color; return swatch; }));
  else sign.append(icon(SIGNS[e.kind]));
  if (e.kind === 'shifted') sign.firstChild.style.rotate = `${Math.round(Math.atan2(e.dy, e.dx) / (Math.PI / 4)) * 45}deg`;
  return sign;
}

export function renderEntries() {
  const { result } = state.pair;
  renderStepper();
  $('entries').replaceChildren();
  if (result.status) { $('summary').textContent = `${STATUS[result.status]}.`; return; }
  if (result.identical) { $('summary').replaceChildren(`${describeNone(result)}.`, ...(result.faint ? hooks.faint(result) : [])); return; }
  $('summary').replaceChildren(make('strong', { textContent: result.changedRows.toLocaleString('en') }),
    ` of ${result.after.height.toLocaleString('en')} rows changed. By position, ${result.flatRows.toLocaleString('en')} would be flagged.`);
  $('entries').append(...result.entries.map((e, i) => {
    const button = make('button', { type: 'button', className: e.kind }, make('span', { className: 'no', textContent: i + 1 }), signOf(e),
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
    item.append(entryDetail(state.pair.result.entries[i]));
    for (const list of [$('entries'), $('detail')]) { // In a low window the whole panel scrolls instead of the list.
      if (list.scrollHeight > list.clientHeight) list.scrollTop = item.offsetTop - list.offsetTop - 40;
    }
  });
  renderStepper();
  state.stage.reveal(i);
}

/** Where one entry was and is, and an enlarged before and after: a 9 px edit cannot be judged at page scale. */
function entryDetail(e) {
  const crops = cropPair(state.pair.before, state.pair.after, e) ?? [];
  const facts = make('dl', {});
  const fact = (name, value) => facts.append(make('div', {}, make('dt', { textContent: name }), make('dd', { textContent: value })));
  if (e.kind !== 'resized') {
    if (e.kind !== 'added') fact('Before', `${e.ax ?? e.x}, ${e.ay}`);
    if (e.kind !== 'removed') fact('After', `${e.x}, ${e.y}`);
    fact('Size', `${e.w} × ${e.h || e.ah}`);
  }
  const wide = crops.some(crop => { const canvas = crop.querySelector('canvas'); return canvas.width > canvas.height * 1.4; });
  return make('div', { className: `detail${wide ? ' stacked' : ''}` }, ...crops, facts, ...hooks.detail(e));
}

export function renderStepper() {
  const { pair, selected } = state;
  const total = pair?.result.entries.length ?? 0;
  $('stepper').hidden = Boolean(pair?.result.status) || !total;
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
      { duration: 240, easing: EASE });
  }
}

/** Slide the plate of the view switch under the pressed button. */
function moveThumb() {
  const pressed = document.querySelector('[data-view][aria-pressed=true]');
  $('thumb').hidden = !pressed;
  if (pressed) Object.assign($('thumb').style, { width: `${pressed.offsetWidth}px`, transform: `translateX(${pressed.offsetLeft}px)` });
}

export function renderStage({ moving = false } = {}) {
  const { pair, view } = state;
  const single = Boolean(pair?.result.status);
  for (const button of document.querySelectorAll('[data-view]')) { button.setAttribute('aria-pressed', String(!single && button.dataset.view === view)); button.disabled = single; }
  moveThumb();
  $('followControl').hidden = view !== 'marks' || single;
  if (!pair) return;
  const render = () => {
    for (const canvas of [pair.before, pair.after]) canvas?.removeAttribute('style');
    state.stage = views[single ? 'single' : view]($('stage'), { ...pair, onPick: pick, follow: $('follow').checked, still: !moving, ...hooks.stageProps });
    state.stage.zoom(state.zoom);
  };
  if (moving && !single && !quiet()) travel(render); else render();
  if (state.selected >= 0) state.stage.reveal(state.selected);
  renderOverview();
}

/** Zoom to a scale, or null to fit. What is under `point` stays there. */
function setZoom(zoom, point) {
  if (!state.pair || !state.stage) return;
  const stage = $('stage');
  const frame = stage.getBoundingClientRect();
  const [x, y] = point ?? [frame.left + frame.width / 2, frame.top + Math.min(frame.height, stage.scrollHeight) / 2];
  const old = stage.firstElementChild.getBoundingClientRect();
  state.zoom = zoom && Math.min(ZOOMS.at(-1), Math.max(ZOOMS[0], zoom));
  state.stage.zoom(state.zoom);
  const now = stage.firstElementChild.getBoundingClientRect();
  stage.scrollLeft += now.left + ((x - old.left) / old.width) * now.width - x;
  stage.scrollTop += now.top + ((y - old.top) / old.height) * now.height - y;
  renderOverview();
}
const zoomBy = by => {
  const scale = state.stage?.scale() ?? 1;
  setZoom(by > 0 ? ZOOMS.find(zoom => zoom > scale * 1.01) ?? ZOOMS.at(-1) : ZOOMS.findLast(zoom => zoom < scale * 0.99) ?? ZOOMS[0]);
};
function renderZoom() {
  const percent = `${Math.round(state.stage.scale() * 100)}%`;
  $('zoom').textContent = state.zoom ? percent : `Fit ${percent}`;
  $('stage').classList.toggle('crisp', state.stage.scale() >= 2);
}
$('zoomIn').onclick = () => zoomBy(1);
$('zoomOut').onclick = () => zoomBy(-1);
$('zoom').onclick = () => setZoom(state.zoom ? null : 1);
$('stage').addEventListener('wheel', event => {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  setZoom((state.stage?.scale() ?? 1) * Math.exp(-event.deltaY * 0.002), [event.clientX, event.clientY]);
}, { passive: false });

export function showMessage(text) {
  state.pair = state.stage = null;
  $('entries').replaceChildren();
  $('summary').textContent = '';
  renderStepper();
  $('overview').hidden = true;
  $('stage').replaceChildren(make('p', { className: 'empty', textContent: text }));
}

/** A map of the whole page beside the scrollbar. The ledger already lists the same entries for the keyboard. */
function renderOverview() {
  renderZoom();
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
new ResizeObserver(() => { moveThumb(); if (state.pair && state.stage) renderOverview(); }).observe($('stage'));

/* Toolbar, theme and keys */

for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => {
  const moving = state.view !== button.dataset.view;
  state.view = button.dataset.view;
  hooks.viewChanged();
  renderStage({ moving });
};
$('follow').onchange = () => state.stage?.setFollow?.($('follow').checked);

/** Remembered between visits, like the theme. */
const setting = {
  read(name) { try { return localStorage.getItem(`frameledger-${name}`); } catch { return null; } },
  write(name, value) { try { localStorage.setItem(`frameledger-${name}`, value); } catch { /* The choice lasts until the page closes. */ } },
};
for (const panel of ['list', 'detail']) {
  const button = $(`${panel}Toggle`);
  const set = open => { $('main').classList.toggle(`no-${panel}`, !open); button.setAttribute('aria-pressed', String(open)); };
  set(setting.read(panel) !== 'closed');
  button.onclick = () => { const open = button.getAttribute('aria-pressed') !== 'true'; set(open); setting.write(panel, open ? 'open' : 'closed'); };
}

const root = document.documentElement;
const isLight = () => getComputedStyle(root).colorScheme === 'light' || (getComputedStyle(root).colorScheme !== 'dark' && !matchMedia('(prefers-color-scheme: dark)').matches);
$('theme').onclick = () => { root.dataset.theme = isLight() ? 'dark' : 'light'; setting.write('theme', root.dataset.theme); };
if (setting.read('theme')) root.dataset.theme = setting.read('theme');

const KEYS = {
  j: () => walk(1), k: () => walk(-1), n: () => step(1), p: () => step(-1),
  '+': () => zoomBy(1), '=': () => zoomBy(1), '-': () => zoomBy(-1), 0: () => setZoom(null),
  '[': () => $('listToggle').click(), ']': () => $('detailToggle').click(),
  '/': event => { if ($('finder').hidden) return; event.preventDefault(); if ($('main').classList.contains('no-list')) $('listToggle').click(); $('find').select(); },
};
for (const [i, button] of document.querySelectorAll('[data-view]').entries()) KEYS[i + 1] = () => button.click();
document.addEventListener('keydown', event => { if (keysFree(event)) KEYS[event.key.toLowerCase()]?.(event); });
