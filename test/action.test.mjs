import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { buildComment, publishComment } from '../action.mjs';

const script = fileURLToPath(new URL('../action.mjs', import.meta.url));
const png = value => { const image = new PNG({ width: 20, height: 20 }); image.data.fill(255); image.data.fill(value, 0, 400); return PNG.sync.write(image); };
const changed = (name, entries = 1) => ({ name, result: { identical: false, ignore: [], changedRows: 1, flatRows: 2, after: { height: 9 },
  entries: Array.from({ length: entries }, () => ({ kind: 'changed', x: 1, at: 2, w: 3, h: 4 })) } });

/** A stand-in for the two GitHub endpoints the action uses. */
async function github(t, { comments = [], status = 200 } = {}) {
  const calls = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push({ method: req.method, url: req.url, body: body && JSON.parse(body).body });
    res.writeHead(status);
    const page = Number(new URL(req.url, 'http://x').searchParams.get('page') ?? 1);
    res.end(JSON.stringify(req.method === 'GET' ? comments.slice((page - 1) * 100, page * 100) : {}));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return { api: `http://127.0.0.1:${server.address().port}`, calls };
}
const publish = (api, failed) => publishComment({ api, repo: 'o/r', number: 7, token: 't', marker: '<!-- m -->', body: 'text', failed });

test('names from a pull request cannot add markup or mentions', () => {
  const text = buildComment([changed('a</code><img src=x>\n# @team.png')]);
  assert.doesNotMatch(text, /<img|@team|\n# /);
});

test('long lists stay below the size GitHub accepts', () => {
  assert.match(buildComment([changed('a.png', 25)]), /\n5 more in the report\./);
  const text = buildComment(Array.from({ length: 300 }, (_, i) => changed(`${i}.png`, 20)));
  assert.ok(text.length < 65_000);
  assert.match(text, /\d+ more screenshots are in the report\.$/);
});

test('screenshots with the same change share one section', () => {
  const alike = name => ({ ...changed(name), alike: 'k' });
  const text = buildComment([alike('a.png'), alike('b@x.png'), changed('c.png')]);
  assert.match(text, /3 failed screenshots, 2 different changes/);
  assert.match(text, /same change in 1 more: <code>b&#64;x\.png<\/code>/);
  assert.equal(text.match(/<details/g).length, 2);
});

test('one comment is created, then updated, and never made for a passing run', async t => {
  const empty = await github(t);
  assert.equal(await publish(empty.api, false), 'skipped');
  assert.equal(await publish(empty.api, true), 'created');
  assert.deepEqual(empty.calls.at(-1), { method: 'POST', url: '/repos/o/r/issues/7/comments', body: '<!-- m -->\ntext' });

  const person = { id: 1, user: { type: 'User' }, body: '<!-- m -->' };
  const busy = await github(t, { comments: [...Array(100).fill(person), { id: 9, user: { type: 'Bot' }, body: '<!-- m -->\nold' }] });
  assert.equal(await publish(busy.api, false), 'updated');
  assert.equal(busy.calls.at(-1).url, '/repos/o/r/issues/comments/9');
});

test('both steps run as the workflow runs them', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'frameledger-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'test-results/home'), { recursive: true });
  await mkdir(join(dir, 'shots'));
  for (const [name, value] of [['shots/home.png', 0], ['test-results/home/home-expected.png', 0], ['test-results/home/home-actual.png', 120]]) await writeFile(join(dir, name), png(value));
  await mkdir(join(dir, 'test-results/new'));
  await writeFile(join(dir, 'test-results/new/new-actual.png'), png(9));
  await writeFile(join(dir, 'event.json'), JSON.stringify({ pull_request: { number: 7, head: { sha: 'abc123' } } }));
  const files = Object.fromEntries(['GITHUB_OUTPUT', 'GITHUB_STEP_SUMMARY'].map(name => [name, join(dir, name)]));
  const run = (step, env = {}) => new Promise((done, fail) => execFile(process.execPath, [script, step], { cwd: dir, env: { ...process.env, ...files, RUNNER_TEMP: dir,
    RESULTS: 'test-results', TOLERANCE: '16', GITHUB_EVENT_PATH: join(dir, 'event.json'), GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', NAME: 'web', FAILED: '1', REPORT_URL: 'https://example.com/r', ...env } },
  (error, stdout, stderr) => (error ? fail(new Error(stderr)) : done(stdout))));

  assert.match(await run('compare', { RESULTS: 'missing' }), /::warning.*missing does not exist/);
  await run('compare');
  const [, FOLDER, report] = (await readFile(files.GITHUB_OUTPUT, 'utf8')).match(/^folder=(.+)\nreport=(.+)\nfailed=2\n$/);
  assert.match(await readFile(files.GITHUB_STEP_SUMMARY, 'utf8'), /shots\/home\.png/);
  assert.match(await readFile(files.GITHUB_STEP_SUMMARY, 'utf8'), /new-actual\.png<\/code>: new screenshot/);
  assert.equal(report, join(FOLDER, 'web.html'));
  assert.match(await readFile(report, 'utf8'), /2 failed screenshots/);

  const fine = await github(t);
  await run('comment', { FOLDER, GITHUB_API_URL: fine.api });
  assert.match(fine.calls.at(-1).body, /^<!-- frameledger:web -->\n### FrameLedger: 2 failed screenshots[^]*example\.com\/r[^]*abc123/);
  const fork = await github(t, { status: 403 });
  assert.match(await run('comment', { FOLDER, GITHUB_API_URL: fork.api }), /::warning.*forks are read-only/);
});
