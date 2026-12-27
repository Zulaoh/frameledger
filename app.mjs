import { describeEntry, summarize, toMarkdown } from './compare.mjs';
import { historyAction } from './history.mjs';
import { buildReport } from './report.mjs';
import { samples } from './samples.mjs';
import { cropPair, markedCanvas, views } from './stage.mjs';

const $ = id => document.getElementById(id);
const MAX_PIXELS = 20_000_000;
const MAX_BYTES = 40 * 1024 * 1024;
const SIGNS = { added: '+', removed: '−', moved: '↕', changed: '≠', resized: '↔' };

let frames = [];
let index = 0;
let pair = null; // { before, after, result } for the frame on screen
let view = 'aligned';
let stageView = null;
let onDisk = false; // true when the CLI serves this page and can write baselines
let ticket = 0;
let selected = -1; // ledger entry in focus

/* Loading and comparing */

const worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
const waiting = new Map();
worker.onmessage = ({ data: { id, result, error } }) => {
  const { resolve, reject } = waiting.get(id);
  waiting.delete(id);
  if (error) reject(new Error(error)); else resolve(result);
};
worker.onerror = () => { for (const { reject } of waiting.values()) reject(new Error('The comparison stopped unexpectedly.')); waiting.clear(); };

function compare(before, after, id, ignore) {
  const read = canvas => {
    const { width, height, data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return { width, height, data };
  };
  const [a, b] = [read(before), read(after)];
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, a, b, ignore, tolerance: Number($('tolerance').value) }, [a.data.buffer, b.data.buffer]);
  });
}

async function toCanvas(blob, name = 'This file') {
  if (blob.size > MAX_BYTES) throw new Error(`${name} is larger than 40 MB.`);
  let bitmap;
  try { bitmap = await createImageBitmap(blob); } catch { throw new Error(`${name} is not a readable image. Use PNG, JPEG or WebP.`); }
  const { width, height } = bitmap;
  if (width * height > MAX_PIXELS) { bitmap.close(); throw new Error(`${name} has more than 20 million pixels.`); }
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}

async function show(next, { keepView = false } = {}) {
  index = next;
  selected = -1;
  const frame = frames[index];
  const mine = ++ticket;
  const scroll = keepView ? $('stage').scrollTop : 0;
  $('desk').setAttribute('aria-busy', 'true');
  $('status').textContent = 'Aligning rows…';
  renderFrames();
  renderVerdict();
  try {
    const [before, after] = keepView && pair ? [pair.before, pair.after] : await frame.load();
    const result = await compare(before, after, mine, areas(frame));
    if (mine !== ticket) return;
    pair = { before, after, result };
    frame.result = result;
    renderEntries();
    renderStage();
    $('stage').scrollTop = scroll;
    $('status').textContent = result.tooTall ? 'Too much changed at once to align, so rows are compared by position.' : '';
  } catch (error) {
    if (mine !== ticket) return;
    pair = null;
    $('entries').replaceChildren();
    $('summary').textContent = '';
    renderStepper();
    $('overview').hidden = true;
    $('stage').replaceChildren(Object.assign(document.createElement('p'), { className: 'empty', textContent: `${error.message} Choose another pair with Open images.` }));
    $('status').textContent = '';
  }
  $('desk').removeAttribute('aria-busy');
  renderVerdict();
}

function openFrames(list, source) {
  frames = list;
  $('source').textContent = source;
  return show(0);
}

/* Rendering */

function renderFrames() {
  $('frameCount').textContent = `${frames.filter(f => f.verdict).length} of ${frames.length} decided`;
  $('frames').replaceChildren(...frames.map((frame, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    const name = Object.assign(document.createElement('span'), { className: 'name', textContent: frame.name, title: frame.name });
    button.append(name, Object.assign(document.createElement('span'), { className: `mark ${frame.verdict ?? ''}`, textContent: frame.verdict ?? '' }));
    if (i === index) button.setAttribute('aria-current', 'true');
    button.onclick = () => show(i);
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));
  const row = $('frames').children[index];
  $('frames').scrollTop = row.offsetTop - $('frames').offsetTop - $('frames').clientHeight / 2;
}

function renderEntries() {
  const { result } = pair;
  renderStepper();
  renderIgnored();
  $('summary').replaceChildren();
  if (result.identical) { $('summary').textContent = result.ignore.length ? 'No differences outside the ignored areas.' : 'No differences at this tolerance.'; $('entries').replaceChildren(); return; }
  const strong = Object.assign(document.createElement('strong'), { textContent: result.changedRows.toLocaleString('en') });
  $('summary').append(strong, ` of ${result.after.height.toLocaleString('en')} rows changed. By position, ${result.flatRows.toLocaleString('en')} would be flagged.`);
  $('entries').replaceChildren(...result.entries.map((e, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = e.kind;
    const cell = (className, text) => Object.assign(document.createElement('span'), { className, textContent: text });
    const sign = cell('sign', SIGNS[e.kind] ?? '');
    sign.setAttribute('aria-hidden', 'true');
    if (e.kind === 'recolored') sign.append(...[e.from, e.to].map(color => { const swatch = document.createElement('i'); swatch.style.background = color; return swatch; }));
    button.append(cell('no', i + 1), sign, cell('what', describeEntry(e)), cell('where', `y ${e.at}`));
    button.onclick = () => pick(i);
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));
}

function pick(i) {
  selected = i;
  $('entries').querySelector('.detail')?.remove();
  [...$('entries').children].forEach((item, n) => {
    const button = item.firstChild;
    if (n !== i) return button.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'true');
    const detail = entryDetail(pair.result.entries[i]);
    if (detail) item.append(detail);
    const list = $('entries');
    if (list.scrollHeight > list.clientHeight) list.scrollTop = item.offsetTop - list.offsetTop - 40;
  });
  renderStepper();
  stageView.reveal(i);
}

/** Enlarged before and after of one entry: a 9 px edit cannot be judged at page scale. */
function entryDetail(entry) {
  const crops = cropPair(pair.before, pair.after, entry);
  if (!crops) return null;
  const detail = Object.assign(document.createElement('div'), { className: 'detail' });
  detail.append(...crops);
  if (['changed', 'recolored'].includes(entry.kind)) {
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Always ignore this area' });
    button.onclick = () => ignoreArea([entry.x, entry.ay, entry.w, entry.ah]);
    detail.append(button);
  }
  return detail;
}

function renderStepper() {
  const total = pair?.result.entries.length ?? 0;
  $('entryCount').value = selected < 0 ? `${total} difference${total === 1 ? '' : 's'}` : `${selected + 1} of ${total}`;
  $('previousEntry').disabled = selected <= 0;
  $('nextEntry').disabled = selected >= total - 1;
}
function step(by) {
  const next = selected < 0 && by > 0 ? 0 : selected + by;
  if (pair?.result.entries[next]) pick(next);
}
$('previousEntry').onclick = () => step(-1);
$('nextEntry').onclick = () => step(1);

/** A map of the whole page beside the scrollbar. The ledger already lists the same entries for the keyboard. */
function renderOverview() {
  const [strip, stage] = [$('overview'), $('stage')];
  const total = stage.scrollHeight;
  strip.hidden = !stageView || !pair.result.entries.length || total <= stage.clientHeight + 1;
  if (strip.hidden) return;
  const marks = pair.result.entries.map((e, i) => ({ e, i })).filter(({ e }) => !['moved', 'resized'].includes(e.kind)).map(({ e, i }) => {
    const mark = Object.assign(document.createElement('b'), { className: e.kind, title: describeEntry(e) });
    const { top, height } = stageView.locate(i);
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
new ResizeObserver(() => { if (pair && stageView) renderOverview(); }).observe($('stage'));

/* Ignored areas: [x, y, width, height] in the baseline. The CLI keeps them in frameledger.json, this page in local storage. */

const IGNORE_KEY = 'frameledger-ignore';
function storedAreas() { try { return JSON.parse(localStorage.getItem(IGNORE_KEY)) ?? {}; } catch { return {}; } }
function areas(frame) {
  frame.ignore ??= { own: storedAreas()[frame.name] ?? [], shared: [] };
  return [...frame.ignore.own, ...frame.ignore.shared];
}

async function setAreas(own) {
  const frame = frames[index];
  if (onDisk) {
    const response = await fetch(`/api/frames/${frame.id}/ignore`, { method: 'POST', headers: { 'x-frameledger': '1' }, body: JSON.stringify(own) }).catch(() => null);
    if (!response?.ok) { $('status').textContent = response ? await response.text() : 'The FrameLedger process is not running, so nothing was written.'; return; }
  } else {
    const all = storedAreas();
    if (own.length) all[frame.name] = own; else delete all[frame.name];
    try { localStorage.setItem(IGNORE_KEY, JSON.stringify(all)); } catch { /* The areas last until the page closes. */ }
  }
  frame.ignore.own = own;
  await show(index, { keepView: true });
}
const ignoreArea = region => setAreas([...frames[index].ignore.own, region]);

function renderIgnored() {
  const { own, shared } = frames[index].ignore;
  $('ignoredPanel').hidden = !own.length && !shared.length;
  $('ignored').replaceChildren(...[...own, ...shared].map((region, i) => {
    const [x, y, w, h] = region;
    const item = document.createElement('li');
    item.append(Object.assign(document.createElement('span'), { textContent: `${w} × ${h} px at ${x}, ${y}` }));
    if (i < own.length) {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Remove' });
      button.setAttribute('aria-label', `Stop ignoring ${w} by ${h} pixels at ${x}, ${y}`);
      button.onclick = () => setAreas(own.filter((_, n) => n !== i));
      item.append(button);
    } else item.append(Object.assign(document.createElement('small'), { textContent: 'From a pattern in frameledger.json' }));
    return item;
  }));
}

function setDrawing(on) {
  if (on && view !== 'aligned') { view = 'aligned'; renderStage(); }
  $('stage').classList.toggle('drawing', on);
  $('ignore').setAttribute('aria-pressed', String(on));
  $('status').textContent = on ? 'Drag over an area on either image. Escape cancels.' : '';
}
$('ignore').onclick = () => { if (pair) setDrawing(!$('stage').classList.contains('drawing')); };
function drawn(region) {
  setDrawing(false);
  if (region) ignoreArea(region);
  else $('status').textContent = 'New rows have no baseline yet, so there is nothing to ignore there.';
}

function renderStage() {
  for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === view));
  $('followControl').hidden = view !== 'marks';
  if (!pair) return;
  for (const canvas of [pair.before, pair.after]) canvas.removeAttribute('style');
  stageView = views[view]($('stage'), { ...pair, onPick: pick, onDraw: drawn, follow: $('follow').checked });
  if (selected >= 0) stageView.reveal(selected);
  renderOverview();
}

function renderVerdict() {
  const frame = frames[index];
  const { verdict } = frame;
  $('accept').textContent = onDisk ? 'Accept and update baseline' : 'Accept';
  $('accept').disabled = !pair || frame.busy || (onDisk && !frame.writable);
  $('reject').disabled = !pair || frame.busy;
  $('accept').hidden = $('reject').hidden = Boolean(verdict);
  $('undo').hidden = !verdict;
  $('stamp').hidden = !verdict;
  $('stamp').className = `stamp ${verdict ?? ''}`;
  $('stamp').textContent = { accepted: 'Accepted', rejected: 'Rejected' }[verdict] ?? '';
  $('decision').textContent = verdict
    ? (onDisk && verdict === 'accepted' ? 'Baseline file updated.' : verdict === 'accepted' ? 'Change accepted.' : 'Change rejected. The baseline stays as it was.')
    : onDisk ? (frame.writable ? '' : `Cannot update this baseline: ${frame.reason}.`)
      : 'Decisions made here go into the Markdown summary. The CLI can also update baseline files.';
}

/* Decisions */

async function decide(verdict) {
  const frame = frames[index];
  const button = verdict ? $(verdict === 'accepted' ? 'accept' : 'reject') : $('undo');
  if (button.disabled || button.hidden) return;
  if (onDisk && (verdict === 'accepted' || frame.verdict === 'accepted')) {
    frame.busy = true;
    renderVerdict();
    try {
      const response = await fetch(`/api/frames/${frame.id}/${verdict ? 'accept' : 'undo'}`, { method: 'POST', headers: { 'x-frameledger': '1' } });
      if (!response.ok) throw new Error(await response.text());
      $('status').textContent = '';
    } catch (error) {
      $('status').textContent = error instanceof TypeError ? 'The FrameLedger process is not running, so nothing was written.' : error.message;
      return;
    } finally { frame.busy = false; renderVerdict(); }
  }
  frame.verdict = verdict;
  renderFrames();
  renderVerdict();
  (verdict ? $('undo') : $('accept')).focus({ preventScroll: true });
}
$('accept').onclick = () => decide('accepted');
$('reject').onclick = () => decide('rejected');
$('undo').onclick = () => decide(undefined);

/* Toolbar */

for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => { view = button.dataset.view; setDrawing(false); renderStage(); };
$('follow').onchange = () => stageView?.setFollow?.($('follow').checked);
$('zoom').onclick = () => {
  const actual = $('stage').classList.toggle('actual');
  $('zoom').setAttribute('aria-pressed', String(actual));
  if (pair) renderOverview();
};
$('tolerance').oninput = () => { $('toleranceValue').value = $('tolerance').value; };
$('tolerance').onchange = () => show(index, { keepView: true });

const isLight = () => getComputedStyle(document.documentElement).colorScheme === 'light' || (getComputedStyle(document.documentElement).colorScheme !== 'dark' && !matchMedia('(prefers-color-scheme: dark)').matches);
$('theme').onclick = () => {
  const theme = isLight() ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('frameledger-theme', theme); } catch { /* The choice lasts until the page closes. */ }
};

document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open], :popover-open')) return;
  const by = { j: 1, k: -1 }[event.key.toLowerCase()];
  if (by && frames[index + by]) show(index + by);
  else if (event.key.toLowerCase() === 'n') step(1);
  else if (event.key.toLowerCase() === 'p') step(-1);
  else if (event.key.toLowerCase() === 'i') $('ignore').click();
  else if (event.key === 'Escape' && $('stage').classList.contains('drawing')) setDrawing(false);
  else if (event.key.toLowerCase() === 'a') decide('accepted');
  else if (event.key.toLowerCase() === 'r') decide('rejected');
  else if (['1', '2', '3'].includes(event.key)) document.querySelectorAll('[data-view]')[event.key - 1].click();
});

/* Opening files */

const dialog = $('openDialog');
$('open').onclick = () => { $('openError').textContent = ''; dialog.showModal(); };
const picked = {};
function setFile(side, file) {
  if (!file) return;
  picked[side] = file;
  $(`${side}Name`).textContent = file.name;
  $('comparePair').disabled = !(picked.before && picked.after);
}
for (const side of ['before', 'after']) {
  $(`${side}File`).onchange = event => setFile(side, event.target.files[0]);
  const zone = $(`${side}Zone`);
  zone.ondragover = event => { event.preventDefault(); zone.classList.add('over'); };
  zone.ondragleave = () => zone.classList.remove('over');
  zone.ondrop = event => { event.preventDefault(); zone.classList.remove('over'); setFile(side, event.dataTransfer.files[0]); };
}
// A file dropped outside a zone would otherwise replace the page.
for (const type of ['dragover', 'drop']) addEventListener(type, event => event.preventDefault());

$('openForm').onsubmit = async event => {
  event.preventDefault();
  try {
    const { before, after } = picked;
    const images = await Promise.all([toCanvas(before, before.name), toCanvas(after, after.name)]);
    onDisk = false;
    dialog.close();
    openFrames([{ name: after.name, load: async () => images }], 'Your images');
  } catch (error) { $('openError').textContent = error.message; }
};
$('folder').onchange = event => {
  const files = new Map([...event.target.files].map(file => [file.webkitRelativePath, file]));
  event.target.value = '';
  const list = [...files].filter(([path]) => /-actual\.png$/i.test(path) && files.has(path.replace(/-actual\.png$/i, '-expected.png'))).map(([path, file]) => {
    const expected = files.get(path.replace(/-actual\.png$/i, '-expected.png'));
    return { name: path.split('/').slice(1).join('/').replace(/-actual\.png$/i, ''), load: () => Promise.all([toCanvas(expected, expected.name), toCanvas(file, file.name)]) };
  });
  if (!list.length) { $('openError').textContent = 'No pairs found. The folder needs files ending in -expected.png and -actual.png.'; return; }
  onDisk = false;
  dialog.close();
  openFrames(list, `${list.length} failed screenshot${list.length === 1 ? '' : 's'}`);
};
$('openSamples').onclick = () => { onDisk = false; dialog.close(); openFrames(samples.map(s => ({ ...s })), 'Sample screenshots'); };

/* Export */

function download(blob, name) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const stem = () => frames[index].name.split('/').pop().replace(/\.\w+$/, '');
const exporters = {
  report() {
    const { before, after, result } = pair;
    const html = buildReport({ title: frames[index].name, result, before: before.toDataURL(), after: after.toDataURL(), marks: markedCanvas(after, result).toDataURL() });
    download(new Blob([html], { type: 'text/html' }), `${stem()}-report.html`);
    return 'Report downloaded.';
  },
  async png() {
    const blob = await new Promise(resolve => markedCanvas(pair.after, pair.result).toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The image could not be created.');
    download(blob, `${stem()}-marks.png`);
    return 'Marked image downloaded.';
  },
  async markdown() {
    const text = frames.filter(f => f.result).map(f => toMarkdown(f.name, f.result, f.verdict)).join('\n\n');
    try { await navigator.clipboard.writeText(text); return 'Markdown summary copied.'; }
    catch { download(new Blob([text], { type: 'text/markdown' }), 'frameledger-summary.md'); return 'Clipboard unavailable, so the summary was downloaded.'; }
  },
};
for (const button of document.querySelectorAll('[data-export]')) button.onclick = async () => {
  $('exportMenu').hidePopover();
  if (!pair) return;
  try { $('status').textContent = await exporters[button.dataset.export](); } catch (error) { $('status').textContent = error.message; }
};

/* Saved comparisons, kept in IndexedDB. Entries from 1.x have no name. */

async function renderSaved() {
  let entries;
  try { entries = await historyAction('list'); } catch { $('saved').textContent = 'This browser does not allow local storage here.'; return; }
  if (!entries.length) { $('saved').textContent = 'Nothing saved yet.'; return; }
  $('saved').replaceChildren(...entries.map(entry => {
    const name = entry.name ?? 'Comparison';
    const row = document.createElement('li');
    const open = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
    open.append(Object.assign(document.createElement('small'), { textContent: new Date(entry.id).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }) }));
    open.onclick = () => {
      $('savedMenu').hidePopover();
      onDisk = false;
      $('tolerance').value = $('toleranceValue').value = entry.threshold;
      const load = async url => toCanvas(await (await fetch(url)).blob(), name);
      openFrames([{ name, ignore: { own: entry.ignore ?? [], shared: [] }, load: () => Promise.all([load(entry.before), load(entry.after)]) }], 'Saved comparison');
    };
    const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Remove' });
    remove.setAttribute('aria-label', `Remove ${name}`);
    remove.onclick = async () => { try { await historyAction('delete', entry.id); } catch { $('status').textContent = 'The comparison could not be removed.'; } renderSaved(); };
    row.append(open, remove);
    return row;
  }));
}
$('savedMenu').addEventListener('toggle', event => { if (event.newState === 'open') renderSaved(); });
$('save').onclick = async () => {
  if (!pair) return;
  try {
    await historyAction('save', { id: Date.now(), name: frames[index].name, before: pair.before.toDataURL(), after: pair.after.toDataURL(), threshold: pair.result.tolerance, ignore: pair.result.ignore });
    await renderSaved();
  } catch { $('saved').textContent = 'Not saved. The browser storage may be full.'; }
};

/* Start */

try { const theme = localStorage.getItem('frameledger-theme'); if (theme) document.documentElement.dataset.theme = theme; } catch { /* Follow the system theme. */ }
const review = ['127.0.0.1', 'localhost'].includes(location.hostname) ? await fetch('/api/review').then(r => (r.ok ? r.json() : null)).catch(() => null) : null;
if (review?.length) {
  onDisk = true;
  const load = async path => { const r = await fetch(path); if (!r.ok) throw new Error('This screenshot is no longer on disk.'); return toCanvas(await r.blob()); };
  await openFrames(review.map(({ accepted, ...frame }, id) => ({ ...frame, id, verdict: accepted ? 'accepted' : undefined, load: () => Promise.all([load(`/api/frames/${id}/before`), load(`/api/frames/${id}/after`)]) })), 'Baselines on this computer');
} else await openFrames(samples.map(s => ({ ...s })), 'Sample screenshots');
