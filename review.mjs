// Find screenshot pairs on disk and write accepted ones back to their baseline.
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

const ACTUAL = /-actual\.(png|webp)$/;
const SKIP = new Set(['node_modules', '.git']);

async function listImages(root, skip = []) {
  const found = [];
  const walk = async folder => {
    for (const item of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, item.name);
      if (item.isDirectory()) { if (!SKIP.has(item.name) && !skip.includes(path)) await walk(path); }
      else if (item.isFile() && /\.(png|webp)$/i.test(item.name)) found.push(path);
    }
  };
  await walk(root);
  return found.sort();
}

const slashed = path => path.split(sep).join('/');

/** Two folders with the same relative paths, from any screenshot tool. Files in only one of them are new or removed. */
export async function pairFolders(baselineDir, currentDir) {
  const [baseRoot, currentRoot] = [resolve(baselineDir), resolve(currentDir)];
  const names = async root => (await listImages(root)).map(path => relative(root, path));
  const [base, current] = await Promise.all([names(baseRoot), names(currentRoot)]);
  const [inBase, inCurrent] = [new Set(base), new Set(current)];
  return [...new Set([...base, ...current])].sort().map(name => ({
    name: slashed(name), target: join(baseRoot, name),
    before: inBase.has(name) ? join(baseRoot, name) : null, after: inCurrent.has(name) ? join(currentRoot, name) : null,
    status: !inBase.has(name) ? 'new' : !inCurrent.has(name) ? 'removed' : undefined,
  }));
}

/** A Playwright results folder: `x-expected.png` next to `x-actual.png`. Without an expected image the screenshot is new. */
export async function pairPlaywright(resultsDir, projectDir = process.cwd()) {
  const results = resolve(resultsDir);
  const project = resolve(projectDir);
  const files = await listImages(results);
  const present = new Set(files);
  const baselines = (await listImages(project, [results])).filter(path => !path.startsWith(results + sep));
  const sizes = new Map(await Promise.all(baselines.map(async path => [path, (await stat(path)).size])));
  const frames = new Map();
  for (const after of files.filter(path => ACTUAL.test(path))) {
    const expected = after.replace(ACTUAL, '-expected.$1');
    const before = present.has(expected) ? expected : null;
    // Results hold a copy of the baseline, not its path, so the baseline is the project file with the same bytes.
    // For a new screenshot that is the file Playwright has just written.
    const bytes = await readFile(before ?? after);
    let matches = [];
    for (const path of baselines) if (sizes.get(path) === bytes.length && bytes.equals(await readFile(path))) matches.push(path);
    if (matches.length > 1) {
      const stem = basename(after).replace(ACTUAL, '');
      const named = matches.filter(path => basename(path).startsWith(stem));
      if (named.length) matches = named;
    }
    const target = matches.length === 1 ? matches[0] : null;
    const reason = target ? undefined : matches.length ? `${matches.length} baselines are identical to this one` : before ? 'its baseline was not found in this project' : 'Playwright has not written one yet, so run the test again';
    // Retries repeat the same failure in sibling folders: the last one wins.
    frames.set(target ?? after, { name: target ? slashed(relative(project, target)) : `${basename(dirname(after))}/${basename(after)}`, before, after, target, reason, status: before ? undefined : 'new' });
  }
  return [...frames.values()];
}

const bytesOf = path => readFile(path).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
const same = (a, b) => (a && b ? a.equals(b) : a === b);
const put = async (path, bytes) => {
  if (!bytes) return rm(path, { force: true });
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
};

/** Write, create or delete the baseline. The original bytes stay in memory so the decision can be undone. */
export async function acceptFrame(frame) {
  if (!frame.target) throw new Error(`Cannot accept: ${frame.reason}.`);
  if (frame.accepted) return;
  const after = frame.after && await readFile(frame.after);
  const original = await bytesOf(frame.target);
  // Playwright writes a new baseline by itself, so finding the same image there is fine.
  const expected = frame.before ? await readFile(frame.before) : original && same(original, after) ? original : null;
  if (!same(original, expected)) throw new Error('Cannot accept: the baseline changed after these screenshots were taken.');
  await put(frame.target, after);
  Object.assign(frame, { original, accepted: true });
}

export async function undoFrame(frame) {
  if (!frame.accepted) return;
  await put(frame.target, frame.original);
  Object.assign(frame, { original: undefined, accepted: false });
}
