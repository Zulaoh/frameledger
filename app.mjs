// The studio: comparing in the background, decisions, ignored areas, opening and exporting. viewer.mjs draws.
import { toMarkdown } from './compare.mjs';
import { historyAction } from './history.mjs';
import { buildReport, loadParts } from './report.mjs';
import { samples } from './samples.mjs';
import { markedCanvas } from './stage.mjs';
import { $, hooks, keysFree, linkedIndex, renderEntries, renderFrames, renderStage, showMessage, state } from './viewer.mjs';

const MAX_PIXELS = 20_000_000;
const MAX_BYTES = 40 * 1024 * 1024;

let onDisk = false; // true when the CLI serves this page and can write baselines
let ticket = 0;
const current = () => state.frames[state.index];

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
  Object.assign(state, { index: next, selected: -1 });
  const frame = current();
  const mine = ++ticket;
  const scroll = keepView ? $('stage').scrollTop : 0;
  $('desk').setAttribute('aria-busy', 'true');
  $('status').textContent = frame.status ? 'Loading…' : 'Aligning rows…';
  renderFrames();
  renderVerdict();
  try {
    const [before, after] = keepView && state.pair ? [state.pair.before, state.pair.after] : await frame.load();
    const ignore = areas(frame);
    const result = frame.status ? { status: frame.status, entries: [], ignore } : await compare(before, after, mine, ignore);
    if (mine !== ticket) return;
    state.pair = { before, after, result };
    frame.result = result;
    renderEntries();
    renderIgnored();
    renderStage();
    $('stage').scrollTop = scroll;
    $('status').textContent = result.tooTall ? 'Too much changed at once to align, so rows are compared by position.' : '';
  } catch (error) {
    if (mine !== ticket) return;
    showMessage(`${error.message} Choose another pair with Open images.`);
    $('status').textContent = '';
  }
  $('desk').removeAttribute('aria-busy');
  renderVerdict();
}
hooks.show = show;

function openFrames(list, source, linkable = false) {
  // An address that names a screenshot from your disk would open the samples for anyone else.
  if (!linkable) history.replaceState(null, '', location.pathname);
  Object.assign(state, { frames: list, linkable });
  $('source').textContent = source;
  $('reportAll').hidden = list.length < 2;
  return show(linkable ? linkedIndex() : 0);
}

/* Ignored areas: [x, y, width, height] in the baseline. The CLI keeps them in frameledger.json, this page in local storage. */

const IGNORE_KEY = 'frameledger-ignore';
function storedAreas() { try { return JSON.parse(localStorage.getItem(IGNORE_KEY)) ?? {}; } catch { return {}; } }
function areas(frame) {
  frame.ignore ??= { own: storedAreas()[frame.name] ?? [], shared: [] };
  return [...frame.ignore.own, ...frame.ignore.shared];
}

async function setAreas(own) {
  const frame = current();
  if (onDisk) {
    const response = await fetch(`/api/frames/${frame.id}/ignore`, { method: 'POST', headers: { 'x-frameledger': '1' }, body: JSON.stringify(own) }).catch(() => null);
    if (!response?.ok) { $('status').textContent = response ? await response.text() : 'The FrameLedger process is not running, so nothing was written.'; return; }
  } else {
    const all = storedAreas();
    if (own.length) all[frame.name] = own; else delete all[frame.name];
    try { localStorage.setItem(IGNORE_KEY, JSON.stringify(all)); } catch { /* The areas last until the page closes. */ }
  }
  frame.ignore.own = own;
  await show(state.index, { keepView: true });
}
const ignoreArea = region => setAreas([...current().ignore.own, region]);
hooks.detail = entry => {
  if (!['changed', 'recolored'].includes(entry.kind)) return [];
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Always ignore this area' });
  button.onclick = () => ignoreArea([entry.x, entry.ay, entry.w, entry.ah]);
  return [button];
};

function renderIgnored() {
  const { own, shared } = current().ignore;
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
  if (on && state.view !== 'aligned') { state.view = 'aligned'; renderStage({ moving: true }); }
  $('stage').classList.toggle('drawing', on);
  $('ignore').setAttribute('aria-pressed', String(on));
  $('status').textContent = on ? 'Drag over an area on either image. Escape cancels.' : '';
}
hooks.viewChanged = () => setDrawing(false);
$('ignore').onclick = () => { if (state.pair) setDrawing(!$('stage').classList.contains('drawing')); };
function drawn(region) {
  setDrawing(false);
  if (region) ignoreArea(region);
  else $('status').textContent = 'New rows have no baseline yet, so there is nothing to ignore there.';
}
hooks.stageProps = { onDraw: drawn };

const nextUndecided = () => { const { frames, index } = state; const later = frames.findIndex((f, i) => i > index && !f.verdict); return later >= 0 ? later : frames.findIndex(f => !f.verdict); };

function renderVerdict() {
  const frame = current();
  const { verdict, status } = frame;
  const { frames } = state;
  const pair = !$('desk').hasAttribute('aria-busy') && state.pair; // Nobody decides on an image that is not on screen yet.
  $('ignore').disabled = !pair || Boolean(status);
  $('accept').textContent = !onDisk ? 'Accept' : { new: 'Accept as baseline', removed: 'Accept and delete baseline' }[status] ?? 'Accept and update baseline';
  $('accept').disabled = !pair || frame.busy || (onDisk && !frame.writable);
  $('reject').disabled = !pair || frame.busy;
  $('accept').hidden = $('reject').hidden = Boolean(verdict);
  $('undo').hidden = !verdict;
  const open = nextUndecided() >= 0;
  $('next').hidden = !verdict || !open;
  $('stamp').hidden = !verdict;
  $('stamp').className = `stamp ${verdict ?? ''}`;
  $('stamp').textContent = { accepted: 'Accepted', rejected: 'Rejected' }[verdict] ?? '';
  const count = kind => frames.filter(f => f.verdict === kind).length;
  const done = verdict && !open && frames.length > 1 ? ` All ${frames.length} decided: ${count('accepted')} accepted, ${count('rejected')} rejected.` : '';
  const saved = { new: 'Baseline file created.', removed: 'Baseline file deleted.' }[status] ?? 'Baseline file updated.';
  $('decision').textContent = verdict
    ? (onDisk && verdict === 'accepted' ? saved : verdict === 'accepted' ? 'Change accepted.' : 'Change rejected. The baseline stays as it was.') + done
    : onDisk ? (frame.writable ? '' : `Cannot update this baseline: ${frame.reason}.`)
      : 'Decisions made here go into the reports. The CLI can also update baseline files.';
}

/* Decisions */

async function decide(verdict) {
  const frame = current();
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
  (!verdict ? $('accept') : $('next').hidden ? $('undo') : $('next')).focus({ preventScroll: true });
}
$('accept').onclick = () => decide('accepted');
$('reject').onclick = () => decide('rejected');
$('undo').onclick = () => decide(undefined);
$('next').onclick = async () => { await show(nextUndecided()); $('accept').focus({ preventScroll: true }); };

$('tolerance').oninput = () => { $('toleranceValue').value = $('tolerance').value; };
$('tolerance').onchange = () => show(state.index, { keepView: true });

document.addEventListener('keydown', event => {
  if (!keysFree(event)) return;
  const key = event.key.toLowerCase();
  if (key === 'i') $('ignore').click();
  else if (key === 'escape' && $('stage').classList.contains('drawing')) setDrawing(false);
  else if (key === 'a') decide('accepted');
  else if (key === 'r') decide('rejected');
});

/* Opening files */

const dialog = $('openDialog');
$('open').onclick = () => { $('openError').textContent = ''; dialog.showModal(); };
const picked = {};
function setFile(side, file) {
  if (!file) return;
  picked[side] = file;
  $(`${side}Name`).textContent = file.name;
  $('comparePair').disabled = $('swap').hidden = !(picked.before && picked.after);
}
for (const side of ['before', 'after']) {
  $(`${side}File`).onchange = event => setFile(side, event.target.files[0]);
  const zone = $(`${side}Zone`);
  zone.ondragover = event => { event.preventDefault(); zone.classList.add('over'); };
  zone.ondragleave = () => zone.classList.remove('over');
  zone.ondrop = event => { event.preventDefault(); zone.classList.remove('over'); setFile(side, event.dataTransfer.files[0]); };
}

/** Images dropped or pasted anywhere fill the empty sides, before first. */
function take(files) {
  const images = [...files].filter(file => file.type.startsWith('image/'));
  if (!images.length) return;
  if (!dialog.open) $('open').click();
  if (images.length > 1) { picked.before = picked.after = undefined; images.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })); }
  for (const file of images.slice(0, 2)) setFile(picked.before ? 'after' : 'before', file);
}
addEventListener('dragover', event => { event.preventDefault(); if (!dialog.open && event.dataTransfer.types.includes('Files')) document.body.classList.add('dropping'); });
addEventListener('dragleave', event => { if (!event.relatedTarget) document.body.classList.remove('dropping'); });
// Without this, a dropped file would replace the page. The two zones already handle their own.
addEventListener('drop', event => { document.body.classList.remove('dropping'); if (event.defaultPrevented) return; event.preventDefault(); take(event.dataTransfer.files); });
addEventListener('paste', event => take(event.clipboardData.files));
$('swap').onclick = () => { const { before, after } = picked; setFile('before', after); setFile('after', before); };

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
  const list = [...files].filter(([path]) => /-actual\.png$/i.test(path)).map(([path, file]) => {
    const expected = files.get(path.replace(/-actual\.png$/i, '-expected.png'));
    return { name: path.split('/').slice(1).join('/').replace(/-actual\.png$/i, ''), status: expected ? undefined : 'new', load: () => Promise.all([expected ? toCanvas(expected, expected.name) : null, toCanvas(file, file.name)]) };
  });
  if (!list.length) { $('openError').textContent = 'No screenshots found. The folder needs files ending in -actual.png, as Playwright writes them.'; return; }
  onDisk = false;
  dialog.close();
  openFrames(list, `${list.length} failed screenshot${list.length === 1 ? '' : 's'}`);
};
$('openSamples').onclick = () => { onDisk = false; dialog.close(); openFrames(samples.map(s => ({ ...s })), 'Sample screenshots', true); };

/* Export */

function download(blob, name) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const stem = () => current().name.split('/').pop().replace(/\.\w+$/, '');
const loadViewer = () => loadParts(name => fetch(new URL(name, import.meta.url)).then(response => response.text()));
const reportFrame = (frame, before, after) => ({ ...frame, tolerance: Number($('tolerance').value), ignore: areas(frame), before: before?.toDataURL(), after: after?.toDataURL() });
async function saveReport(title, frames, name) {
  download(new Blob([buildReport({ title, frames, parts: await loadViewer() })], { type: 'text/html' }), name);
  return 'Report downloaded. It opens in any browser, without FrameLedger.';
}
const exporters = {
  report: () => saveReport(current().name, [reportFrame(current(), state.pair.before, state.pair.after)], `${stem()}-report.html`),
  async reportAll() {
    const frames = [];
    for (const frame of state.frames) {
      $('status').textContent = `Adding ${frames.length + 1} of ${state.frames.length}…`;
      frames.push(reportFrame(frame, ...await frame.load()));
    }
    return saveReport(`${frames.length} screenshots`, frames, 'frameledger-report.html');
  },
  async png() {
    const { before, after, result } = state.pair;
    const image = result.status ? after ?? before : markedCanvas(after, result);
    const blob = await new Promise(resolve => image.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The image could not be created.');
    download(blob, `${stem()}-marks.png`);
    return 'Marked image downloaded.';
  },
  async markdown() {
    const text = state.frames.filter(f => f.result).map(f => toMarkdown(f.name, f.result, f.verdict)).join('\n\n');
    try { await navigator.clipboard.writeText(text); return 'Markdown summary copied.'; }
    catch { download(new Blob([text], { type: 'text/markdown' }), 'frameledger-summary.md'); return 'Clipboard unavailable, so the summary was downloaded.'; }
  },
};
for (const button of document.querySelectorAll('[data-export]')) button.onclick = async () => {
  $('exportMenu').hidePopover();
  if (!state.pair) return;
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
  const { pair } = state;
  if (!pair) return;
  if (pair.result.status) { $('saved').textContent = 'Only a pair of screenshots can be saved.'; return; }
  try {
    await historyAction('save', { id: Date.now(), name: current().name, before: pair.before.toDataURL(), after: pair.after.toDataURL(), threshold: pair.result.tolerance, ignore: pair.result.ignore });
    await renderSaved();
  } catch { $('saved').textContent = 'Not saved. The browser storage may be full.'; }
};

/* Start */

const review = ['127.0.0.1', 'localhost'].includes(location.hostname) ? await fetch('/api/review').then(r => (r.ok ? r.json() : null)).catch(() => null) : null;
if (review?.length) {
  onDisk = true;
  const load = async path => { const r = await fetch(path); if (!r.ok) throw new Error('This screenshot is no longer on disk.'); return toCanvas(await r.blob()); };
  await openFrames(review.map(({ accepted, ...frame }, id) => ({ ...frame, id, verdict: accepted ? 'accepted' : undefined, load: () => Promise.all([frame.status === 'new' ? null : load(`/api/frames/${id}/before`), frame.status === 'removed' ? null : load(`/api/frames/${id}/after`)]) })), 'Baselines on this computer', true);
} else await openFrames(samples.map(s => ({ ...s })), 'Sample screenshots', true);
