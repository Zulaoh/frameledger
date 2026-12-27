import { describeEntry, summarize } from './compare.mjs';

export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** A single HTML file with the images embedded, so it can be attached or archived anywhere. */
export function buildReport({ title, result, before, after, marks }) {
  const figure = (src, label) => `<figure><figcaption>${label}</figcaption><img alt="${label}" src="${escapeHtml(src)}"></figure>`;
  const rows = result.entries.map((e, i) =>
    `<tr><td>${i + 1}</td><td>${escapeHtml(e.kind)}</td><td>${Number(e.x)}, ${Number(e.at)}</td><td>${escapeHtml(describeEntry(e))}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark}body{font:15px/1.5 "Segoe UI",system-ui,sans-serif;background:light-dark(#f4f7f3,#101512);color:light-dark(#1f1c4a,#e3e9e2);margin:0;padding:32px}
main{max-width:1240px;margin:auto}h1{font-size:24px;margin:0}table{border-collapse:collapse;width:100%;margin:24px 0;font-variant-numeric:tabular-nums}
td,th{text-align:left;padding:6px 12px}tbody tr:nth-child(odd){background:light-dark(#e4ede2,#19211c)}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px}
figure{margin:0}figcaption{font-weight:600;margin-bottom:8px}img{width:100%;height:auto;outline:1px solid #8886}</style>
<main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(summarize(result))}. Tolerance ${Number(result.tolerance)}.</p>
<table><thead><tr><th>No.</th><th>Kind</th><th>x, y</th><th>Detail</th></tr></thead><tbody>${rows || '<tr><td colspan="4">No differences.</td></tr>'}</tbody></table>
<section>${figure(before, 'Before')}${figure(after, 'After')}${figure(marks, 'Marks')}</section></main></html>`;
}
