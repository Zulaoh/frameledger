import { describeEntry, summarize, toMarkdown } from './compare.mjs';
import { historyAction } from './history.mjs';
import { buildReport } from './report.mjs';
import { samples } from './samples.mjs';
import { markedCanvas, views } from './stage.mjs';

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

/* Loading and comparing */

const worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
const waiting = new Map();
worker.onmessage = ({ data: { id, result, error } }) => {
  const { resolve, reject } = waiting.get(id);
  waiting.delete(id);
  if (error) reject(new Error(error)); else resolve(result);
};
worker.onerror = () => { for (const { reject } of waiting.values()) reject(new Error('The comparison stopped unexpectedly.')); waiting.clear(); };

function compare(before, after, id) {
  const read = canvas => {
    const { width, height, data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return { width, height, data };
  };
  const [a, b] = [read(before), read(after)];
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, a, b, tolerance: Number($('tolerance').value) }, [a.data.buffer, b.data.buffer]);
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
  const frame = frames[index];
  const mine = ++ticket;
  const scroll = keepView ? $('stage').scrollTop : 0;
  $('desk').setAttribute('aria-busy', 'true');
  $('status').textContent = 'Aligning rows…';
  renderFrames();
  renderVerdict();
  try {
    const [before, after] = keepView && pair ? [pair.before, pair.after] : await frame.load();
    const result = await compare(before, after, mine);
    if (mine !== ticket) return;
    pair = { before, after, result };
    frame.result = result;
    renderEntries();
    renderStage();
    $('stage').scrollTop = scroll;
    $('status').textContent = result.tooTall ? 'These images are too tall to align, so rows are compared by position.' : '';
  } catch (error) {
    if (mine !== ticket) return;
    pair = null;
    $('entries').replaceChildren();
    $('summary').textContent = '';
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
  $('summary').replaceChildren();
  if (result.identical) { $('summary').textContent = 'No differences at this tolerance.'; $('entries').replaceChildren(); return; }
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
  [...$('entries').querySelectorAll('button')].forEach((button, n) => { if (n === i) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
  stageView.reveal(i);
}

function renderStage() {
  for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === view));
  $('followControl').hidden = view !== 'marks';
  if (!pair) return;
  for (const canvas of [pair.before, pair.after]) canvas.removeAttribute('style');
  stageView = views[view]($('stage'), { ...pair, onPick: pick, follow: $('follow').checked });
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

for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => { view = button.dataset.view; renderStage(); };
$('follow').onchange = () => stageView?.setFollow?.($('follow').checked);
$('zoom').onclick = () => {
  const actual = $('stage').classList.toggle('actual');
  $('zoom').setAttribute('aria-pressed', String(actual));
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
  const step = { j: 1, k: -1 }[event.key.toLowerCase()];
  if (step && frames[index + step]) show(index + step);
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
      openFrames([{ name, load: () => Promise.all([load(entry.before), load(entry.after)]) }], 'Saved comparison');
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
    await historyAction('save', { id: Date.now(), name: frames[index].name, before: pair.before.toDataURL(), after: pair.after.toDataURL(), threshold: pair.result.tolerance });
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
