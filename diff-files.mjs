// Compare PNG and WebP files and write HTML reports. Shared by the CLI and the GitHub Action.
import { readFile, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import decodeWebp from '@jsquash/webp/decode';
import { changeKey, compareImages, gather } from './compare.mjs';
import { buildReport, loadParts } from './report.mjs';

const isWebp = bytes => bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
export const imageType = bytes => (isWebp(bytes) ? 'image/webp' : 'image/png');
const decode = bytes => (isWebp(bytes) ? decodeWebp(Uint8Array.from(bytes).buffer) : PNG.sync.read(bytes));

/** The comparison, and the key that screenshots with the same change share. */
export async function diffBuffers(before, after, tolerance, ignore) {
  const [a, b] = await Promise.all([before, after].map(decode));
  const result = compareImages(a, b, tolerance, ignore);
  return { result, alike: changeKey(a, b, result) };
}

const dataUrl = bytes => `data:${imageType(bytes)};base64,${Buffer.from(bytes).toString('base64')}`;

/** Compare every pair and write them all to one file. Only the numbers are returned: the masks of many tall pages would not fit in memory. */
export async function reportFrames(path, title, frames, tolerance, regions) {
  const compared = [];
  for (const { name, status, before, after } of frames) {
    const [a, b] = await Promise.all([before, after].map(file => file && readFile(file)));
    const ignore = regions(name);
    let [result, alike] = [{ status, entries: [], ignore: [] }];
    if (!status) {
      const diff = await diffBuffers(a, b, tolerance, ignore);
      const { mask, flatMask, runs, ...numbers } = diff.result;
      [result, alike] = [numbers, diff.alike ?? undefined];
    }
    compared.push({ name, status, alike, count: status ? undefined : result.entries.length, tolerance, ignore, result, before: a ? dataUrl(a) : undefined, after: b ? dataUrl(b) : undefined });
  }
  const sorted = gather(compared);
  await writeReport(path, title, sorted);
  return sorted.map(({ name, alike, result }) => ({ name, alike, result }));
}

export async function writeReport(path, title, frames) {
  await writeFile(path, buildReport({ title, frames, parts: await loadParts(name => readFile(new URL(name, import.meta.url), 'utf8')) }));
}
export const reportOne = (path, name, before, after, result) =>
  writeReport(path, name, [{ name, count: result.entries.length, tolerance: result.tolerance, ignore: result.ignore, result, before: dataUrl(before), after: dataUrl(after) }]);
