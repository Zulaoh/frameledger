import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { createApp } from '../server.mjs';
const require=createRequire(import.meta.url);
const {GIFEncoder,quantize,applyPalette}=require('gifenc');
const {PNG}=require('pngjs');
const server=createApp();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1050,height:740},deviceScaleFactor:1});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByText('Comparison ready', {exact:false}).waitFor();
  const gif=GIFEncoder();
  for (const [mode,divider] of [['split',20],['split',50],['split',80],['side',50],['heat',50]]) {
    await page.locator('[data-mode="'+mode+'"]').click();
    if(mode==='split') await page.locator('#split').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},divider);
    const png=PNG.sync.read(await page.screenshot({type:'png',animations:'disabled'}));
    const palette=quantize(png.data,128);
    gif.writeFrame(applyPalette(png.data,palette),png.width,png.height,{palette,delay:900,repeat:0});
  }
  gif.finish();
  await mkdir(new URL('../docs/',import.meta.url),{recursive:true});
  await writeFile(new URL('../docs/demo.gif',import.meta.url),gif.bytes());
  console.log('Generated docs/demo.gif');
} finally {
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
