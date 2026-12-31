// One HTML file with the images and the viewer inside, so a comparison can be attached, archived or opened offline.
import { STATUS, describeEntry, describeNone, summarize } from './compare.mjs';

export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MODULES = ['align.mjs', 'compare.mjs', 'stage.mjs', 'session.mjs', 'viewer.mjs', 'report-page.mjs']; // Each after the ones it imports.

/** The viewer's own files as one script and one stylesheet. `read` returns the text of a file next to this one. */
export async function loadParts(read) {
  const [css, icon, ...modules] = await Promise.all(['styles.css', 'favicon.svg', ...MODULES].map(read));
  // One file has no imports, so the modules share one scope. A test runs the result, which would fail on a repeated name.
  const script = modules.map(text => text.replace(/^import .*;\r?$/gm, '').replace(/^export /gm, '')).join('\n');
  return { css, icon, script };
}

function table({ name, status, result }) {
  const heading = `<h2>${escapeHtml(name)}</h2>`;
  if (status) return `${heading}<p>${STATUS[status]}.</p>`;
  if (!result) return heading;
  if (result.identical) return `${heading}<p>${escapeHtml(describeNone(result))}.</p>`;
  const rows = result.entries.map((e, i) =>
    `<tr><td>${i + 1}</td><td>${escapeHtml(e.kind)}</td><td>${Number(e.x)}, ${Number(e.at)}</td><td>${escapeHtml(describeEntry(e))}</td></tr>`).join('');
  return `${heading}<p>${escapeHtml(summarize(result))}.</p><table><tbody>${rows}</tbody></table>`;
}

/**
 * @param {{title:string, parts:object, frames:{name:string, verdict?:string, status?:string, alike?:string, count?:number, tolerance?:number, ignore?:number[][], before?:string, after?:string, result?:object}[]}} report
 * `before` and `after` are data URLs. `result` only feeds the plain list shown without scripts.
 */
export function buildReport({ title, parts, frames }) {
  const data = frames.map(({ name, verdict, status, alike, count, tolerance = 16, ignore = [], before, after }) => ({ name, verdict, status, alike, count, tolerance, ignore, before, after }));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>${parts.css}</style>
</head>
<body>
<header class="bar">
  <h1>${parts.icon.replace('<svg', '<svg width="26" height="26" aria-hidden="true"')}FrameLedger</h1>
  <p id="source">${escapeHtml(title)}</p>
  <button type="button" id="theme" class="icon" aria-label="Switch between light and dark" title="Light or dark" data-icon="theme"></button>
  <a class="icon" href="https://github.com/Zulaoh/frameledger">Source</a>
</header>
<noscript><div class="plain">${frames.map(table).join('')}</div></noscript>
<main id="main">
  <aside id="list" class="list" aria-labelledby="framesTitle">
    <h2 id="framesTitle">Screenshots <small id="frameCount"></small></h2>
    <div id="finder" class="finder">
      <span data-icon="search"></span>
      <input id="find" type="search" placeholder="Find by name" aria-label="Find screenshots by name" aria-keyshortcuts="/" autocomplete="off" spellcheck="false">
      <select id="show" aria-label="Show"><option value="all">All</option><option value="open">Undecided</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option></select>
    </div>
    <ol id="frames"></ol>
    <p id="noFrames" class="none" hidden>No other screenshot matches.</p>
  </aside>
  <section id="desk" class="desk" aria-label="Comparison">
    <div class="tools">
      <button type="button" id="listToggle" class="icon panel" aria-label="Screenshot list" title="Screenshot list ([)" aria-pressed="true" aria-controls="list" data-icon="left"></button>
      <div class="switch" role="group" aria-label="View">
        <i id="thumb" aria-hidden="true"></i>
        <button type="button" data-view="aligned" aria-pressed="true">Aligned</button>
        <button type="button" data-view="wipe" aria-pressed="false">Wipe</button>
        <button type="button" data-view="marks" aria-pressed="false">Marks</button>
      </div>
      <label id="followControl" hidden><input type="checkbox" id="follow" checked> Follow moved rows</label>
      <p id="note"></p>
      <div class="cluster" role="group" aria-label="Zoom">
        <button type="button" id="zoomOut" aria-label="Zoom out" title="Zoom out (-)" data-icon="minus"></button>
        <button type="button" id="zoom" title="Fit or actual size (0)">Fit</button>
        <button type="button" id="zoomIn" aria-label="Zoom in" title="Zoom in (+)" data-icon="plus"></button>
      </div>
      <button type="button" id="detailToggle" class="icon panel" aria-label="Details" title="Details (])" aria-pressed="true" aria-controls="detail" data-icon="right"></button>
    </div>
    <div class="viewport">
      <div id="stage" class="stage" tabindex="0" role="region" aria-label="Screenshots"></div>
      <div id="overview" class="overview" aria-hidden="true"><i></i></div>
    </div>
    <p class="keys"><span><kbd>J</kbd> <kbd>K</kbd> screenshots</span> <span><kbd>N</kbd> <kbd>P</kbd> differences</span> <span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> views</span> <span><kbd>+</kbd> <kbd>-</kbd> <kbd>0</kbd> zoom</span></p>
  </section>
  <aside id="detail" class="details" aria-labelledby="entriesTitle">
    <div class="heading">
      <h2 id="entriesTitle">What changed</h2>
      <div id="stepper" class="cluster" role="group" aria-label="Differences">
        <button type="button" id="previousEntry" aria-label="Previous difference" title="Previous difference (P)" aria-keyshortcuts="p" data-icon="up"></button>
        <output id="entryCount"></output>
        <button type="button" id="nextEntry" aria-label="Next difference" title="Next difference (N)" aria-keyshortcuts="n" data-icon="down"></button>
      </div>
    </div>
    <div id="summary" aria-live="polite"></div>
    <ol id="entries"></ol>
  </aside>
</main>
<script type="application/json" id="data">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>
<script type="module">${parts.script}</script>
</body>
</html>
`;
}
