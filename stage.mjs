// The three ways to look at a pair. Each view returns { reveal(index) } to bring a ledger entry into sight.
import { describeEntry, paintMarks } from './compare.mjs';

const SVG = 'http://www.w3.org/2000/svg';
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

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
const scrollTo = (stage, y) => stage.scrollTo({ top: Math.max(0, y - 90), behavior: calm.matches ? 'auto' : 'smooth' });

export function markedCanvas(after, result, flat = false) {
  const { width, height } = after;
  const canvas = node('canvas', { width, height });
  const image = after.getContext('2d').getImageData(0, 0, width, height);
  canvas.getContext('2d').putImageData(new ImageData(paintMarks(image, result, flat), width, height), 0, 0);
  return canvas;
}

/** Both images with ribbons joining the rows that match. */
function alignedView(stage, { before, after, result, onPick, onDraw }) {
  const svg = shape('svg', { class: 'links', 'aria-hidden': 'true' });
  const size = canvas => node('small', { textContent: `${canvas.width} × ${canvas.height}` });
  const root = node('div', { className: 'aligned' },
    node('p', { className: 'side' }, 'Before ', size(before)), node('p', { className: 'side' }, 'After ', size(after)),
    label(before, 'Before'), label(after, 'After'), svg);
  stage.replaceChildren(root);
  const widest = Math.max(before.width, after.width);
  before.style.width = `${(100 * before.width) / widest}%`;
  after.style.width = `${(100 * after.width) / widest}%`;

  let progress = calm.matches ? 1 : 0;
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
      const rect = shape('rect', { class: `patch ${kind}${index === selected ? ' on' : ''}`, 'data-entry': index, x, y, width: Math.max(w, 2), height: Math.max(h, 2) });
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
      const [ax, bx, w] = [lx + e.x * scale, rx + e.x * scale, e.w * scale];
      if (e.kind !== 'added') patch(ax, at(e.ay), w, e.ah * scale, e.kind, i);
      if (e.kind !== 'removed') patch(bx, at(e.y), w, e.h * scale, e.kind, i);
      const [tx, y] = e.kind === 'removed' ? [ax, at(e.ay)] : [bx, at(e.y)];
      svg.append(shape('g', { class: `tag ${e.kind}`, transform: `translate(${tx - 1} ${Math.max(y - 14, 0)})` },
        shape('rect', { width: 16, height: 14 }), shape('text', { x: 8, y: 11 }, String(i + 1))));
    });
  }
  const observer = new ResizeObserver(draw);
  observer.observe(root);
  if (!progress) {
    let start = performance.now();
    const step = now => {
      if (arriving()) { start = now; return requestAnimationFrame(step); }
      const t = Math.min(1, (now - start) / 520);
      progress = 1 - (1 - t) ** 4;
      if (!root.isConnected) return observer.disconnect();
      draw();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  drawArea(stage, [before, after], result, onDraw);
  return {
    locate(index) {
      const [e, scale] = [result.entries[index], before.clientWidth / before.width];
      return { top: stagePosition(stage, before) + (e.kind === 'removed' ? e.ay : e.y) * scale, height: Math.max(e.h, e.kind === 'removed' ? e.ah : 0) * scale };
    },
    reveal(index) {
      selected = index;
      draw();
      const e = result.entries[index];
      scrollTo(stage, stagePosition(stage, before) + Math.min(e.y, e.ay) * (before.clientWidth / before.width));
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
  // A wide entry starts at its left edge, where text usually does.
  const x = Math.max(0, Math.min(after.width - w, Math.round(e.w > w ? e.x - pad : e.x + e.w / 2 - w / 2)));
  const crop = (canvas, y, h, text) => {
    const top = Math.max(0, y - pad);
    const height = Math.min(canvas.height - top, Math.min(h, 400) + pad * 2);
    const copy = node('canvas', { width: w, height });
    copy.getContext('2d').drawImage(canvas, x, top, w, height, 0, 0, w, height);
    return node('figure', {}, node('figcaption', { textContent: text }), label(copy, `${text}, enlarged`));
  };
  return [
    ...(e.kind === 'added' ? [] : [crop(before, e.ay, e.ah, 'Before')]),
    ...(e.kind === 'removed' ? [] : [crop(after, e.y, e.h, 'After')]),
  ];
}

/** A box that points at one entry, for the views that show a single image. */
function spotlight(stage, plate, after, result) {
  const box = node('div', { className: 'spotlight', hidden: true });
  plate.append(box);
  const scale = () => plate.clientWidth / after.width;
  return {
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
      if (!calm.matches) box.animate([{ outlineOffset: '18px', opacity: 0 }, { outlineOffset: '3px', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      scrollTo(stage, stagePosition(stage, plate) + e.y * scale());
    },
  };
}

function wipeView(stage, { before, after, result }) {
  const range = node('input', { type: 'range', min: 0, max: 100, step: 0.5, value: 50 });
  range.setAttribute('aria-label', 'Position of the divider between before and after');
  const plate = node('div', { className: 'plate wipe' }, label(before, 'Before'), label(after, 'After'), node('i'), range);
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  plate.dataset.height = height;
  plate.style.aspectRatio = `${width} / ${height}`;
  for (const canvas of [before, after]) canvas.style.width = `${(100 * canvas.width) / width}%`;
  const move = () => plate.style.setProperty('--at', `${range.value}%`);
  range.addEventListener('input', move);
  move();
  stage.replaceChildren(plate);
  return spotlight(stage, plate, { width }, result);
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
  stage.replaceChildren(node('div', { className: 'plate single' }, node('p', { className: 'side' }, `${text} `, node('small', { textContent: `${image.width} × ${image.height}` })), label(image, text)));
  return { reveal() {}, locate: () => ({ top: 0, height: 0 }) };
}

export const views = { aligned: alignedView, wipe: wipeView, marks: marksView, single: singleView };
