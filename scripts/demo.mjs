// Record docs/ from the running studio: one GIF and three screenshots. Nothing here is drawn by hand.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import gifenc from 'gifenc';
import { PNG } from 'pngjs';
import { createApp } from '../server.mjs';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const docs = new URL('../docs/', import.meta.url);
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
  gif.finish();
  await writeFile(new URL('demo.gif', docs), gif.bytes());

  // The same sample pair as files, for trying the CLI.
  const examples = new URL('../examples/', import.meta.url);
  await mkdir(examples, { recursive: true });
  const pair = await page.evaluate(async () => (await (await import('./samples.mjs')).samples[0].load()).map(canvas => canvas.toDataURL().split(',')[1]));
  await writeFile(new URL('checkout-before.png', examples), Buffer.from(pair[0], 'base64'));
  await writeFile(new URL('checkout-after.png', examples), Buffer.from(pair[1], 'base64'));

  await page.keyboard.press('n');
  await page.setViewportSize({ width: 1360, height: 800 });
  await settle();
  await page.screenshot({ path: new URL('aligned-light.png', docs).pathname.replace(/^\/([A-Z]:)/i, '$1') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.keyboard.press('j');
  await page.getByText('88 rows added').waitFor();
  await settle();
  await page.screenshot({ path: new URL('aligned-dark.png', docs).pathname.replace(/^\/([A-Z]:)/i, '$1') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await settle();
  await page.screenshot({ path: new URL('phone.png', docs).pathname.replace(/^\/([A-Z]:)/i, '$1') });
  console.log('Recorded docs/demo.gif, aligned-light.png, aligned-dark.png and phone.png');
} finally {
  await browser.close();
  server.close();
}
