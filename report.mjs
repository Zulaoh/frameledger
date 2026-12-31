// One HTML file with the images and the viewer inside, so a comparison can be attached, archived or opened offline.
import { STATUS, describeEntry, summarize } from './compare.mjs';

export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MODULES = ['align.mjs', 'compare.mjs', 'stage.mjs', 'viewer.mjs', 'report-page.mjs']; // Each after the ones it imports.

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
  const rows = result.entries.map((e, i) =>
    `<tr><td>${i + 1}</td><td>${escapeHtml(e.kind)}</td><td>${Number(e.x)}, ${Number(e.at)}</td><td>${escapeHtml(describeEntry(e))}</td></tr>`).join('');
  return `${heading}<p>${escapeHtml(summarize(result))}.</p><table><tbody>${rows || '<tr><td>No differences.</td></tr>'}</tbody></table>`;
}

/**
 * @param {{title:string, parts:object, frames:{name:string, verdict?:string, status?:string, alike?:string, tolerance?:number, ignore?:number[][], before?:string, after?:string, result?:object}[]}} report
 * `before` and `after` are data URLs. `result` only feeds the plain list shown without scripts.
 */
export function buildReport({ title, parts, frames }) {
  const data = frames.map(({ name, verdict, status, alike, tolerance = 16, ignore = [], before, after }) => ({ name, verdict, status, alike, tolerance, ignore, before, after }));
  const chevron = path => `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="${path}"/></svg>`;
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
  <button type="button" id="theme" class="icon" aria-label="Switch between light and dark"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor"/></svg></button>
  <a class="icon" href="https://github.com/Zulaoh/frameledger">Source</a>
</header>
<noscript><div class="plain">${frames.map(table).join('')}</div></noscript>
<main>
  <aside aria-label="Ledger">
    <section class="frames" aria-labelledby="framesTitle"><h2 id="framesTitle">Screenshots <small id="frameCount"></small></h2><ol id="frames"></ol></section>
    <section class="entries" aria-labelledby="entriesTitle"><h2 id="entriesTitle">What changed</h2><p id="summary" aria-live="polite"></p><ol id="entries"></ol></section>
  </aside>
  <section id="desk" class="desk" aria-label="Comparison">
    <div class="tools">
      <div class="switch" role="group" aria-label="View">
        <button type="button" data-view="aligned" aria-pressed="true">Aligned</button>
        <button type="button" data-view="wipe" aria-pressed="false">Wipe</button>
        <button type="button" data-view="marks" aria-pressed="false">Marks</button>
      </div>
      <label id="followControl" hidden><input type="checkbox" id="follow" checked> Follow moved rows</label>
      <p id="note"></p>
      <div id="stepper" class="stepper" role="group" aria-label="Differences">
        <button type="button" id="previousEntry" aria-label="Previous difference" aria-keyshortcuts="p">${chevron('m5 12 5-5 5 5')}</button>
        <output id="entryCount"></output>
        <button type="button" id="nextEntry" aria-label="Next difference" aria-keyshortcuts="n">${chevron('m5 8 5 5 5-5')}</button>
      </div>
      <button type="button" id="zoom" aria-pressed="false">Actual size</button>
    </div>
    <div class="viewport">
      <div id="stage" class="stage" tabindex="0" role="region" aria-label="Screenshots"></div>
      <div id="overview" class="overview" aria-hidden="true"><i></i></div>
    </div>
    <p class="keys"><span><kbd>J</kbd> <kbd>K</kbd> screenshots</span> <span><kbd>N</kbd> <kbd>P</kbd> differences</span> <span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> views</span></p>
  </section>
</main>
<script type="application/json" id="data">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>
<script type="module">${parts.script}</script>
</body>
</html>
`;
}
