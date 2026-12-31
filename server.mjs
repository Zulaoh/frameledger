import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve } from 'node:path';
import { loadConfig, regionsFor, saveRegions } from './config.mjs';
import { imageType } from './diff-files.mjs';
import { acceptFrame, undoFrame } from './review.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const files = new Set(['index.html', 'styles.css', 'favicon.svg', 'app.mjs', 'stage.mjs', 'samples.mjs', 'worker.mjs',
  'viewer.mjs', 'session.mjs', 'compare.mjs', 'align.mjs', 'report.mjs', 'report-page.mjs', 'history.mjs']);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

async function readJson(req) {
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 100_000) throw new Error('Too much data.'); }
  return JSON.parse(body);
}

/** Serves the studio. With `frames`, it also serves those screenshots and can write their baselines and ignored areas. */
export function createApp(frames = null, configPath = undefined) {
  return createServer(async (req, res) => {
    const send = (status, body = '', type = 'text/plain; charset=utf-8') => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    // Other names resolving to this address (DNS rebinding) must not reach files on this machine.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return send(403, 'Forbidden host');
    const path = new URL(req.url, 'http://localhost').pathname;
    try {
      if (path === '/api/review') {
        const config = frames ? await loadConfig(configPath) : {};
        return send(200, JSON.stringify(frames && frames.map(({ name, status, target, reason, accepted }) => ({ name, status, writable: Boolean(target), reason, accepted: Boolean(accepted), ignore: regionsFor(config, name) }))), 'application/json');
      }
      const [, id, action] = path.match(/^\/api\/frames\/(\d+)\/(before|after|accept|undo|ignore)$/) ?? [];
      if (action) {
        const frame = frames?.[id];
        if (!frame) return send(404, 'Unknown frame');
        if (action === 'before' || action === 'after') {
          if (!frame[action]) return send(404, 'This screenshot has only one side');
          if (!['GET', 'HEAD'].includes(req.method)) return send(405);
          const bytes = action === 'before' && frame.accepted ? frame.original : await readFile(frame[action]);
          return send(200, bytes, imageType(bytes));
        }
        // A custom header cannot be sent cross-origin without a preflight, which this server never grants.
        if (req.method !== 'POST' || req.headers['x-frameledger'] !== '1') return send(405);
        try {
          if (action === 'ignore') await saveRegions(frame.name, await readJson(req), configPath);
          else await (action === 'accept' ? acceptFrame : undoFrame)(frame);
        } catch (error) { return send(409, error.message); }
        return send(204);
      }
      if (!['GET', 'HEAD'].includes(req.method)) return send(405);
      const name = path.slice(1) || 'index.html';
      if (!files.has(name)) return send(404, 'Not found');
      return send(200, await readFile(resolve(root, name)), types[extname(name)]);
    } catch { return send(500, 'Unable to load file'); }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  createApp().listen(port, '127.0.0.1', () => console.log(`FrameLedger: http://127.0.0.1:${port}`));
}
