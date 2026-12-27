// The two steps behind action.yml: compare failed screenshots, then keep one pull request comment up to date.
import { appendFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeEntry, summarize } from './compare.mjs';
import { loadConfig, regionsFor } from './config.mjs';
import { diffBuffers, writeReport } from './diff-files.mjs';
import { escapeHtml } from './report.mjs';
import { pairPlaywright } from './review.mjs';

const MAX_ENTRIES = 20;
const MAX_LENGTH = 60_000; // GitHub refuses comments above 65,536 characters.

// File names come from the pull request, so they are shown as text and never as Markdown or a mention.
const label = name => `<code>${escapeHtml(name.replace(/\s+/g, ' ')).replaceAll('@', '&#64;')}</code>`;

function section({ name, result }, open) {
  if (result.identical) return `<p>${label(name)}: nothing above the tolerance${result.ignore.length ? ' outside the ignored areas' : ''}.</p>`;
  const rows = result.entries.slice(0, MAX_ENTRIES).map((e, i) => `| ${i + 1} | ${e.kind} | ${e.x}, ${e.at} | ${describeEntry(e)} |`);
  const rest = result.entries.length - rows.length;
  return [`<details${open ? ' open' : ''}><summary>${label(name)}: ${summarize(result)}</summary>`, '',
    '| No. | Kind | x, y | Detail |', '| ---: | --- | --- | --- |', ...rows,
    ...(rest > 0 ? ['', `${rest} more in the report.`] : []), '', '</details>'].join('\n');
}

export function buildComment(screenshots) {
  if (!screenshots.length) return '### FrameLedger: no failed screenshots';
  const count = screenshots.length;
  const parts = [`### FrameLedger: ${count} failed screenshot${count === 1 ? '' : 's'}`];
  let length = parts[0].length;
  for (const [i, screenshot] of screenshots.entries()) {
    const text = section(screenshot, count <= 3);
    if (length + text.length > MAX_LENGTH) { parts.push(`${count - i} more screenshots are in the report.`); break; }
    parts.push(text);
    length += text.length;
  }
  return parts.join('\n\n');
}

/** Compare every failed pair in a Playwright results folder and write one HTML report for each. */
export async function compareResults(results, out, tolerance, project = process.cwd()) {
  const { frames } = await pairPlaywright(results, project);
  const config = await loadConfig(join(project, 'frameledger.json'));
  await mkdir(out, { recursive: true });
  const screenshots = [];
  for (const [i, frame] of frames.entries()) {
    const { own, shared } = regionsFor(config, frame.name);
    const [before, after] = await Promise.all([readFile(frame.before), readFile(frame.after)]);
    const compared = diffBuffers(before, after, tolerance, [...own, ...shared]);
    const file = `${String(i + 1).padStart(2, '0')}-${frame.name.replace(/\.png$/i, '').replace(/[^\w.-]+/g, '-').slice(-80)}.html`;
    await writeReport(join(out, file), frame.name, before, after, compared);
    // Keep the numbers only: the masks of many tall pages would not fit in memory together.
    const { identical, ignore, entries, changedRows, flatRows, after: size } = compared.result;
    screenshots.push({ name: frame.name, result: { identical, ignore, entries, changedRows, flatRows, after: size } });
  }
  return screenshots;
}

/** Create the comment, or replace the one a previous run left. Without failures there is nothing to create. */
export async function publishComment({ api, repo, number, token, marker, body, failed, fetcher = fetch }) {
  const request = async (path, method = 'GET', data = undefined) => {
    const response = await fetcher(`${api}/repos/${repo}/issues${path}`, {
      method, body: data && JSON.stringify(data),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    });
    if (!response.ok) throw Object.assign(new Error(`GitHub answered ${response.status} to ${method} ${path}`), { status: response.status });
    return response.json();
  };
  let previous;
  for (let page = 1; !previous; page++) {
    const comments = await request(`/${number}/comments?per_page=100&page=${page}`);
    // Anyone can type the marker, so only a bot's comment counts as ours.
    previous = comments.find(comment => comment.user?.type === 'Bot' && comment.body?.startsWith(marker));
    if (comments.length < 100) break;
  }
  if (previous) await request(`/comments/${previous.id}`, 'PATCH', { body: `${marker}\n${body}` });
  else if (failed) await request(`/${number}/comments`, 'POST', { body: `${marker}\n${body}` });
  return previous ? 'updated' : failed ? 'created' : 'skipped';
}

const { env } = process;
const output = (name, value) => appendFile(env.GITHUB_OUTPUT, `${name}=${value}\n`);

const steps = {
  async compare() {
    // The environment variable, unlike the runner.temp expression, is also right inside a job container.
    const folder = await mkdtemp(join(env.RUNNER_TEMP, 'frameledger-'));
    let screenshots;
    try { screenshots = await compareResults(env.RESULTS, join(folder, 'reports'), Number(env.TOLERANCE)); }
    catch (error) {
      if (error.code !== 'ENOENT' || resolve(error.path ?? '') !== resolve(env.RESULTS)) throw error;
      // Without results nothing is known about the screenshots, so an earlier comment must stay.
      console.log(`::warning title=FrameLedger::${env.RESULTS} does not exist. Did Playwright run?`);
      return;
    }
    const body = buildComment(screenshots);
    await writeFile(join(folder, 'comment.md'), body);
    await output('folder', folder);
    await appendFile(env.GITHUB_STEP_SUMMARY, body + '\n');
    await output('failed', screenshots.length);
  },
  async comment() {
    const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
    const pull = event.pull_request;
    if (!pull) return console.log('Not a pull request: the list is in the job summary.');
    const report = env.REPORT_URL ? `[Download the visual reports](${env.REPORT_URL}). ` : '';
    const body = `${await readFile(join(env.FOLDER, 'comment.md'), 'utf8')}\n\n${report}Compared at ${pull.head.sha}.`;
    try {
      console.log('Comment', await publishComment({
        api: env.GITHUB_API_URL, repo: env.GITHUB_REPOSITORY, number: pull.number, token: env.GITHUB_TOKEN,
        marker: `<!-- frameledger:${env.NAME.replace(/[^\w.-]/g, '-')} -->`, body, failed: env.FAILED !== '0',
      }));
    } catch (error) {
      const why = error.status === 403 ? 'The token cannot write comments. Pull requests from forks are read-only; otherwise the job needs "pull-requests: write".' : error.message;
      console.log(`::warning title=FrameLedger::${why} The list is in the job summary.`);
    }
  },
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await steps[process.argv[2]]();
