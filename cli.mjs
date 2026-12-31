#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { STATUS, countChanges, describeEntry, describeNone, summarize } from './compare.mjs';
import { CONFIG, allRegions, loadConfig } from './config.mjs';
import { diffBuffers, reportFrames, reportOne } from './diff-files.mjs';
import { pairFolders, pairPlaywright } from './review.mjs';
import { createApp } from './server.mjs';

const USAGE = `FrameLedger: review screenshot changes like a text diff

  frameledger review [results]               Review failed Playwright screenshots (default: test-results)
  frameledger review <baseline> <current>    Review two folders with matching file names
  frameledger report [results] | <baseline> <current>
                                             Write the same list as one HTML file to share
  frameledger diff <before.png> <after.png>  Print what changed; exits 1 when images differ
  frameledger capture <url> <baseline.png>   Save a 1280 x 720 screenshot (needs Playwright)
  frameledger compare <url> <baseline.png> <report.html>
                                             Screenshot a page and compare it with a baseline

Options
  --tolerance <0-255>  Channel difference that still counts as equal (default 16)
  --ignore <x,y,w,h>   diff, compare: skip an area of the baseline; repeat for more
  --report <file>      diff: also write a standalone HTML report
  --out <file>         report: where to write it (default: frameledger-report.html)
  --json               diff: print machine-readable output
  --port <number>      review: port to listen on (default: any free port)
  --open               review: open the page in your browser

Ignored areas can also live in frameledger.json. See docs/PLAYWRIGHT.md.`;

class UsageError extends Error {}

/** Areas from the command line, plus those in frameledger.json for this baseline's path or file name. */
async function ignoredAreas(baseline, options) {
  const typed = (options.ignore ?? []).map(value => value.split(',').map(part => (part.trim() ? Number(part) : NaN)));
  const regions = allRegions(await loadConfig());
  const names = new Set([relative(process.cwd(), baseline).replaceAll('\\', '/'), basename(baseline)]);
  const saved = [...names].flatMap(regions);
  return [...typed, ...new Map(saved.map(region => [String(region), region])).values()];
}

function printLedger(title, result) {
  const size = ({ width, height }) => `${width} x ${height}`;
  console.log(`\n${title}   ${size(result.before)} -> ${size(result.after)}\n`);
  if (result.identical) return console.log(`  ${describeNone(result)}.\n`);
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

async function findFrames(name, args) {
  if (args.length > 2) throw new UsageError(`${name} takes one or two folders.`);
  const folders = args.length ? args : ['test-results'];
  for (const folder of folders) {
    if ((await stat(folder).catch(() => null))?.isDirectory()) continue;
    throw new Error(args.length ? `There is no folder called ${folder} here.`
      : 'There is no test-results folder here. Run your Playwright tests first, from the folder with package.json. If your config sets another outputDir, name it: frameledger review <folder>');
  }
  return args.length === 2 ? pairFolders(...args) : pairPlaywright(folders[0]);
}
const NOTHING = 'No failed screenshots found. Playwright leaves a -actual.png or -actual.webp file for each one, and clears them on the next run.';

/** Hand the address to the system. Failing to open a browser is no reason to stop: the address is printed too. */
function openBrowser(address) {
  const [command, ...args] = { win32: ['explorer.exe', address], darwin: ['open', address] }[process.platform] ?? ['xdg-open', address];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

const commands = {
  async review(args, options) {
    const frames = await findFrames('review', args);
    if (!frames.length) return console.log(args.length === 2 ? 'No screenshots in these folders.' : NOTHING);
    await loadConfig(); // Report a broken file now, not on the first screenshot.
    const server = createApp(frames, CONFIG);
    await new Promise((done, fail) => server.once('error', fail).listen(Number(options.port ?? 0), '127.0.0.1', done));
    const address = `http://127.0.0.1:${server.address().port}`;
    console.log(`Reviewing ${frames.length} screenshot${frames.length === 1 ? '' : 's'} at ${address}\nPress Ctrl+C when you are done.`);
    if (options.open) openBrowser(address);
  },
  async report(args, options, tolerance) {
    const frames = await findFrames('report', args);
    if (!frames.length) return console.log(args.length === 2 ? 'No screenshots in these folders.' : NOTHING);
    const config = await loadConfig();
    const out = options.out ?? 'frameledger-report.html';
    const compared = await reportFrames(out, `${frames.length} screenshot${frames.length === 1 ? '' : 's'}`, frames, tolerance, allRegions(config));
    for (const { name, result } of compared) console.log(`${name}: ${result.status ? STATUS[result.status].toLowerCase() : result.identical ? describeNone(result).replace(/^N/, 'n') : summarize(result)}`);
    if (countChanges(compared) < compared.length) console.log(`\n${compared.length} screenshots, ${countChanges(compared)} different changes.`);
    console.log(`\nReport: ${out}`);
  },
  async diff(args, options, tolerance) {
    if (args.length !== 2) throw new UsageError('diff needs two PNG or WebP files.');
    const [before, after] = await Promise.all(args.map(path => readFile(path)));
    const { result } = await diffBuffers(before, after, tolerance, await ignoredAreas(args[0], options));
    if (options.json) {
      const { flatMask, mask, runs, ...summary } = result;
      console.log(JSON.stringify(summary, null, 2));
    } else printLedger(basename(args[1]), result);
    if (options.report) await reportOne(options.report, basename(args[1]), before, after, result);
    process.exitCode = result.identical ? 0 : 1;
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
    const { result } = await diffBuffers(before, after, tolerance, await ignoredAreas(baseline, options));
    printLedger(url, result);
    await reportOne(report, url, before, after, result);
    console.log('Report:', report);
  },
};

try {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: {
      tolerance: { type: 'string', default: '16' }, report: { type: 'string' }, out: { type: 'string' }, json: { type: 'boolean' }, ignore: { type: 'string', multiple: true },
      port: { type: 'string' }, open: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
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
