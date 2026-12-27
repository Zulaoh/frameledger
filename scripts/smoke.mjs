import { chromium } from 'playwright';
import { createApp } from '../server.mjs';
import { mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
const run=promisify(execFile), dir=await mkdtemp(join(tmpdir(),'frameledger-'));
const baseline=join(dir,'baseline.png'), report=join(dir,'report.html');
const server=createApp();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser=await chromium.launch();
  const page=await browser.newPage();
  await page.goto(url);
  await page.getByText('Comparison ready',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Heatmap'}).click();
  await page.getByRole('button',{name:'Save to history'}).click();
  await page.getByRole('button',{name:'Open',exact:true}).waitFor();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download HTML report'}).click();
  assert.equal((await download).suggestedFilename(),'frameledger-report.html');
  await run(process.execPath,['cli.mjs','capture',url,baseline]);
  await run(process.execPath,['cli.mjs','compare',url,baseline,report]);
  assert.match(await readFile(report,'utf8'),/Difference heatmap/);
  console.log('Browser history, HTML export and Playwright CLI passed.');
} finally {
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
  for(const file of [baseline,report])await unlink(file).catch(()=>{});
  await rmdir(dir);
}
