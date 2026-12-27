// Find screenshot pairs on disk and write accepted ones back to their baseline.
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

const SKIP = new Set(['node_modules', '.git']);

async function listPngs(root, skip = []) {
  const found = [];
  const walk = async folder => {
    for (const item of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, item.name);
      if (item.isDirectory()) { if (!SKIP.has(item.name) && !skip.includes(path)) await walk(path); }
      else if (item.isFile() && /\.png$/i.test(item.name)) found.push(path);
    }
  };
  await walk(root);
  return found.sort();
}

const slashed = path => path.split(sep).join('/');

/** Two folders with the same relative paths, from any screenshot tool. */
export async function pairFolders(baselineDir, currentDir) {
  const [baseRoot, currentRoot] = [resolve(baselineDir), resolve(currentDir)];
  const names = async root => (await listPngs(root)).map(path => relative(root, path));
  const [base, current] = await Promise.all([names(baseRoot), names(currentRoot)]);
  const known = new Set(base);
  const frames = current.filter(name => known.has(name)).map(name => ({
    name: slashed(name), before: join(baseRoot, name), after: join(currentRoot, name), target: join(baseRoot, name),
  }));
  return { frames, unmatched: base.length + current.length - 2 * frames.length };
}

/** A Playwright results folder: `x-expected.png` next to `x-actual.png`. */
export async function pairPlaywright(resultsDir, projectDir = process.cwd()) {
  const results = resolve(resultsDir);
  const project = resolve(projectDir);
  const files = await listPngs(results);
  const present = new Set(files);
  const baselines = (await listPngs(project, [results])).filter(path => !path.startsWith(results + sep));
  const sizes = new Map(await Promise.all(baselines.map(async path => [path, (await stat(path)).size])));
  const frames = new Map();
  for (const after of files.filter(path => path.endsWith('-actual.png'))) {
    const before = after.replace(/-actual\.png$/, '-expected.png');
    if (!present.has(before)) continue;
    // Results hold a copy of the baseline, not its path, so the baseline is the project file with the same bytes.
    const bytes = await readFile(before);
    let matches = [];
    for (const path of baselines) if (sizes.get(path) === bytes.length && bytes.equals(await readFile(path))) matches.push(path);
    if (matches.length > 1) {
      const stem = basename(after).replace(/-actual\.png$/, '');
      const named = matches.filter(path => basename(path).startsWith(stem));
      if (named.length) matches = named;
    }
    const target = matches.length === 1 ? matches[0] : null;
    const reason = target ? undefined : matches.length ? `${matches.length} baselines are identical to this one` : 'its baseline was not found in this project';
    // Retries repeat the same failure in sibling folders: the last one wins.
    frames.set(target ?? after, { name: target ? slashed(relative(project, target)) : `${basename(dirname(after))}/${basename(after)}`, before, after, target, reason });
  }
  return { frames: [...frames.values()], unmatched: 0 };
}

/** Overwrite the baseline. The original bytes stay in memory so the decision can be undone. */
export async function acceptFrame(frame) {
  if (!frame.target) throw new Error(`Cannot accept: ${frame.reason}.`);
  if (!frame.original) {
    frame.original = await readFile(frame.target);
    if (!frame.original.equals(await readFile(frame.before)) && frame.before !== frame.target) {
      frame.original = undefined;
      throw new Error('Cannot accept: the baseline changed after these screenshots were taken.');
    }
  }
  await writeFile(frame.target, await readFile(frame.after));
}

export async function undoFrame(frame) {
  if (!frame.original) return;
  await writeFile(frame.target, frame.original);
  frame.original = undefined;
}
