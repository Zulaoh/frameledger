import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { request } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { fileURLToPath } from 'node:url';
import { loadConfig, regionsFor, saveRegions } from '../config.mjs';
import { acceptFrame, pairFolders, pairPlaywright, undoFrame } from '../review.mjs';
import { createApp } from '../server.mjs';

const cli = new URL('../cli.mjs', import.meta.url);
const png = value => { const image = new PNG({ width: 20, height: 20 }); image.data.fill(255); image.data.fill(value, 0, 400); return PNG.sync.write(image); };
const [OLD, NEW] = [png(0), png(120)];

async function project(t, files) {
  const dir = await mkdtemp(join(tmpdir(), 'frameledger-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [name, bytes] of Object.entries(files)) {
    await mkdir(join(dir, name, '..'), { recursive: true });
    await writeFile(join(dir, name), bytes);
  }
  return dir;
}
const run = (...args) => new Promise(done => execFile(process.execPath, [cli.pathname.replace(/^\/([A-Z]:)/i, '$1'), ...args], (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr })));

test('Playwright results lead back to the baseline, once per retry', async t => {
  const dir = await project(t, {
    'tests/home.spec.ts-snapshots/home-chromium-linux.png': OLD,
    'test-results/home/home-expected.png': OLD, 'test-results/home/home-actual.png': NEW, 'test-results/home/home-diff.png': NEW,
    'test-results/home-retry1/home-expected.png': OLD, 'test-results/home-retry1/home-actual.png': NEW,
  });
  const { frames } = await pairPlaywright(join(dir, 'test-results'), dir);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].name, 'tests/home.spec.ts-snapshots/home-chromium-linux.png');
  await acceptFrame(frames[0]);
  assert.deepEqual(await readFile(frames[0].target), NEW);
  await undoFrame(frames[0]);
  assert.deepEqual(await readFile(frames[0].target), OLD);
});

test('ambiguous or stale baselines are never overwritten', async t => {
  const dir = await project(t, {
    's/home-chromium.png': OLD, 's/home-firefox.png': OLD,
    'test-results/x/home-expected.png': OLD, 'test-results/x/home-actual.png': NEW,
  });
  const { frames: [frame] } = await pairPlaywright(join(dir, 'test-results'), dir);
  assert.equal(frame.target, null);
  await assert.rejects(acceptFrame(frame), /2 baselines are identical/);
  const stale = { before: join(dir, 'test-results/x/home-expected.png'), after: join(dir, 'test-results/x/home-actual.png'), target: join(dir, 's/home-chromium.png') };
  await writeFile(stale.target, png(9));
  await assert.rejects(acceptFrame(stale), /baseline changed/);
});

test('folders pair by relative path and count the rest', async t => {
  const dir = await project(t, { 'a/x/1.png': OLD, 'a/2.png': OLD, 'b/x/1.png': NEW, 'b/3.png': NEW });
  const { frames, unmatched } = await pairFolders(join(dir, 'a'), join(dir, 'b'));
  assert.deepEqual(frames.map(f => f.name), ['x/1.png']);
  assert.equal(unmatched, 2);
});

test('the server writes only for its own page', async t => {
  const dir = await project(t, { 'a/1.png': OLD, 'b/1.png': NEW });
  const { frames } = await pairFolders(join(dir, 'a'), join(dir, 'b'));
  const server = createApp(frames);
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const { port } = server.address();
  const call = (path, method = 'GET', headers = {}) => new Promise((done, fail) => request({ port, host: '127.0.0.1', path, method, headers }, res => { res.resume(); done(res.statusCode); }).on('error', fail).end());
  assert.equal(await call('/'), 200);
  assert.equal(await call('/package.json'), 404);
  assert.equal(await call('/api/frames/9/before'), 404);
  assert.equal(await call('/', 'GET', { host: 'evil.example' }), 403);
  assert.equal(await call('/api/frames/0/accept', 'POST'), 405);
  assert.equal(await call('/api/frames/0/ignore', 'POST'), 405);
  assert.deepEqual(await readFile(frames[0].target), OLD);
  assert.equal(await call('/api/frames/0/accept', 'POST', { 'x-frameledger': '1' }), 204);
  assert.deepEqual(await readFile(frames[0].target), NEW);
});

test('diff prints the ledger, writes a report and sets the exit code', async t => {
  const dir = await project(t, { 'old.png': OLD, 'new.png': NEW });
  const [before, after, report] = ['old.png', 'new.png', 'report.html'].map(name => join(dir, name));
  const changed = await run('diff', before, after, '--report', report);
  assert.equal(changed.code, 1);
  assert.match(changed.stdout, /recoloured|recolored/);
  assert.match(await readFile(report, 'utf8'), /<table>/);
  assert.equal((await run('diff', before, before)).code, 0);
  assert.equal(JSON.parse((await run('diff', before, after, '--json')).stdout).identical, false);
  assert.equal((await run('nope')).code, 2);
  assert.equal((await run('diff', before, join(dir, 'missing.png'))).code, 2);
});

test('ignored areas come from the command line and frameledger.json', async t => {
  const dir = await project(t, { 'a/old.png': OLD, 'new.png': NEW, 'frameledger.json': '{"ignore":{"a/*.png":[[0,0,20,20]]}}' });
  const diff = (cwd, ...args) => new Promise(done => execFile(process.execPath, [fileURLToPath(cli), 'diff', join(dir, 'a/old.png'), join(dir, 'new.png'), ...args], { cwd }, (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr })));
  assert.equal((await diff(dir)).code, 0, 'the pattern matches the baseline path');
  assert.equal((await diff(tmpdir())).code, 1, 'no config there');
  assert.equal((await diff(tmpdir(), '--ignore', '0,0,20,5')).code, 0);
  const wrong = await diff(tmpdir(), '--ignore', '0,0,,5');
  assert.equal(wrong.code, 2);
  assert.match(wrong.stderr, /four whole numbers/);
  await writeFile(join(dir, 'frameledger.json'), '{"ignore":{"x":[[1]]}}');
  assert.match((await diff(dir)).stderr, /"x" needs a list/);
});

test('the studio edits one screenshot and keeps the rest of the config', async t => {
  const dir = await project(t, { 'frameledger.json': '{"note":"mine","ignore":{"*.png":[[1,1,2,2]]}}' });
  const path = join(dir, 'frameledger.json');
  await saveRegions('home.png', [[0, 0, 5, 5]], path);
  assert.deepEqual(regionsFor(await loadConfig(path), 'home.png'), { own: [[0, 0, 5, 5]], shared: [[1, 1, 2, 2]] });
  await assert.rejects(saveRegions('home.png', [['0']], path), /Invalid/);
  await saveRegions('home.png', [], path);
  assert.deepEqual(await loadConfig(path), { note: 'mine', ignore: { '*.png': [[1, 1, 2, 2]] } });
});
