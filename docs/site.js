import { Stage } from './app/stage.js';
import { icon, newCanvas, G, BLACK } from './app/gfx.js';

// the canvas needs the font before the first frame
await Promise.all([document.fonts.load('500 13px Quicksand'), document.fonts.load('700 13px Quicksand')]).catch(() => {});
const stage = new Stage(document.getElementById('stage'));
for (const b of document.querySelectorAll('[data-show]')) b.addEventListener('click', () => {
  const el = stage.root, r = el.getBoundingClientRect(); if (r.top < 0) el.scrollIntoView({ block: 'start' });
  stage.show(b.dataset.show);
});

// ---- keyboard
const INK = ['#EF4444', '#F97316', '#FACC15', '#22C55E', '#3B82F6', '#A855F7', '#111111', '#FFFFFF'];
const NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Black', 'White'];
const USE = {
  Esc: ['close', 'Close', 'Closes InkPop. It keeps waiting in the tray.'],
  '-': ['line', 'Thinner', 'Or turn the mouse wheel.'], '=': ['line', 'Thicker', 'Or turn the mouse wheel.'],
  Del: ['trash', 'Clear all', 'Ctrl+Z brings everything back.'], Tab: ['collapse', 'Hide the bar', 'Press it again to show it.'],
  W: ['board', 'Whiteboard', 'A blank page over the screen.'], E: ['ellipse', 'Ellipse', 'Hold Shift for a circle.'], R: ['rect', 'Rectangle', 'Hold Shift for a square.'],
  T: ['text', 'Text', 'Click and type. Shift+Enter starts a new line.'], Y: ['redo', 'Redo', 'With Ctrl.'], I: ['pointer', 'Use the apps below', 'The drawing stays, the mouse goes through.'], P: ['pen', 'Pen', 'Draws freehand.'],
  A: ['arrow', 'Arrow', 'Hold Shift for 45° steps.'], S: ['snip', 'Screenshot', 'Drag an area, then paste it anywhere.'], D: ['pen', 'Open InkPop', 'With Win and Shift, from any app.'], F: ['static', 'Static background', 'Pauses the screen while you draw on it.'],
  H: ['marker', 'Highlighter', 'Marks text and leaves it readable.'], K: ['sticker', 'Sticker', 'Ticks, warnings, numbered steps.'], L: ['line', 'Line', 'Hold Shift for 45° steps.'],
  Shift: ['rect', 'Straight and even', 'Hold it while you draw: squares, circles, 45° lines.'], Z: ['undo', 'Undo', 'With Ctrl.'], C: ['censor', 'Censor', 'Pixelates an area, also while it moves. With Ctrl it copies the screen.'], V: ['rotate', 'Vertical bar', 'Or drag the bar to an edge.'],
};
INK.forEach((c, i) => { USE[i + 1] = [c, NAMES[i], 'Changes the color of the next stroke.']; });
const ROWS = [
  ['Esc:1.3', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Del:1.7'], ['Tab:1.7', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\:1.3'],
  [':2', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", ':2'], ['Shift:2.5', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', ':2.5'],
];
const board = document.querySelector('.board'), out = document.querySelector('.readout'), big = out.querySelector('canvas'), keys = {};
const paint = (c, name, size) => { const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); if (name[0] === '#') { const g = new G(x, 0); x.fillStyle = name; x.beginPath(); x.arc(size / 2, size / 2, size / 2 - 3, 0, 7); x.fill(); g.ring(BLACK, 3, 3, 3, size - 6); } else icon(new G(x, 0), name, 0, 0, size, BLACK); };
function pick(k) {
  for (const n in keys) keys[n].classList.toggle('on', n === k);
  const [ic, name, text] = USE[k]; paint(big, ic, 112); out.querySelector('strong').textContent = name; out.querySelector('span').textContent = text;
}
for (const row of ROWS) {
  const div = document.createElement('div');
  for (const def of row) {
    const m = /^(.*?)(?::([\d.]+))?$/.exec(def), k = m[1], u = USE[k], el = document.createElement(u ? 'button' : 'span');
    el.className = 'key'; if (m[2]) { el.style.setProperty('--w', m[2]); el.classList.add('key--wide'); }
    el.append(k === '=' ? '+' : k === '-' ? '−' : k);
    if (u) {
      el.type = 'button'; el.setAttribute('aria-label', `${k === '=' ? 'Plus' : k === '-' ? 'Minus' : k}: ${u[1]}`); keys[k] = el;
      if (u[0][0] === '#') { const i = document.createElement('i'); i.style.background = u[0]; el.append(i); } else { const c = newCanvas(52, 52); paint(c, u[0], 52); el.append(c); }
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') pick(k); }); el.addEventListener('focus', () => pick(k)); el.addEventListener('click', () => pick(k));
    } else el.setAttribute('aria-hidden', 'true');
    div.append(el);
  }
  board.append(div);
}
pick('A');
let near = false; new IntersectionObserver(([e]) => { near = e.isIntersecting; }, { threshold: 0.4 }).observe(board);
window.addEventListener('keydown', (e) => {
  if (!near || stage.root.contains(document.activeElement) || e.key === 'Tab') return;
  const k = { Escape: 'Esc', Delete: 'Del', '+': '=', '=': '=', '-': '-', Shift: 'Shift' }[e.key] || e.key.toUpperCase(); if (keys[k]) pick(k);
});

// ---- the logo draws itself once
const end = document.querySelector('.end'); end.classList.add('draw');
new IntersectionObserver(([e], o) => { if (e.isIntersecting) { end.classList.add('seen'); o.disconnect(); } }, { threshold: 0.35 }).observe(end);
window.inkpop = stage;
