const escapeHtml = s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function buildReport({title='FrameLedger comparison', before, after, heatmap, percent, changed, width, height, threshold}) {
  const image=(src,label)=>'<figure><figcaption>'+label+'</figcaption><img alt="'+label+'" src="'+escapeHtml(src)+'"></figure>';
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(title)+'</title>'+
    '<style>body{font:16px system-ui;background:#101724;color:#edf3fc;margin:0;padding:24px}main{max-width:1200px;margin:auto}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}figure{margin:0;background:#192334;padding:12px;border-radius:12px}img{width:100%;height:auto}figcaption{padding:8px}p{color:#b5c4d7}</style>'+
    '<main><h1>'+escapeHtml(title)+'</h1><p>'+Number(percent).toFixed(2)+'% changed · '+Number(changed)+' pixels · '+Number(width)+' × '+Number(height)+' · tolerance '+Number(threshold)+'</p><section>'+
    image(before,'Baseline')+image(after,'Revision')+image(heatmap,'Difference heatmap')+'</section></main></html>';
}
