// Time the engine on synthetic pages of growing height. Pass another compare.mjs to measure it on the same pages.
// npm run bench [path/to/other/compare.mjs]
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { compareImages } = await import(process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : '../compare.mjs');
const WIDTH = 1280;

/** Rows of text-like noise. Every 24-row line of text is followed by 16 blank rows, as on a real page. */
function page(height, { insertAt = Infinity, insert = 0, edit = -1 }) {
  const data = new Uint8ClampedArray(WIDTH * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    const source = y < insertAt ? y : y < insertAt + insert ? 1_000_000 + y : y - insert;
    if (source % 40 >= 24) continue;
    for (let x = 80; x < 1200; x++) {
      let noise = Math.imul((x >> 1) ^ Math.imul(source + 1, 0x9e3779b1), 0x85ebca6b);
      noise = Math.imul(noise ^ (noise >>> 13), 0xc2b2ae35) >>> 28;
      if (noise < 5) data.set(source === edit ? [200, 30, 30] : [40, 44, 52], (y * WIDTH + x) * 4);
    }
  }
  return { width: WIDTH, height, data };
}

console.log('Height   Time (median of 5)   Entries   Aligned');
for (const height of [1000, 3000, 7000, 12000, 15000]) {
  const a = page(height, {});
  const b = page(height + 64, { insertAt: 200, insert: 64, edit: height - 100 });
  const times = [];
  let result;
  for (let i = 0; i < 5; i++) { const start = performance.now(); result = compareImages(a, b); times.push(performance.now() - start); }
  console.log(`${String(height).padStart(6)}   ${`${times.sort((p, q) => p - q)[2].toFixed(0)} ms`.padStart(18)}   ${String(result.entries.length).padStart(7)}   ${result.tooTall ? 'no, too tall' : 'yes'}`);
}
