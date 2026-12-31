// Record docs/ from the running studio: one GIF, five screenshots and a report. Nothing here is drawn by hand.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import gifenc from 'gifenc';
import { PNG } from 'pngjs';
import { createApp } from '../server.mjs';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const docs = new URL('../docs/', import.meta.url);
const file = name => fileURLToPath(new URL(name, docs));
const server = createApp();
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ channel: process.env.FRAMELEDGER_CHANNEL });
try {
  await mkdir(docs, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, colorScheme: 'light' });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByText('64 rows added').waitFor();

  const gif = GIFEncoder();
  const frame = async delay => {
    const { data, width, height } = PNG.sync.read(await page.screenshot());
    const palette = quantize(data, 128);
    gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay });
  };
  const settle = () => page.waitForTimeout(700);

  // A plain pixel diff first, then the same pair with rows aligned.
  await page.keyboard.press('3');
  await page.locator('#follow').uncheck();
  await settle();
  await frame(1800);
  await page.locator('#follow').check();
  await settle();
  await frame(1800);
  await page.keyboard.press('1');
  await settle();
  await frame(1600);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('n'); await settle(); if (i !== 1) await frame(1400); }
  await page.keyboard.press('a');
  await settle();
  await frame(1300);
  await page.keyboard.press('j');
  await page.getByText('48 rows removed').waitFor();
  await settle();
  await frame(1600);
  // The arrival time changes on every run: ignore it.
  for (let i = 0; i < 5; i++) await page.keyboard.press('n');
  await settle();
  await frame(1500);
  await page.getByRole('button', { name: 'Always ignore this area' }).click();
  await settle();
  await frame(1900);
  // Three more pages have only the notice: one decision for all of them.
  await page.getByRole('button', { name: 'Same change in 3 screenshots' }).click();
  await page.getByRole('checkbox', { name: 'All 3 with this change' }).waitFor();
  await settle();
  await frame(1700);
  await page.keyboard.press('g');
  await settle();
  await frame(1400);
  await page.setViewportSize({ width: 1280, height: 720 });
  await settle();
  await page.screenshot({ path: file('same-change.png') });
  await page.setViewportSize({ width: 1120, height: 700 });
  await page.keyboard.press('a');
  await settle();
  await frame(2200);
  gif.finish();
  await writeFile(new URL('demo.gif', docs), gif.bytes());

  // The same sample pair as files, for trying the CLI.
  const examples = new URL('../examples/', import.meta.url);
  await mkdir(examples, { recursive: true });
  const pair = await page.evaluate(async () => (await (await import('./samples.mjs')).samples[0].load()).map(canvas => canvas.toDataURL().split(',')[1]));
  await writeFile(new URL('checkout-before.png', examples), Buffer.from(pair[0], 'base64'));
  await writeFile(new URL('checkout-after.png', examples), Buffer.from(pair[1], 'base64'));

  // The report linked from the README, exported the way anyone would.
  const reviewer = await browser.newPage({ colorScheme: 'light' });
  await reviewer.goto(page.url().split('#')[0]);
  await reviewer.getByText('4 different changes in 6 files').waitFor();
  await reviewer.getByRole('button', { name: 'Export' }).click();
  const download = reviewer.waitForEvent('download');
  await reviewer.getByRole('button', { name: 'HTML report of every screenshot' }).click();
  await (await download).saveAs(file('report.html'));
  await reviewer.close();

  await page.getByRole('button', { name: 'ferry-timetable.png' }).click();
  await page.getByText('48 rows removed').waitFor();
  await page.keyboard.press('n');
  await page.setViewportSize({ width: 1200, height: 630 });
  await settle();
  await page.screenshot({ path: file('social.png') });
  await page.setViewportSize({ width: 1360, height: 800 });
  await settle();
  await page.screenshot({ path: file('aligned-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.keyboard.press('j');
  await page.getByText('88 rows added').waitFor();
  await settle();
  await page.screenshot({ path: file('aligned-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await settle();
  await page.screenshot({ path: file('phone.png') });
  console.log('Recorded docs/demo.gif, same-change.png, aligned-light.png, aligned-dark.png, phone.png, social.png and report.html');
} finally {
  await browser.close();
  server.close();
}
