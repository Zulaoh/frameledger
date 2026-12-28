// Compare PNG files and write HTML reports. Shared by the CLI and the GitHub Action.
import { readFile, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { compareImages } from './compare.mjs';
import { buildReport, loadParts } from './report.mjs';

export function diffBuffers(before, after, tolerance, ignore) {
  const [a, b] = [before, after].map(bytes => PNG.sync.read(bytes));
  return compareImages(a, b, tolerance, ignore);
}

const dataUrl = bytes => 'data:image/png;base64,' + Buffer.from(bytes).toString('base64');

/** Compare every pair and write them all to one file. Only the numbers are returned: the masks of many tall pages would not fit in memory. */
export async function reportFrames(path, title, frames, tolerance, regions) {
  const compared = [];
  for (const { name, status, before, after } of frames) {
    const [a, b] = await Promise.all([before, after].map(file => file && readFile(file)));
    const ignore = regions(name);
    let result = { status, entries: [], ignore: [] };
    if (!status) { const { mask, flatMask, runs, ...numbers } = diffBuffers(a, b, tolerance, ignore); result = numbers; }
    compared.push({ name, status, tolerance, ignore, result, before: a ? dataUrl(a) : undefined, after: b ? dataUrl(b) : undefined });
  }
  await writeReport(path, title, compared);
  return compared.map(({ name, result }) => ({ name, result }));
}

export async function writeReport(path, title, frames) {
  await writeFile(path, buildReport({ title, frames, parts: await loadParts(name => readFile(new URL(name, import.meta.url), 'utf8')) }));
}
export const reportOne = (path, name, before, after, result) =>
  writeReport(path, name, [{ name, tolerance: result.tolerance, ignore: result.ignore, result, before: dataUrl(before), after: dataUrl(after) }]);
