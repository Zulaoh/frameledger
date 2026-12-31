// The script of a standalone report. report.mjs puts it in the page after the modules it uses.
import { compareImages, countChanges } from './compare.mjs';
import { $, hooks, linkedIndex, renderEntries, renderFrames, renderStage, showMessage, state } from './viewer.mjs';

async function draw(source) {
  if (!source) return null;
  const image = Object.assign(new Image(), { src: source });
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0);
  return canvas;
}
const pixels = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);

let latest = 0;
hooks.show = async index => {
  const mine = ++latest;
  const frame = state.frames[index];
  Object.assign(state, { index, selected: -1 });
  renderFrames();
  $('desk').setAttribute('aria-busy', 'true');
  try {
    const [before, after] = await Promise.all([draw(frame.before), draw(frame.after)]);
    await new Promise(done => setTimeout(done)); // Let the busy bar appear before the comparison blocks the page.
    if (mine !== latest) return;
    frame.result ??= frame.status ? { status: frame.status, entries: [], ignore: [] } : compareImages(pixels(before), pixels(after), frame.tolerance, frame.ignore);
    state.pair = { before, after, result: frame.result };
    renderEntries();
    renderStage();
    $('stage').scrollTop = 0;
    const areas = frame.result.ignore.length;
    $('note').textContent = frame.status ? '' : `Color tolerance ${frame.tolerance}.${areas ? ` ${areas} ignored area${areas === 1 ? '' : 's'}.` : ''}`;
  } catch { if (mine === latest) showMessage('This image could not be read. The report file may be incomplete.'); }
  $('desk').removeAttribute('aria-busy');
};

Object.assign(state, { frames: JSON.parse($('data').textContent), linkable: true });
const { frames } = state;
const parts = [countChanges(frames) < frames.length && `${countChanges(frames)} different changes`,
  ...['accepted', 'rejected'].map(verdict => { const count = frames.filter(frame => frame.verdict === verdict).length; return count && `${count} ${verdict}`; })].filter(Boolean);
if (parts.length) $('source').append(`: ${parts.join(', ')}`);
hooks.show(linkedIndex());
