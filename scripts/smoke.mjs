// End-to-end check: the studio in Chromium, Firefox and WebKit, then a real Playwright failure reviewed and accepted.
// FRAMELEDGER_CHANNEL=msedge or chrome uses an installed browser instead of Playwright's Chromium.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, firefox, webkit } from '@playwright/test';
import { createApp } from '../server.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const channel = process.env.FRAMELEDGER_CHANNEL;
const cli = join(root, 'cli.mjs');
const fixture = await mkdtemp(join(root, '.smoke-')); // Inside the repo so it resolves @playwright/test.
const many = await mkdtemp(join(root, '.smoke-')); // Playwright runs every spec below a project, so this one lives beside it.
const server = createApp();
await new Promise(done => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
context.setDefaultTimeout(10_000);
const node = (args, cwd = root) => new Promise(done => execFile(process.execPath, args, { cwd }, (error, stdout, stderr) => done({ status: error ? error.code : 0, output: stdout + stderr })));
const reviews = [];

/** WCAG A and AA rules that a machine can check, in both themes. */
async function accessible(page) {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(violations.map(v => `${colorScheme} ${v.id}: ${v.nodes.map(n => n.target).join(', ')}`), []);
  }
}

async function studioIn(type) {
  const other = await type.launch();
  try {
    const context = await other.newContext({ viewport: { width: 1280, height: 800 } });
    context.setDefaultTimeout(15_000);
    await studio(context);
  } catch (error) { throw new Error(`${type.name()}: ${error.stack}`); }
  finally { await other.close(); }
}

async function studio(context) {
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  await page.goto(url);
  const entries = page.locator('#entries button');
  await entries.nth(2).waitFor();
  assert.match(await entries.nth(0).innerText(), /64 rows added/);
  await accessible(page);

  await page.keyboard.press('j');
  await page.getByText('48 rows removed').waitFor();
  await page.keyboard.press('a');
  await page.locator('#stamp', { hasText: 'Accepted' }).waitFor();
  assert.match(page.url(), /#ferry-timetable\.png$/);
  await page.keyboard.press('Enter'); // The focus is on "Next screenshot".
  await page.getByText('88 rows added').waitFor();
  await page.keyboard.press('r');
  await page.keyboard.press('Enter');
  // Three pages of the shop got the same notice. The checkout got it too, but its button also changed, so it stays apart.
  await page.getByText('4 different changes in 6 files').waitFor();
  await page.getByRole('button', { name: 'Same change in 3 screenshots', expanded: true }).waitFor();
  await page.getByRole('checkbox', { name: 'All 3 with this change' }).waitFor();
  await page.keyboard.press('g');
  await page.getByRole('button', { name: 'Accept all 3' }).waitFor();
  await page.keyboard.press('a');
  await page.getByText('Change accepted in 3 screenshots.').waitFor();
  await page.getByRole('checkbox', { name: 'Undo in all 3 with this change' }).check();
  await page.getByRole('button', { name: 'Undo decision' }).click();
  await page.getByText('2 of 6 decided').waitFor();
  // The list can be narrowed, and the keys walk what is listed.
  await page.keyboard.press('/');
  await page.keyboard.type('png us');
  assert.equal(await page.locator('#frames [data-name]').count(), 2, 'the match and the open screenshot');
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Show' }).selectOption('rejected');
  assert.equal(await page.locator('#frames [data-name]').count(), 2);
  await page.getByRole('combobox', { name: 'Show' }).selectOption('all');
  await page.locator('#stage').focus();
  // Every decision of the session can be taken back, not only the last one.
  await page.getByRole('button', { name: 'History' }).click();
  assert.equal(await page.locator('#history li').count(), 2);
  await page.getByRole('button', { name: 'Undo: accepted ferry-timetable.png' }).click();
  await page.getByText('1 of 6 decided').waitFor();
  await page.locator('#history button').first().click();
  await page.getByText('88 rows added').waitFor();
  await page.keyboard.press('k');
  await page.getByText('48 rows removed').waitFor();
  await page.keyboard.press('a');
  await page.getByText('2 of 6 decided').waitFor();
  await page.keyboard.press('j');
  await page.getByText('88 rows added').waitFor();
  await page.keyboard.press('j');
  await page.getByRole('checkbox', { name: 'All 3 with this change' }).waitFor();
  await page.keyboard.press('j');
  await page.getByRole('button', { name: 'Reject', exact: true }).click(); // A decision of its own is kept when the others are accepted.
  await page.getByText('3 of 6 decided').waitFor();
  await page.keyboard.press('k');
  await page.getByRole('checkbox', { name: 'All 2 with this change' }).check();
  await page.getByRole('button', { name: 'Accept all 2' }).click();
  await page.keyboard.press('Enter');
  await page.getByText('#2456c7 became #0b6e4f').waitFor();
  assert.equal(await page.getByRole('checkbox', { name: /with this change/ }).count(), 0);
  await page.keyboard.press('a');
  await page.getByText('All 6 decided: 4 accepted, 2 rejected.').waitFor();
  await page.goto(`${url}/#usage.png`);
  await page.reload();
  await page.getByText('88 rows added').waitFor();
  await page.keyboard.press('k');
  await page.getByText('48 rows removed').waitFor();
  await page.keyboard.press('k');
  await page.getByText('64 rows added').waitFor();

  await page.keyboard.press('n');
  await page.getByText('1 of 3', { exact: true }).waitFor();
  await entries.nth(0).hover();
  await page.locator('.links [data-entry="0"].hint').first().waitFor();
  await page.locator('.links .patch[data-entry="2"]').first().hover();
  await page.locator('#entries button[data-entry="2"].hint').waitFor();
  await entries.nth(2).click();
  assert.equal(await page.locator('.detail canvas').count(), 2);
  await page.getByRole('button', { name: 'Always ignore this area' }).click();
  await page.locator('#ignored li').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('#entries > li').length === 2);
  await page.reload();
  await page.locator('#ignored li').waitFor();
  await page.getByRole('button', { name: /^Stop ignoring/ }).click();
  await entries.nth(2).waitFor();
  await page.keyboard.press('i');
  const after = await page.locator('.aligned canvas').nth(1).boundingBox();
  await page.mouse.move(after.x + 10, after.y + 200);
  await page.mouse.down();
  await page.mouse.move(after.x + 60, after.y + 220);
  await page.mouse.up();
  await page.getByRole('button', { name: /^Stop ignoring/ }).click();
  await page.locator('#ignoredPanel').waitFor({ state: 'hidden' });

  // Zoom goes both ways, keeps the difference in sight and comes back to fit.
  const width = async () => (await page.locator('.aligned canvas').first().boundingBox()).width;
  const fitted = await width();
  assert.ok(fitted <= 880, 'fitting never enlarges');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  assert.ok(await width() > fitted);
  await page.keyboard.press('0');
  assert.ok(Math.abs(await width() - fitted) < 1);
  await page.locator('#zoom').click();
  assert.equal(Math.round(await width()), 880);
  await entries.nth(2).click();
  await page.waitForFunction(() => { const [patch, stage] = [document.querySelectorAll('.patch.on')[1], document.querySelector('#stage')].map(e => e.getBoundingClientRect()); return patch.right > stage.left && patch.left < stage.right && patch.bottom > stage.top && patch.top < stage.bottom; });
  await page.locator('#zoom').click();
  await page.keyboard.press('[');
  await page.locator('#list').waitFor({ state: 'hidden' });
  await page.keyboard.press('[');
  await page.locator('#list').waitFor();
  await page.keyboard.press('?');
  await page.getByRole('heading', { name: 'Keyboard shortcuts' }).waitFor();
  await accessible(page);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Wipe' }).click();
  await page.getByRole('slider', { name: /divider/ }).press('ArrowRight');
  await page.getByRole('button', { name: 'Marks' }).click();
  await page.getByLabel('Follow moved rows').uncheck();
  await entries.nth(2).click();
  await page.locator('.spotlight').waitFor();

  await page.getByRole('button', { name: 'Export' }).click();
  const everything = page.waitForEvent('download');
  await page.getByRole('button', { name: 'HTML report of every screenshot' }).click();
  await report(context, await (await everything).path());

  for (const name of ['HTML report', 'Marked image (PNG)']) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export' }).click();
    await page.getByRole('button', { name, exact: true }).click();
    assert.match((await download).suggestedFilename(), /^checkout-/);
  }
  await page.getByRole('button', { name: 'Saved' }).click();
  await page.getByRole('button', { name: 'Save this comparison' }).click();
  await page.locator('#saved button').first().click();
  await page.locator('#source', { hasText: 'Saved comparison' }).waitFor();
  await page.getByText('64 rows added').waitFor();

  // Two files dropped on the page itself, in the wrong order.
  await page.evaluate(async () => {
    const image = shade => new Promise(done => { const c = document.createElement('canvas'); c.width = c.height = 40; const g = c.getContext('2d'); g.fillStyle = shade; g.fillRect(0, 0, 40, 40); c.toBlob(done); });
    const dataTransfer = new DataTransfer();
    for (const [name, shade] of [['shot-10.png', 'red'], ['shot-9.png', 'blue']]) dataTransfer.items.add(new File([await image(shade)], name, { type: 'image/png' }));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  });
  assert.equal(await page.locator('#beforeName').innerText(), 'shot-9.png');
  await page.getByRole('button', { name: 'Swap sides' }).click();
  assert.equal(await page.locator('#beforeName').innerText(), 'shot-10.png');
  await page.getByRole('button', { name: 'Compare' }).click();
  await page.getByText('#ff0000 became #0000ff').waitFor();
  assert.doesNotMatch(page.url(), /#/, 'the address does not promise files only this page has');

  // A change too small for the tolerance is mentioned, and one click shows it.
  await page.evaluate(async () => {
    const image = shade => new Promise(done => { const c = document.createElement('canvas'); c.width = c.height = 40; const g = c.getContext('2d'); g.fillStyle = shade; g.fillRect(0, 0, 40, 40); c.toBlob(done); });
    const dataTransfer = new DataTransfer();
    for (const [name, shade] of [['home-actual.png', '#696969'], ['home-expected.png', '#646464']]) dataTransfer.items.add(new File([await image(shade)], name, { type: 'image/png' }));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  });
  await page.getByRole('button', { name: 'Compare' }).click();
  await page.getByText('1,600 pixels differ by up to 5').waitFor();
  await page.getByRole('button', { name: 'Set the tolerance to 0 to see them' }).click();
  await page.getByText('#646464 became #696969').waitFor();

  await page.getByRole('button', { name: 'Open images' }).click();
  await page.locator('#beforeFile').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await page.locator('#afterFile').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await page.getByRole('button', { name: 'Compare' }).click();
  await page.getByText('broken.png is not a readable image').waitFor();

  await page.setViewportSize({ width: 360, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360, 'no sideways scrolling on a phone');
  assert.deepEqual(problems, []);
  await page.close();
}

/** The downloaded file on its own: no server, no network. */
async function report(context, path) {
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('request', request => { if (!/^(file|data|blob):/.test(request.url())) problems.push(request.url()); });
  const file = join(fixture, `every-${context.browser().browserType().name()}.html`);
  await writeFile(file, await readFile(path)); // Downloads have no extension.
  await page.goto(pathToFileURL(file).href);
  await page.getByText('64 rows added').waitFor();
  assert.equal(await page.locator('#frames button').count(), 4, 'three screenshots and one closed group');
  await page.getByRole('button', { name: 'Same change in 3 screenshots' }).click();
  assert.equal(await page.locator('#frames button').count(), 7);
  await page.keyboard.press('k');
  await page.keyboard.press('k');
  await page.keyboard.press('k');
  assert.equal(await page.locator('.aligned canvas').count(), 2);
  await page.keyboard.press('n');
  await page.getByText('1 of 3', { exact: true }).waitFor();
  await page.keyboard.press('3');
  await page.locator('.marks canvas').nth(1).waitFor();
  // By name: an area ignored earlier can have put the group beside the checkout.
  await page.locator('#frames [data-name="ferry-timetable.png"] button').click();
  await page.getByText('48 rows removed').waitFor();
  await page.reload();
  await page.getByText('48 rows removed').waitFor(); // The address remembers the screenshot.
  await accessible(page);
  await page.setViewportSize({ width: 360, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.deepEqual(problems, []);
  await page.close();
}

async function openReview(cwd) {
  const review = spawn(process.execPath, [cli, 'review'], { cwd });
  reviews.push(review);
  const address = await new Promise((done, fail) => {
    review.stdout.on('data', chunk => { const match = String(chunk).match(/http:\S+/); if (match) done(match[0]); });
    review.on('exit', () => fail(new Error('review exited early')));
  });
  const page = await context.newPage();
  await page.goto(address);
  return page;
}

/** One notice on four pages with WebP baselines. One page changed in another way too, so accepting the notice must leave it failing. */
async function manyPages() {
  const folder = many;
  const body = (name, notice, button) => `data:text/html,${encodeURIComponent(`<body style="margin:0;font:16px sans-serif"><h1>Shop</h1>${notice}<h2>${name}</h2><p>About ${name}</p><button style="background:${button}">Buy</button>`)}`;
  const write = (notice, button) => writeFile(join(folder, 'many.spec.js'), `import { test, expect } from '@playwright/test';
for (const [name, url] of ${JSON.stringify(['Bikes', 'Helmets', 'Lights', 'Locks'].map(name => [name, body(name, notice, name === 'Lights' ? button : 'white')]))})
  test(name, async ({ page }) => { await page.goto(url); await expect(page).toHaveScreenshot(\`\${name}.webp\`, { fullPage: true }); });`);
  const runTests = () => node([join(root, 'node_modules/@playwright/test/cli.js'), 'test'], folder);
  await writeFile(join(folder, 'package.json'), '{"type":"module"}');
  await writeFile(join(folder, 'playwright.config.js'), `export default { reporter: 'line', use: { channel: ${JSON.stringify(channel)}, viewport: { width: 600, height: 300 } } };`);
  await write('', 'white');
  await runTests();
  await write('<p style="background:gold;padding:20px">Shipping is delayed</p>', 'tomato');
  assert.match((await runTests()).output, /4 failed/);
  const page = await openReview(folder);
  await page.getByText('2 different changes in 4 files').waitFor();
  await page.getByRole('checkbox', { name: 'All 3 with this change' }).check();
  await page.getByRole('button', { name: 'Accept all 3 and update baselines' }).click();
  await page.getByText('3 baseline files updated.').waitFor();
  const { output } = await runTests();
  assert.match(output, /1 failed/);
  assert.match(output, /3 passed/);
  assert.match(output, /Lights/);
}

async function playwrightProject() {
  const html = extra => `data:text/html,${encodeURIComponent(`<body style="margin:0;font:16px sans-serif"><h1>Orders</h1>${extra}<p>First order</p><p>Second order</p><button>Pay</button>`)}`;
  const writeSpec = extra => writeFile(join(fixture, 'orders.spec.js'), `import { test, expect } from '@playwright/test';
test('orders', async ({ page }) => { await page.goto(${JSON.stringify(html(extra))}); await expect(page).toHaveScreenshot('orders.png', { fullPage: true }); });`);
  const runTests = (...args) => node([join(root, 'node_modules/@playwright/test/cli.js'), 'test', ...args], fixture);
  await writeFile(join(fixture, 'package.json'), '{"type":"module"}');
  await writeFile(join(fixture, 'playwright.config.js'), `export default { reporter: 'line', use: { channel: ${JSON.stringify(channel)}, viewport: { width: 600, height: 300 } } };`);
  await writeSpec('');
  await runTests();
  const first = await node([cli, 'report', '--out', 'first.html'], fixture);
  assert.match(first.output, /orders-1?-?.*\.png: new screenshot/, 'the run that writes the baseline');
  assert.equal((await runTests()).status, 0, 'the fresh baseline passes');
  await writeSpec('<p style="background:gold;padding:20px">Shipping is delayed</p>');
  assert.notEqual((await runTests()).status, 0, 'the changed page fails');

  const page = await openReview(fixture);
  await page.getByText(/rows added/).waitFor();
  await page.getByRole('button', { name: 'Accept and update baseline' }).click();
  await page.getByText('Baseline file updated.').waitFor();
  assert.equal((await runTests()).status, 0, 'Playwright passes with the accepted baseline');
  await page.getByRole('button', { name: 'Undo decision' }).click();
  await page.getByText('Baseline file updated.').waitFor({ state: 'hidden' });
  assert.notEqual((await runTests()).status, 0, 'undo restores the old baseline');

  await page.keyboard.press('i');
  const before = await page.locator('.aligned canvas').first().boundingBox();
  await page.mouse.move(before.x + 5, before.y + 5);
  await page.mouse.down();
  await page.mouse.move(before.x + 80, before.y + 25);
  await page.mouse.up();
  await page.locator('#ignored li').waitFor();
  const { ignore } = JSON.parse(await readFile(join(fixture, 'frameledger.json'), 'utf8'));
  assert.match(Object.keys(ignore)[0], /orders.*\.png$/);
}

async function urlCommands() {
  const [baseline, report] = [join(fixture, 'baseline.png'), join(fixture, 'report.html')];
  for (const args of [['capture', url, baseline], ['compare', url, baseline, report]]) {
    const { status, output } = await node([cli, ...args]);
    assert.equal(status, 0, output);
  }
  assert.match(await readFile(report, 'utf8'), /rows changed/);
}

try {
  await Promise.all([studio(context), playwrightProject(), manyPages(), urlCommands()]);
  await Promise.all([studioIn(firefox), studioIn(webkit)]);
  console.log('Studio in three browsers, accessibility, Playwright review with accept and undo, one decision for the same change in WebP baselines, and URL commands passed.');
} catch (error) {
  console.error(error); // Before the cleanup, which can fail while a sibling check still runs.
  process.exitCode = 1;
} finally {
  for (const review of reviews) review.kill();
  await browser.close();
  server.close();
  for (const folder of [fixture, many]) await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
