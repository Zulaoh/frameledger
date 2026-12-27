// Compare PNG files and write the HTML report. Shared by the CLI and the GitHub Action.
import { writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { compareImages, paintMarks } from './compare.mjs';
import { buildReport } from './report.mjs';

export function diffBuffers(before, after, tolerance, ignore) {
  const [a, b] = [before, after].map(bytes => PNG.sync.read(bytes));
  return { b, result: compareImages(a, b, tolerance, ignore) };
}

const dataUrl = bytes => 'data:image/png;base64,' + Buffer.from(bytes).toString('base64');

export async function writeReport(path, title, before, after, { b, result }) {
  const marks = new PNG({ width: b.width, height: b.height });
  marks.data.set(paintMarks(b, result));
  await writeFile(path, buildReport({ title, result, before: dataUrl(before), after: dataUrl(after), marks: dataUrl(PNG.sync.write(marks)) }));
}
