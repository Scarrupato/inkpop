import { Stage } from './app/stage.js';
import { icon, newCanvas, G, BLACK, rgb } from './app/gfx.js';
import { prepare } from './app/page.js';

// the canvas needs the font before the first frame
await Promise.all([document.fonts.load('500 13px Quicksand'), document.fonts.load('700 13px Quicksand')]).catch(() => {});
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)], html = document.documentElement;
const stage = new Stage(), { ov } = stage; prepare();
const RED = 0xffef4444, BLUE = 0xff3b82f6, YELLOW = 0xfffacc15, wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- buttons that work the bar
const lit = () => { for (const b of $$('[data-key]')) { const t = { p: 'pen', h: 'marker', a: 'arrow', e: 'ellipse', t: 'text', c: 'censor', k: 'sticker' }[b.dataset.key]; b.classList.toggle('on', ov.open && (b.dataset.key === 'i' ? ov.interact : b.dataset.key === 'f' ? !ov.live : !!t && !ov.interact && ov.tool === t)); } };
for (const b of $$('[data-key]')) b.addEventListener('click', () => {
  const k = b.dataset.key; if (k === 's') { if (!ov.open) stage.launchApp(); if (ov.interact) ov.setInteract(false); stage.snipOf($('.days')); return; }
  if (k === 'k') ov.stickerKind = NUMBERS; stage.press(k);
});
$('[data-settings]').addEventListener('click', () => { if (!ov.open) stage.launchApp(); ov.openSettings(); });
for (const b of $$('[data-look]')) b.addEventListener('click', () => {
  const v = b.dataset.look; if (!ov.open) stage.launchApp();
  if (v[0] === 't') stage.st.theme = +v[1]; else { stage.st.theme = 2; stage.st.custom = (0xff000000 | parseInt(v, 16)) >>> 0; }
  ov.afterSettings(); $$('[data-look]').forEach((x) => x.setAttribute('aria-pressed', x === b));
});
for (const b of $$('.below')) b.addEventListener('click', () => { b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true'); $('.count').textContent = `${$$('.below[aria-checked=true]').length} of 8`; });

// ---- the chat takes every screenshot, and a real Ctrl+V
const log = $('.log');
const receive = (src) => {
  const c = newCanvas(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); c.style.width = `${src.width / stage.dpr}px`;
  $('canvas', log)?.remove(); $('.reply', log)?.remove(); log.append(c); setTimeout(() => { if (!$('.reply', log)) { const p = document.createElement('p'); p.className = 'reply'; p.textContent = 'Thanks, got it.'; log.append(p); } }, 1100);
};
addEventListener('paste', async (e) => { const f = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'))?.getAsFile(); if (f) receive(await createImageBitmap(f)); });

// ---- the match, seen from above: moves only while it is on screen
const cv = $('.pitch canvas'), cx = cv.getContext('2d');
const MOVES = [ // x, y at four moments of a loop
  [[.2, .5], [.3, .42], [.42, .5], [.3, .55]], [[.32, .2], [.46, .22], [.6, .18], [.42, .2]], [[.34, .8], [.48, .74], [.62, .8], [.44, .82]], [[.48, .45], [.6, .4], [.74, .46], [.56, .5]], [[.52, .66], [.66, .6], [.8, .66], [.6, .7]],
  [[.95, .5], [.95, .47], [.95, .52], [.95, .5]], [[.72, .3], [.7, .28], [.78, .3], [.74, .32]], [[.74, .68], [.74, .62], [.84, .62], [.76, .66]], [[.6, .5], [.68, .48], [.8, .52], [.66, .52]], [[.56, .3], [.56, .3], [.68, .28], [.58, .3]],
  [[.03, .5], [.03, .48], [.03, .5], [.03, .52]],
];
const mine = (n) => n < 5 || n === 10, BALL = [0, 3, 4, 2], match = { t: 0, last: 0 };
match.draw = (dt) => {
  match.t += dt; const b = cv.getBoundingClientRect(), k = stage.dpr, w = Math.round(b.width * k), h = Math.round(b.height * k); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const W = b.width, H = b.height, u = Math.min(W / 1200, H / 520), c = cx, X = (x) => 24 + x * (W - 48), Y = (y) => 24 + y * (H - 48);
  c.setTransform(k, 0, 0, k, 0, 0); for (let i = 0; i < 10; i++) { c.fillStyle = i % 2 ? '#3f8f4f' : '#469a57'; c.fillRect((i * W) / 10, 0, W / 10 + 1, H); }
  c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2.5; c.beginPath(); c.rect(X(0), Y(0), X(1) - X(0), Y(1) - Y(0)); c.moveTo(X(.5), Y(0)); c.lineTo(X(.5), Y(1)); c.moveTo(X(.5) + 60 * u, Y(.5)); c.arc(X(.5), Y(.5), 60 * u, 0, 7);
  c.rect(X(0), Y(.22), W * .13, Y(.78) - Y(.22)); c.rect(X(1) - W * .13, Y(.22), W * .13, Y(.78) - Y(.22)); c.rect(X(0), Y(.36), W * .05, Y(.64) - Y(.36)); c.rect(X(1) - W * .05, Y(.36), W * .05, Y(.64) - Y(.36)); c.stroke();
  const T = (match.t / 1700) % 4, i = Math.floor(T), f = T - i, e = f * f * (3 - 2 * f), at = (m) => { const p = m[i], q = m[(i + 1) % 4]; return [X(p[0] + (q[0] - p[0]) * e), Y(p[1] + (q[1] - p[1]) * e)]; }, r = Math.max(9, 17 * u);
  MOVES.forEach((m, n) => { const [x, y] = at(m); c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.arc(x + 2, y + 4, r, 0, 7); c.fill(); c.fillStyle = mine(n) ? '#fff' : '#111'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.fillStyle = mine(n) ? '#111' : '#fff'; c.font = `600 ${r}px "Segoe UI", system-ui, sans-serif`; c.textAlign = 'center'; c.fillText([6, 7, 11, 9, 10, 1, 4, 5, 3, 8, 1][n], x, y + r * .36); });
  const g = Math.min(1, Math.max(0, (f - .45) / .5)), p = at(MOVES[BALL[i]]), q = at(MOVES[BALL[(i + 1) % 4]]), bx = p[0] + r + (q[0] - p[0]) * g, by = p[1] + (q[1] - p[1]) * g;
  c.fillStyle = '#fff'; c.strokeStyle = '#111'; c.lineWidth = 2; c.beginPath(); c.arc(bx, by, r * .45, 0, 7); c.fill(); c.stroke();
};
stage.scenes.push(match); match.draw(1100); new IntersectionObserver(([e]) => { match.seen = e.isIntersecting; match.last = performance.now(); stage.wake(); }).observe(cv);

// ---- what each panel shows by itself when it arrives, drawn by the app
const NUMBERS = 7, S = (...a) => stage.shape(...a);
const line = (el, pts, n = 14) => { const out = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)], t = k / n, f = (j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); out.push(stage.at(el, f(0), f(1))); } return out; };
const loop = (el, fx, fy, rx, ry) => { const c = stage.at(el, fx, fy), k = stage.dpr, p = []; for (let i = 0; i <= 44; i++) { const a = -2.4 + (i / 44) * 6.75, r = 1 + .05 * Math.sin(i / 7) + i / 900; p.push({ x: c.x + Math.cos(a) * rx * k * r, y: c.y + Math.sin(a) * ry * k * r }); } return p; };
const box = (el, m = 6) => { const a = stage.at(el, 0, 0), b = stage.at(el, 1, 1), k = m * stage.dpr; return { a: { x: a.x - k, y: a.y - k / 2 }, b: { x: b.x + k, y: b.y + k / 2 } }; };
const phone = () => innerWidth < 760;
const SHOW = {
  start: { list: () => { const u = $('.under'); return [S('pen', BLUE, 7, { pts: line(u, [[0, 1.0], [.3, .95], [.62, 1.02], [1, .93], [.6, 1.1], [.35, 1.14]]), ms: 700 })]; } },
  draw: { tool: 'pen', list: () => { const p = $('.plan svg'); return [S('marker', YELLOW, 3, { pts: line(p, [[.15, .065], [.3, .06], [.42, .067]]), ms: 350 }), S('pen', RED, 4, { pts: loop(p, .167, .25, (p.clientWidth * .125), (p.clientHeight * .19)), ms: 500 }), S('arrow', RED, 4, { a: stage.at(p, .36, .46), b: stage.at(p, .265, .36) }), S('text', RED, phone() ? 1 : 4, { a: stage.at(p, .3, .46), text: 'Table here?' })]; } },
  hide: { tool: 'censor', list: () => [S('censor', RED, 4, { ...box($('.f-name b')) }), S('censor', RED, 4, { ...box($('.f-code b')) })] },
  number: { tool: 'sticker', list: () => { const p = $('.router svg'), n = (i, x) => S('sticker', RED, phone() ? 0 : 5, { a: stage.at(p, x, .3), kind: NUMBERS, num: i }); return [n(1, .438), n(2, .1), n(3, .302)]; } },
  snip: { list: () => { const d = $('.day--sat'); return [S('ellipse', RED, 4, { ...box(d, 0) })]; } },
  pause: { tool: 'arrow', list: () => [] },
  under: { list: () => { const u = $('.list ul'), r = $('.below'); return [S('ellipse', RED, 4, { a: stage.at(r, -.02, .06), b: stage.at(r, phone() ? .5 : .32, .96) }), S('text', RED, phone() ? 1 : 4, { a: stage.at(r, phone() ? .54 : .42, .2), text: 'Expires in May' })]; } },
};
const played = new Set(); let here = null;
const enter = (id, instant) => {
  const s = SHOW[id]; if (!s || !ov.open || stage.intro) return;
  if (s.tool && !stage.touch && !ov.interact && !ov.snip && !ov.textShape && !stage.mode) { if (s.tool === 'sticker') ov.stickerKind = NUMBERS; ov.setTool(s.tool); }
  if (!played.has(id)) { played.add(id); const l = s.list(); l.forEach((x) => { x.panel = id; }); stage.play(l, instant); }
};
const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { here = e.target.dataset.id; enter(here); } }, { threshold: .55 });
for (const id in SHOW) { const el = $(`#${id} .scene`) || $(`#${id}`); el.dataset.id = id; if (id !== 'start') io.observe(el); }
Object.assign(stage.on, {
  snip: receive, tool: lit, interact: lit, live: lit, open: (on) => { played.clear(); lit(); if (on && here && !stage.intro) setTimeout(() => enter(here), 300); },
  tour: () => { if (scrollY < innerHeight / 2) enter('start'); },
  width: () => { const again = [...played]; stage.finish?.(); ov.shapes = ov.shapes.filter((s) => !s.panel); ov.rebuild(); for (const id of again) stage.play(SHOW[id].list().map((s) => ({ ...s, panel: id })), true); },
});

// ---- opening: the bar in the middle, then in its place, then its own captions
async function open() {
  const seen = sessionStorage.getItem('inkpop'), quick = seen || !stage.animations() || scrollY > 40 || location.hash; sessionStorage.setItem('inkpop', '1');
  stage.intro = !quick; ov.start({ hint: false, pulse: !quick });
  if (stage.touch) { ov.interact = true; }
  if (quick) { html.classList.add('quick'); html.classList.remove('intro'); settle(); if (!seen && !(scrollY > 40)) ov.startTour(); else if (scrollY < 40) enter('start'); return; }
  const logo = $('.hero__logo'), b = logo.getBoundingClientRect(), to = { x: ov.bar.x, y: ov.bar.y }, cw = html.clientWidth, w = Math.min(cw * .72, 640), z = w / b.width, k = stage.dpr;
  const tall = ov.vertical, mid = tall ? { x: (stage.w - ov.bar.w) / 2, y: stage.h * .3 } : { x: (stage.w - ov.bar.w) / 2, y: stage.h * .56 };
  logo.style.transform = `translate(${(cw - w) / 2 - b.left}px, ${(tall ? innerHeight * .3 - b.height * z - 28 : innerHeight * .56 - b.height * z - 44) - b.top}px) scale(${z})`;
  ov.placeBar(Math.round(mid.x), Math.round(mid.y)); ov.dirty(); void logo.getBoundingClientRect(); html.classList.add('lift', 'drawn');
  let skip; const cut = new Promise((r) => { skip = r; }); for (const t of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(t, skip, { once: true, passive: true });
  await Promise.race([wait(1900), cut]);
  html.classList.remove('intro'); logo.style.transform = 'none';
  await stage.glide(mid, to, 850); html.classList.remove('lift'); logo.style.transform = ''; stage.intro = false; ov.saveBarPos();
  if (scrollY < 40) { ov.interact = false; ov.startTour(); } settle();
}
/** on a phone the page needs the finger to scroll: the app starts in its click-through mode */
function settle() { if (stage.touch && ov.tour === null) { ov.interact = false; ov.setInteract(true); ov.flash = null; ov.setCollapsed(true); } lit(); }
if (stage.touch) { const t = stage.on.tour; stage.on.tour = () => { settle(); t(); }; }

// ---- keyboard
const INK = ['#EF4444', '#F97316', '#FACC15', '#22C55E', '#3B82F6', '#A855F7', '#111111', '#FFFFFF'];
const NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Black', 'White'];
const USE = {
  Esc: ['close', 'Close', 'Closes InkPop. It keeps waiting in the tray.'],
  '-': ['line', 'Thinner', 'In the app the mouse wheel does it too.'], '=': ['line', 'Thicker', 'In the app the mouse wheel does it too.'],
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
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') pick(k); }); el.addEventListener('focus', () => pick(k)); el.addEventListener('click', () => { pick(k); run(k); });
    } else el.setAttribute('aria-hidden', 'true');
    div.append(el);
  }
  board.append(div);
}
pick('A');
let near = false; new IntersectionObserver(([e]) => { near = e.isIntersecting; }, { threshold: 0.4 }).observe(board);
window.addEventListener('keydown', (e) => {
  if (!near || e.key === 'Tab') return;
  const k = { Escape: 'Esc', Delete: 'Del', '+': '=', '=': '=', '-': '-', Shift: 'Shift' }[e.key] || e.key.toUpperCase(); if (keys[k]) pick(k);
}, true);


/** a key of the drawn keyboard does what the real one does */
function run(k) {
  const v = { Esc: 'Escape', Del: 'Delete', Tab: 'Tab', Z: { key: 'z', ctrlKey: true }, Y: { key: 'y', ctrlKey: true } }[k] || k.toLowerCase();
  if (k === 'Shift') return; if (k === 'D') { if (!ov.open) stage.launchApp(); return; } if (!ov.open && k === 'Esc') return;
  stage.press(v);
}
open();
window.inkpop = stage;
