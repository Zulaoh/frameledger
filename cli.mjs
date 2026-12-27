#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { compareImages, describeEntry, paintMarks, summarize } from './compare.mjs';
import { buildReport } from './report.mjs';
import { pairFolders, pairPlaywright } from './review.mjs';
import { createApp } from './server.mjs';

const USAGE = `FrameLedger: review screenshot changes like a text diff

  frameledger review [results]               Review failed Playwright screenshots (default: test-results)
  frameledger review <baseline> <current>    Review two folders with matching file names
  frameledger diff <before.png> <after.png>  Print what changed; exits 1 when images differ
  frameledger capture <url> <baseline.png>   Save a 1280 x 720 screenshot (needs Playwright)
  frameledger compare <url> <baseline.png> <report.html>
                                             Screenshot a page and compare it with a baseline

Options
  --tolerance <0-255>  Channel difference that still counts as equal (default 16)
  --report <file>      diff: also write a standalone HTML report
  --json               diff: print machine-readable output
  --port <number>      review: port to listen on (default: any free port)`;

class UsageError extends Error {}

function diffBuffers(before, after, tolerance) {
  const [a, b] = [before, after].map(bytes => PNG.sync.read(bytes));
  return { b, result: compareImages(a, b, tolerance) };
}

const dataUrl = bytes => 'data:image/png;base64,' + Buffer.from(bytes).toString('base64');

async function writeReport(path, title, before, after, { b, result }) {
  const marks = new PNG({ width: b.width, height: b.height });
  marks.data.set(paintMarks(b, result));
  await writeFile(path, buildReport({ title, result, before: dataUrl(before), after: dataUrl(after), marks: dataUrl(PNG.sync.write(marks)) }));
}

function printLedger(title, result) {
  const size = ({ width, height }) => `${width} x ${height}`;
  console.log(`\n${title}   ${size(result.before)} -> ${size(result.after)}\n`);
  if (result.identical) return console.log('  No differences.\n');
  console.log('  No.  Kind       x, y         Detail');
  result.entries.forEach((e, i) => {
    console.log(`  ${String(i + 1).padStart(3)}  ${e.kind.padEnd(9)}  ${`${e.x}, ${e.at}`.padEnd(11)}  ${describeEntry(e)}`);
  });
  console.log(`\n  ${summarize(result)}\n`);
}

async function screenshot(url) {
  let chromium;
  try { ({ chromium } = await import('playwright')); }
  catch { throw new Error('This command needs Playwright: npm install playwright, then npx playwright install chromium'); }
  const browser = await chromium.launch({ channel: process.env.FRAMELEDGER_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    return await page.screenshot({ type: 'png', animations: 'disabled' });
  } finally { await browser.close(); }
}

const commands = {
  async review(args, options) {
    if (args.length > 2) throw new UsageError('review takes one or two folders.');
    const { frames, unmatched } = args.length === 2 ? await pairFolders(...args) : await pairPlaywright(args[0] ?? 'test-results');
    if (unmatched) console.log(`${unmatched} file(s) exist in only one folder and are not shown.`);
    if (!frames.length) return console.log('No screenshot pairs to review.');
    const server = createApp(frames);
    await new Promise((done, fail) => server.once('error', fail).listen(Number(options.port ?? 0), '127.0.0.1', done));
    console.log(`Reviewing ${frames.length} screenshot(s) at http://127.0.0.1:${server.address().port}\nPress Ctrl+C when you are done.`);
  },
  async diff(args, options, tolerance) {
    if (args.length !== 2) throw new UsageError('diff needs two PNG files.');
    const [before, after] = await Promise.all(args.map(path => readFile(path)));
    const compared = diffBuffers(before, after, tolerance);
    if (options.json) {
      const { flatMask, mask, runs, ...summary } = compared.result;
      console.log(JSON.stringify(summary, null, 2));
    } else printLedger(basename(args[1]), compared.result);
    if (options.report) await writeReport(options.report, basename(args[1]), before, after, compared);
    process.exitCode = compared.result.identical ? 0 : 1;
  },
  async capture(args) {
    if (args.length !== 2) throw new UsageError('capture needs a URL and an output file.');
    await writeFile(args[1], await screenshot(args[0]));
    console.log('Baseline saved:', args[1]);
  },
  async compare(args, options, tolerance) {
    if (args.length !== 3) throw new UsageError('compare needs a URL, a baseline and a report file.');
    const [url, baseline, report] = args;
    const before = await readFile(baseline);
    const after = await screenshot(url);
    const compared = diffBuffers(before, after, tolerance);
    printLedger(url, compared.result);
    await writeReport(report, url, before, after, compared);
    console.log('Report:', report);
  },
};

try {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: {
      tolerance: { type: 'string', default: '16' }, report: { type: 'string' }, json: { type: 'boolean' },
      port: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    } });
  } catch (error) { throw new UsageError(error.message); }
  const { positionals: [name, ...args], values } = parsed;
  if (values.help || !name) console.log(USAGE);
  else if (!Object.hasOwn(commands, name)) throw new UsageError(`Unknown command: ${name}`);
  else await commands[name](args, values, Number(values.tolerance));
} catch (error) {
  console.error(error instanceof UsageError ? `${error.message}\n\n${USAGE}` : error.message);
  process.exitCode = 2;
}
