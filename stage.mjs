// The three ways to look at a pair. Each view returns { reveal(index) } to bring a ledger entry into sight.
import { describeEntry, paintMarks } from './compare.mjs';

const SVG = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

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
function alignedView(stage, { before, after, result, onPick }) {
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
  function draw() {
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
      const band = shape('path', { class: `ribbon ${kind}${index >= 0 && index === selected ? ' on' : ''}`, d:
        `M${x1} ${at(from)}C${x1 + bend} ${at(from)} ${x2 - bend} ${at(b)} ${x2} ${at(b)}V${at(b + bh)}C${x2 - bend} ${at(b + bh)} ${x1 + bend} ${at(from + ah)} ${x1} ${at(from + ah)}Z` });
      if (index >= 0) band.addEventListener('click', () => onPick(index));
      svg.append(band);
    };
    const patch = (x, y, w, h, kind, index) => {
      const rect = shape('rect', { class: `patch ${kind}${index === selected ? ' on' : ''}`, x, y, width: Math.max(w, 2), height: Math.max(h, 2) });
      rect.addEventListener('click', () => onPick(index));
      svg.append(rect);
    };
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
    const start = performance.now();
    const step = now => {
      const t = Math.min(1, (now - start) / 520);
      progress = 1 - (1 - t) ** 4;
      if (!root.isConnected) return observer.disconnect();
      draw();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  return {
    reveal(index) {
      selected = index;
      draw();
      const e = result.entries[index];
      scrollTo(stage, before.offsetTop + Math.min(e.y, e.ay) * (before.clientWidth / before.width));
    },
  };
}

/** A box that points at one entry, for the views that show a single image. */
function spotlight(stage, plate, after, result) {
  const box = node('div', { className: 'spotlight', hidden: true });
  plate.append(box);
  return {
    reveal(index) {
      const e = result.entries[index];
      const percent = (value, total) => `${(100 * value) / total}%`;
      Object.assign(box.style, { left: percent(e.x, after.width), top: percent(e.y, plate.dataset.height), width: percent(e.w, after.width), height: percent(Math.max(e.h, 4), plate.dataset.height) });
      box.title = describeEntry(e);
      box.hidden = false;
      box.getAnimations().forEach(a => a.cancel());
      if (!calm.matches) box.animate([{ outlineOffset: '18px', opacity: 0 }, { outlineOffset: '3px', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      scrollTo(stage, plate.offsetTop + e.y * (plate.clientWidth / after.width));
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
  const plate = node('div', { className: `plate marks${follow ? ' follow' : ''}` },
    label(markedCanvas(after, result, true), 'Differences position by position'), label(markedCanvas(after, result), 'Differences after alignment'));
  plate.dataset.height = after.height;
  stage.replaceChildren(plate);
  return { ...spotlight(stage, plate, after, result), setFollow: on => plate.classList.toggle('follow', on) };
}

export const views = { aligned: alignedView, wipe: wipeView, marks: marksView };
