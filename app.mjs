import { comparePixels } from './compare.mjs';
import { buildReport } from './report.mjs';
import { historyAction } from './history.mjs';
const $ = id=>document.getElementById(id);
const canvas=$('canvas'), ctx=canvas.getContext('2d');
let pair=[], mode='split', result=null;
function surface(w,h) {
  const c=document.createElement('canvas'); c.width=w; c.height=h; return c;
}
// Original illustrative dashboard used only for the labeled demo pair.
function demoImage(revised) {
  const c=surface(900,480), g=c.getContext('2d');
  const box=(x,y,w,h,color,r=10)=>{g.fillStyle=color;g.beginPath();g.roundRect(x,y,w,h,r);g.fill();};
  const label=(s,x,y,size,color)=>{g.fillStyle=color;g.font='600 '+size+'px system-ui';g.fillText(s,x,y);};
  box(0,0,900,480,'#eef2f7',0); box(0,0,175,480,'#18263b',0);
  box(17,19,32,32,'#71d6b7');label('Orbit',58,42,23,'#fff');
  ['Overview','Projects','Activity','Reports'].forEach((s,i)=>{
    if(!i)box(12,83,151,36,'#30435a');
    label(s,29,107+i*43,14,i?'#aebed3':'#a1f0d2');
  });
  label('Workspace overview',200,47,25,'#18263b');
  label('Performance summary / December',200,72,13,'#52647b');
  const values=revised?['$48,240','1,284','72%']:['$42,680','1,284','68%'];
  ['Revenue','Active projects','Completion'].forEach((s,i)=>{
    const x=200+i*229;box(x,94,214,90,'#fff');label(s,x+14,119,13,'#52647b');
    label(values[i],x+14,155,25,revised&&i===0?'#167d62':'#18263b');
  });
  box(200,203,672,251,'#fff');label(revised?'Revenue trend':'Revenue history',218,231,17,'#18263b');
  for(let i=0;i<4;i++) {g.fillStyle='#e1e7ee';g.fillRect(222,265+i*42,620,1);}
  const bars=revised?[44,73,60,100,83,122,108,145,132,159]:[44,62,60,89,83,112,108,132,120,140];
  bars.forEach((h,i)=>box(237+i*60,425-h,31,h,revised&&i===9?'#159a78':'#6f91c5',5));
  return c;
}
function pixels(c) {return c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data;}
function recompute() {
  result=null;
  if(pair.length!==2 || !pair[0] || !pair[1]) return;
  const [a,b]=pair;
  if(a.width!==b.width || a.height!==b.height) {
    $('status').textContent='Images must have identical dimensions. Choose another image.';
    $('percent').textContent=$('count').textContent=$('dimensions').textContent='—';
    canvas.width=1;canvas.height=1;['export','report','save'].forEach(id=>$(id).disabled=true);return;
  }
  result=comparePixels(pixels(a),pixels(b),Number($('threshold').value));
  $('percent').textContent=result.percent.toFixed(2)+'%';
  $('count').textContent=result.changed.toLocaleString();
  $('dimensions').textContent=a.width+' × '+a.height;
  $('status').textContent='Comparison ready · threshold '+$('threshold').value;
  ['export','report','save'].forEach(id=>$(id).disabled=false); draw();
}
function draw() {
  if(!result)return;
  const [a,b]=pair,w=a.width,h=a.height;
  canvas.width=mode==='side'?w*2:w;canvas.height=h;
  ctx.drawImage(a,0,0);
  if(mode==='side')ctx.drawImage(b,w,0);
  if(mode==='split') {
    const x=Math.round(w*Number($('split').value)/100);
    ctx.save();ctx.beginPath();ctx.rect(x,0,w-x,h);ctx.clip();ctx.drawImage(b,0,0);ctx.restore();
    ctx.fillStyle='#83e0c0';ctx.fillRect(Math.min(w-2,x),0,2,h);
  }
  if(mode==='heat') {
    ctx.drawImage(b,0,0);
    const overlay=surface(w,h), og=overlay.getContext('2d');
    og.putImageData(new ImageData(result.heatmap,w,h),0,0);ctx.drawImage(overlay,0,0);
  }
}
function restore() {
  pair=[demoImage(false),demoImage(true)];
  $('nameA').textContent='Demo · original';$('nameB').textContent='Demo · updated';
  $('fileA').value='';$('fileB').value='';recompute();
}
const revisions=[0,0];
async function load(file,index) {
  if(!file)return;
  const version=++revisions[index];
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)) {
    $('status').textContent='Choose a PNG, JPEG or WebP image.';return;
  }
  if(file.size>20*1024*1024) {$('status').textContent='Image exceeds the 20 MB limit.';return;}
  $('status').textContent='Loading image…';
  try {
    const bitmap=await createImageBitmap(file);
    if(version!==revisions[index]) {bitmap.close();return;}
    if(bitmap.width*bitmap.height>4000000) {bitmap.close();throw new Error('Use an image of up to 4 million pixels.');}
    const c=surface(bitmap.width,bitmap.height);c.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
    pair[index]=c;$(index?'nameB':'nameA').textContent=file.name;recompute();
  } catch(e) {if(version===revisions[index]) $('status').textContent=e.message||'Unable to read image.';}
}
['A','B'].forEach((letter,i)=>{
  $('file'+letter).onchange=e=>load(e.target.files[0],i);
  const drop=$('drop'+letter);
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag');};
  drop.ondragleave=()=>drop.classList.remove('drag');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');load(e.dataTransfer.files[0],i);};
});
document.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>{
  mode=button.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  $('splitControl').hidden=mode!=='split';draw();
});
$('threshold').oninput=()=>{$('thresholdValue').value=$('threshold').value;recompute();};
$('split').oninput=()=>{$('splitValue').value=$('split').value+'%';draw();};
$('demo').onclick=()=>{revisions[0]++;revisions[1]++;restore();};
$('theme').onclick=()=>{
  const light=document.documentElement.dataset.theme!=='light';
  document.documentElement.dataset.theme=light?'light':'dark';
  try {localStorage.setItem('frameledger-theme',light?'light':'dark');} catch {}
};
try {document.documentElement.dataset.theme=localStorage.getItem('frameledger-theme')||'dark';} catch {}
$('export').onclick=()=>{
  if(!result)return;
  canvas.toBlob(blob=>{
    if(!blob)return;
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download='frameledger-'+mode+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  },'image/png');
};
restore();
function imageData(c) {return c.toDataURL('image/png');}
function download(content,type,name) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function heatImage() {
  const c=surface(pair[0].width,pair[0].height);
  const g=c.getContext('2d');g.drawImage(pair[1],0,0);
  const overlay=surface(c.width,c.height);
  overlay.getContext('2d').putImageData(new ImageData(result.heatmap,c.width,c.height),0,0);
  g.drawImage(overlay,0,0);return imageData(c);
}
$('report').onclick=()=>{
  if(!result)return;
  try {
    const html=buildReport({before:imageData(pair[0]),after:imageData(pair[1]),heatmap:heatImage(),
      percent:result.percent,changed:result.changed,width:pair[0].width,height:pair[0].height,threshold:$('threshold').value});
    download(html,'text/html','frameledger-report.html');
  } catch {$('status').textContent='Unable to create report.';}
};
async function fromData(src) {
  const img=new Image();img.src=src;await img.decode();
  const c=surface(img.width,img.height);c.getContext('2d').drawImage(img,0,0);return c;
}
async function renderHistory() {
  const entries=await historyAction('list');
  const list=$('historyList');list.replaceChildren();
  if(!entries.length) {list.textContent='No saved comparisons yet.';return;}
  for(const entry of entries) {
    const row=document.createElement('div');row.className='history-row';
    const label=document.createElement('span');label.textContent=new Date(entry.id).toLocaleString()+' · '+entry.percent.toFixed(2)+'%';
    const open=document.createElement('button');open.textContent='Open';
    open.onclick=async()=>{
      try {
        const images=await Promise.all([fromData(entry.before),fromData(entry.after)]);
        revisions[0]++;revisions[1]++;pair=images;
        $('nameA').textContent='Saved baseline';$('nameB').textContent='Saved revision';
        $('threshold').value=entry.threshold;$('thresholdValue').value=entry.threshold;recompute();
      } catch {$('status').textContent='Unable to open saved session.';}
    };
    const remove=document.createElement('button');remove.textContent='Remove';
    remove.onclick=async()=>{try {await historyAction('delete',entry.id);await renderHistory();} catch {$('status').textContent='Unable to remove session.';}};
    row.append(label,open,remove);list.append(row);
  }
}
$('save').onclick=async()=>{
  if(!result)return;
  try {
    await historyAction('save',{id:Date.now(),before:imageData(pair[0]),after:imageData(pair[1]),
      threshold:Number($('threshold').value),percent:result.percent});
    await renderHistory();$('status').textContent='Comparison saved locally.';
  } catch {$('status').textContent='Unable to save. Browser storage may be full.';}
};
renderHistory().catch(()=>{$('historyList').textContent='Local history is unavailable in this browser.';});
