import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';
const root = fileURLToPath(new URL('.', import.meta.url));
const files = new Set(['index.html','styles.css','app.mjs','compare.mjs','report.mjs','history.mjs']);
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8'};
export function createApp() {
  return createServer(async (req,res)=>{
    const name = new URL(req.url,'http://localhost').pathname.slice(1) || 'index.html';
    if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
    if (!files.has(name)) { res.writeHead(404); res.end('Not found'); return; }
    try {
      const data = await readFile(resolve(root,name));
      res.writeHead(200,{'Content-Type':types[extname(name)]});
      res.end(req.method==='HEAD'?undefined:data);
    } catch { res.writeHead(500); res.end('Unable to load file'); }
  });
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const port=Number(process.env.PORT || 4173);
  createApp().listen(port,'127.0.0.1',()=>console.log('FrameLedger: http://127.0.0.1:'+port));
}
