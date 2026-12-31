// The ways to look at a pair. Each view returns reveal(index) to bring a ledger entry into sight, locate(index) for the
// overview, scale() for screen pixels per image pixel, and zoom(scale), where null fits the image to the window.
import { describeEntry, paintMarks } from './compare.mjs';

const SVG = 'http://www.w3.org/2000/svg';
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Someone who walks through forty screenshots with one key should never wait for an animation.
let byKey = false;
addEventListener('keydown', () => { byKey = true; }, true);
addEventListener('pointerdown', () => { byKey = false; }, true);
export const quiet = () => byKey || calm.matches;

const ICONS = {
  plus: 'M10 4v12M4 10h12', minus: 'M4 10h12', up: 'm5 12 5-5 5 5', down: 'm5 8 5 5 5-5', chevron: 'm8 5 5 5-5 5', check: 'm4 10.5 4 4 8-9', cross: 'M5 5l10 10M15 5 5 15',
  vertical: 'M10 3v14M6.5 6.5 10 3l3.5 3.5M6.5 13.5 10 17l3.5-3.5', horizontal: 'M3 10h14M6.5 6.5 3 10l3.5 3.5M13.5 6.5 17 10l-3.5 3.5', arrow: 'M3 10h14M12 5l5 5-5 5', unequal: 'M4 7.5h12M4 12.5h12M13 4 7 16',
  left: 'M3 4h14v12H3zM8 4v12', right: 'M3 4h14v12H3zM12 4v12', search: 'M8.5 3.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12.5 12.5 17 17',
  keyboard: 'M2 5h16v10H2zM5.5 8.5h0M8.5 8.5h0M11.5 8.5h0M14.5 8.5h0M7 12h6', theme: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M10 3v14M10 6l5-1M10 9l7-.5M10 12l6.5 0M10 15l4 0',
};
/** Line icons drawn for this project on a 20 px grid. */
export const icon = name => shape('svg', { class: 'i', viewBox: '0 0 20 20', 'aria-hidden': 'true' }, shape('path', { d: ICONS[name] }));

function node(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}
function shape(tag, attributes, ...children) {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}
const label = (canvas, text) => { canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', text); return canvas; };
/** Bring a box, measured on the screen, into the middle of the stage. */
function bringIntoView(stage, { left, top, width, height }) {
  const frame = stage.getBoundingClientRect();
  const centre = (start, size, room) => start + (size > room ? 0 : (size - room) / 2);
  const x = left - frame.left + stage.scrollLeft;
  const y = top - frame.top + stage.scrollTop;
  stage.scrollTo({ left: Math.max(0, centre(x, width, stage.clientWidth)), top: Math.max(0, centre(y, height, stage.clientHeight)), behavior: quiet() ? 'auto' : 'smooth' });
}

export function markedCanvas(after, result, flat = false) {
  const { width, height } = after;
  const canvas = node('canvas', { width, height });
  const image = after.getContext('2d').getImageData(0, 0, width, height);
  canvas.getContext('2d').putImageData(new ImageData(paintMarks(image, result, flat), width, height), 0, 0);
  return canvas;
}

/** Both images with ribbons joining the rows that match. */
function alignedView(stage, { before, after, result, onPick, onDraw, still }) {
  const svg = shape('svg', { class: 'links', 'aria-hidden': 'true' });
  const size = canvas => node('small', { textContent: `${canvas.width} × ${canvas.height}` });
  const root = node('div', { className: 'aligned' },
    node('p', { className: 'side' }, 'Before ', size(before)), node('p', { className: 'side' }, 'After ', size(after)),
    label(before, 'Before'), label(after, 'After'), svg);
  stage.replaceChildren(root);
  const widest = Math.max(before.width, after.width);
  before.style.width = `${(100 * before.width) / widest}%`;
  after.style.width = `${(100 * after.width) / widest}%`;

  const columns = zoom => { root.style.gridTemplateColumns = Array(2).fill(zoom ? `${widest * zoom}px` : `minmax(0, ${widest}px)`).join(' '); root.classList.toggle('sized', Boolean(zoom)); };
  columns(null);

  let progress = still || quiet() ? 1 : 0;
  let selected = -1;
  const arriving = () => before.getAnimations().length > 0; // Ribbons wait until the images have stopped.
  function draw() {
    if (arriving()) return;
    const origin = root.getBoundingClientRect();
    const [l, r] = [before.getBoundingClientRect(), after.getBoundingClientRect()];
    if (!l.width) return;
    const scale = l.width / before.width;
    const [lx, rx, ty] = [l.left - origin.left, r.left - origin.left, l.top - origin.top];
    const [x1, x2] = [lx + l.width, rx];
    const bend = (x2 - x1) / 2;
    svg.setAttribute('viewBox', `0 0 ${origin.width} ${origin.height}`);
    svg.replaceChildren();
    svg.classList.toggle('focused', selected >= 0 && result.entries[selected].kind !== 'moved' && result.entries[selected].kind !== 'resized');
    const at = y => ty + y * scale;
    const ribbon = (a, ah, b, bh, kind, index = -1) => {
      // The left end starts level with the right one and settles where the rows really were.
      const from = b + (a - b) * progress;
      const band = shape('path', { class: `ribbon ${kind}${index >= 0 && index === selected ? ' on' : ''}`, ...(index >= 0 && { 'data-entry': index }), d:
        `M${x1} ${at(from)}C${x1 + bend} ${at(from)} ${x2 - bend} ${at(b)} ${x2} ${at(b)}V${at(b + bh)}C${x2 - bend} ${at(b + bh)} ${x1 + bend} ${at(from + ah)} ${x1} ${at(from + ah)}Z` });
      if (index >= 0) band.addEventListener('click', () => onPick(index));
      svg.append(band);
    };
    const patch = (x, y, w, h, kind, index) => {
      // Just outside the pixels, so the outline does not cover what it points at.
      const rect = shape('rect', { class: `patch ${kind}${index === selected ? ' on' : ''}`, 'data-entry': index, x: x - 2, y: y - 2, width: Math.max(w, 2) + 4, height: Math.max(h, 2) + 4, rx: 2 });
      rect.addEventListener('click', () => onPick(index));
      svg.append(rect);
    };
    for (const [x, y, w, h] of result.ignore) {
      const cover = (left, top, height) => svg.append(shape('rect', { class: 'ignored-area', x: left + x * scale, y: at(top), width: Math.min(w, before.width - x) * scale, height: height * scale }));
      cover(lx, y, Math.min(h, before.height - y));
      for (const run of result.runs) {
        const [top, bottom] = [Math.max(y, run.a), Math.min(y + h, run.a + run.n)];
        if (run.type === 'keep' && bottom > top) cover(rx, top - run.a + run.b, bottom - top);
      }
    }
    for (const run of result.runs) if (run.type === 'keep' && run.a === run.b) ribbon(run.a, run.n, run.b, run.n, 'still');
    result.entries.forEach((e, i) => {
      if (e.kind === 'resized') return;
      if (['added', 'removed', 'moved'].includes(e.kind)) ribbon(e.ay, e.ah, e.y, e.h, e.kind, i);
      if (e.kind === 'moved') return;
      const [ax, bx, w] = [lx + (e.ax ?? e.x) * scale, rx + e.x * scale, e.w * scale];
      if (e.kind !== 'added') patch(ax, at(e.ay), w, e.ah * scale, e.kind, i);
      if (e.kind !== 'removed') patch(bx, at(e.y), w, e.h * scale, e.kind, i);
      const width = 9 + 7 * String(i + 1).length;
      // In the margin beside the box when there is one, otherwise above it.
      const tag = (x, y, edge) => svg.append(shape('g', { class: `tag ${e.kind}${i === selected ? ' on' : ''}`, transform: `translate(${(x - edge >= width + 4 ? x - width - 4 : x - 3).toFixed(1)} ${x - edge >= width + 4 ? y - 2 : Math.max(y - 17, 0)})` },
        shape('rect', { width, height: 15, rx: 2 }), shape('text', { x: width / 2, y: 11.5 }, String(i + 1))));
      if (e.kind !== 'added') tag(ax, at(e.ay), lx);
      if (e.kind !== 'removed') tag(bx, at(e.y), rx);
    });
  }
  const observer = new ResizeObserver(draw);
  observer.observe(root);
  if (!progress) {
    let start = performance.now();
    const step = now => {
      if (arriving()) { start = now; return requestAnimationFrame(step); }
      const t = Math.min(1, (now - start) / 280);
      progress = 1 - (1 - t) ** 4;
      if (!root.isConnected) return observer.disconnect();
      draw();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  drawArea(stage, [before, after], result, onDraw);
  const scale = () => before.clientWidth / before.width;
  return {
    scale,
    zoom(zoom) { columns(zoom); draw(); },
    locate(index) {
      const [e, scale] = [result.entries[index], before.clientWidth / before.width];
      return { top: stagePosition(stage, before) + (e.kind === 'removed' ? e.ay : e.y) * scale, height: Math.max(e.h, e.kind === 'removed' ? e.ah : 0) * scale };
    },
    reveal(index) {
      selected = index;
      draw();
      const e = result.entries[index];
      const left = e.kind === 'removed';
      const from = (left ? before : after).getBoundingClientRect();
      bringIntoView(stage, { left: from.left + e.x * scale(), top: from.top + (left ? e.ay : e.y) * scale(), width: e.w * scale(), height: (e.h || e.ah) * scale() });
      if (calm.matches) return;
      for (const patch of svg.querySelectorAll('.patch.on')) patch.animate([{ strokeWidth: '14px', strokeOpacity: 0 }, { strokeWidth: '3px', strokeOpacity: 1 }], { duration: 200, easing: 'ease-out' });
    },
  };
}

const stagePosition = (stage, element) => element.getBoundingClientRect().top - stage.getBoundingClientRect().top + stage.scrollTop;

/** While the stage has the class "drawing", a drag over either image reports that rectangle in baseline pixels. */
function drawArea(stage, canvases, result, onDraw) {
  for (const canvas of canvases) {
    canvas.onpointerdown = down => {
      if (!stage.classList.contains('drawing') || down.button) return;
      down.preventDefault();
      canvas.setPointerCapture(down.pointerId);
      const box = node('div', { className: 'drawing-box' });
      const root = canvas.parentElement;
      root.append(box);
      let region;
      canvas.onpointermove = move => {
        const [bounds, origin] = [canvas.getBoundingClientRect(), root.getBoundingClientRect()];
        const inside = (value, from, to) => Math.min(to, Math.max(from, value));
        const [x1, x2] = [down.clientX, inside(move.clientX, bounds.left, bounds.right)].sort((p, q) => p - q);
        const [y1, y2] = [down.clientY, inside(move.clientY, bounds.top, bounds.bottom)].sort((p, q) => p - q);
        Object.assign(box.style, { left: `${x1 - origin.left}px`, top: `${y1 - origin.top}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
        const scale = canvas.width / bounds.width;
        region = [x1 - bounds.left, y1 - bounds.top, x2 - x1, y2 - y1].map(value => Math.round(value * scale));
      };
      canvas.onpointerup = canvas.onpointercancel = event => {
        canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
        box.remove();
        if (event.type === 'pointercancel' || !region || region[2] < 2 || region[3] < 2) return;
        if (canvas === canvases[1]) {
          // Drawn on the new image: follow the row back to where the baseline has it.
          const run = result.runs.find(r => r.type === 'keep' && region[1] + region[3] > r.b && region[1] < r.b + r.n);
          if (!run) return onDraw(null);
          const top = Math.max(region[1], run.b);
          region = [region[0], top - run.b + run.a, region[2], region[1] + region[3] - top];
        }
        onDraw(region);
      };
    };
  }
}

/** Two canvases around one entry at the same scale, or null when there is nothing to enlarge. */
export function cropPair(before, after, e) {
  if (['moved', 'resized'].includes(e.kind)) return null;
  const [pad, least, most] = [10, 96, 440];
  const w = Math.min(after.width, most, Math.max(e.w + pad * 2, least));
  const crop = (canvas, from, y, h, text) => {
    // A wide entry starts at its left edge, where text usually does.
    const x = Math.max(0, Math.min(after.width - w, Math.round(e.w > w ? from - pad : from + e.w / 2 - w / 2)));
    const top = Math.max(0, y - pad);
    const height = Math.min(canvas.height - top, Math.min(h, 400) + pad * 2);
    const copy = node('canvas', { width: w, height });
    copy.getContext('2d').drawImage(canvas, x, top, w, height, 0, 0, w, height);
    return node('figure', {}, node('figcaption', { textContent: text }), label(copy, `${text}, enlarged`));
  };
  return [
    ...(e.kind === 'added' ? [] : [crop(before, e.ax ?? e.x, e.ay, e.ah, 'Before')]),
    ...(e.kind === 'removed' ? [] : [crop(after, e.x, e.y, e.h, 'After')]),
  ];
}

/** A box that points at one entry, for the views that show a single image. `outer` holds the plate and its captions. */
function spotlight(stage, plate, after, result, outer = plate) {
  const box = node('div', { className: 'spotlight', hidden: true });
  plate.append(box);
  const scale = () => plate.clientWidth / after.width;
  const zoom = factor => { outer.style.width = factor ? `${after.width * factor}px` : ''; outer.style.maxWidth = factor ? 'none' : `${after.width}px`; };
  zoom(null);
  return {
    scale,
    zoom,
    locate(index) {
      const e = result.entries[index];
      return { top: stagePosition(stage, plate) + e.y * scale(), height: e.h * scale() };
    },
    reveal(index) {
      const e = result.entries[index];
      const percent = (value, total) => `${(100 * value) / total}%`;
      Object.assign(box.style, { left: percent(e.x, after.width), top: percent(e.y, plate.dataset.height), width: percent(e.w, after.width), height: percent(Math.max(e.h, 4), plate.dataset.height) });
      box.title = describeEntry(e);
      box.hidden = false;
      box.getAnimations().forEach(a => a.cancel());
      if (!calm.matches) box.animate([{ outlineOffset: '18px', opacity: 0 }, { outlineOffset: '3px', opacity: 1 }], { duration: 200, easing: 'ease-out' });
      const from = plate.getBoundingClientRect();
      bringIntoView(stage, { left: from.left + e.x * scale(), top: from.top + e.y * scale(), width: e.w * scale(), height: e.h * scale() });
    },
  };
}

function wipeView(stage, { before, after, result }) {
  const range = node('input', { type: 'range', min: 0, max: 100, step: 0.5, value: 50 });
  range.setAttribute('aria-label', 'Position of the divider between before and after');
  const plate = node('div', { className: 'images' }, label(before, 'Before'), label(after, 'After'), node('div', { className: 'divider' }, node('div', { className: 'grip' }, icon('horizontal'))), range);
  const outer = node('div', { className: 'plate wipe' }, node('p', { className: 'side' }, node('span', { textContent: 'Before' }), node('span', { textContent: 'After' })), plate);
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  plate.dataset.height = height;
  plate.style.aspectRatio = `${width} / ${height}`;
  for (const canvas of [before, after]) canvas.style.width = `${(100 * canvas.width) / width}%`;
  const move = () => plate.style.setProperty('--at', `${range.value}%`);
  range.addEventListener('input', move);
  move();
  stage.replaceChildren(outer);
  return spotlight(stage, plate, { width }, result, outer);
}

function marksView(stage, { after, result, follow }) {
  const flat = label(node('canvas', { width: after.width, height: after.height }), 'Differences position by position');
  const plate = node('div', { className: 'plate marks' }, flat, label(markedCanvas(after, result), 'Differences after alignment'));
  plate.dataset.height = after.height;
  let painted = false;
  const setFollow = on => {
    // Painting a tall page takes a phone over a second, so the second reading waits until someone asks for it.
    if (!on && !painted) { flat.getContext('2d').drawImage(markedCanvas(after, result, true), 0, 0); painted = true; }
    plate.classList.toggle('follow', on);
  };
  setFollow(follow);
  stage.replaceChildren(plate);
  return { ...spotlight(stage, plate, after, result), setFollow };
}

/** A new screenshot or a leftover baseline: one image and nothing to compare it with. */
function singleView(stage, { before, after }) {
  const image = after ?? before;
  const text = after ? 'New' : 'Baseline';
  const plate = node('div', { className: 'plate single' }, node('p', { className: 'side' }, `${text} `, node('small', { textContent: `${image.width} × ${image.height}` })), label(image, text));
  stage.replaceChildren(plate);
  return { ...spotlight(stage, plate, image, { entries: [] }), reveal() {}, locate: () => ({ top: 0, height: 0 }) };
}

export const views = { aligned: alignedView, wipe: wipeView, marks: marksView, single: singleView };
