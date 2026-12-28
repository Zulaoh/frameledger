// Project settings in frameledger.json: { "ignore": { "<screenshot name, * allowed>": [[x, y, width, height]] } }
import { readFile, writeFile } from 'node:fs/promises';
import { isRegion } from './compare.mjs';

export const CONFIG = 'frameledger.json';

export async function loadConfig(path = CONFIG) {
  let text;
  try { text = await readFile(path, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  let config;
  try { config = JSON.parse(text); } catch { throw new Error(`${path} is not valid JSON.`); }
  for (const [name, regions] of Object.entries(config?.ignore ?? {})) {
    if (!Array.isArray(regions) || !regions.every(isRegion)) throw new Error(`${path}: "${name}" needs a list of [x, y, width, height].`);
  }
  return config ?? {};
}

const matches = (pattern, name) => new RegExp(`^${pattern.split('*').map(part => part.replace(/[\\^$.|?+()[\]{}]/g, '\\$&')).join('.*')}$`).test(name);

/** Every region whose pattern matches the name. Exact names are the ones the studio edits. */
export function regionsFor(config, name) {
  const own = config.ignore?.[name] ?? [];
  const shared = Object.entries(config.ignore ?? {}).filter(([pattern]) => pattern !== name && matches(pattern, name)).flatMap(([, regions]) => regions);
  return { own, shared };
}

export const allRegions = config => name => { const { own, shared } = regionsFor(config, name); return [...own, ...shared]; };

/** Replace the regions of one screenshot and keep everything else in the file. */
export async function saveRegions(name, regions, path = CONFIG) {
  if (!Array.isArray(regions) || !regions.every(isRegion)) throw new Error('Invalid regions.');
  const config = await loadConfig(path);
  const ignore = { ...config.ignore, [name]: regions };
  if (!regions.length) delete ignore[name];
  await writeFile(path, JSON.stringify({ ...config, ignore }, null, 2) + '\n');
}
