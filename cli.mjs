import { readFile, writeFile } from 'node:fs/promises';
import { comparePixels } from './compare.mjs';
import { buildReport } from './report.mjs';
const [command,url,baseline,output]=process.argv.slice(2);
if (!['capture','compare'].includes(command) || !url || !baseline || (command==='compare'&&!output)) {
  console.error('Usage: node cli.mjs capture <url> <baseline.png> | compare <url> <baseline.png> <report.html>');
  process.exit(2);
}
let browser;
try {
  const {chromium}=await import('playwright');
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  await page.goto(url,{waitUntil:'load',timeout:30000});
  const screenshot=await page.screenshot({type:'png',animations:'disabled'});
  if(command==='capture') {
    await writeFile(baseline,screenshot);console.log('Baseline saved:',baseline);
  } else {
    const before=await readFile(baseline);
    const inspector=await browser.newPage();
    await inspector.addScriptTag({content:'window.comparePixels = '+comparePixels.toString()});
    const result=await inspector.evaluate(async({a,b})=>{
      async function decode(base64) {
        const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode();
        const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
        c.getContext('2d').drawImage(img,0,0);return c;
      }
      const x=await decode(a),y=await decode(b);
      if(x.width!==y.width||x.height!==y.height)throw new Error('Screenshot dimensions differ.');
      const g=x.getContext('2d'), h=y.getContext('2d');
      const r=window.comparePixels(g.getImageData(0,0,x.width,x.height).data,h.getImageData(0,0,y.width,y.height).data,16);
      const overlay=document.createElement('canvas');overlay.width=x.width;overlay.height=x.height;
      overlay.getContext('2d').putImageData(new ImageData(r.heatmap,x.width,x.height),0,0);
      h.drawImage(overlay,0,0);
      return {percent:r.percent,changed:r.changed,width:x.width,height:x.height,heatmap:y.toDataURL()};
    },{a:before.toString('base64'),b:screenshot.toString('base64')});
    const html=buildReport({...result,threshold:16,before:'data:image/png;base64,'+before.toString('base64'),
      after:'data:image/png;base64,'+screenshot.toString('base64')});
    await writeFile(output,html);console.log(result.percent.toFixed(2)+'% changed. Report: '+output);
  }
} catch(e) {console.error(e.message);process.exitCode=1;}
finally {if(browser)await browser.close();}
