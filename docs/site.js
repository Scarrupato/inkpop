import { Stage } from './app/stage.js?v=5';
import { icon, newCanvas, G, BLACK, rgb } from './app/gfx.js?v=5';
import { prepare } from './app/page.js?v=5';

// the canvas needs the font before the first frame
await Promise.all([document.fonts.load('500 13px Quicksand'), document.fonts.load('700 13px Quicksand')]).catch(() => {});
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)], html = document.documentElement;
const stage = new Stage(), { ov } = stage; prepare();
const RED = 0xffef4444, BLUE = 0xff3b82f6, YELLOW = 0xfffacc15, wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- buttons that work the bar
const lit = () => { for (const b of $$('[data-key]')) { const t = { r: 'rect', e: 'ellipse', l: 'line' }[b.dataset.key]; b.classList.toggle('on', ov.open && (b.dataset.key === 'i' ? ov.interact : b.dataset.key === 'f' ? !ov.live : b.dataset.key === 'w' ? ov.board : b.dataset.key === 'v' ? ov.vertical : !!t && !ov.interact && ov.tool === t)); } };
for (const b of $$('[data-key]')) b.addEventListener('click', () => stage.press(b.dataset.key));
$('[data-settings]').addEventListener('click', () => { if (!ov.open) stage.launchApp(); ov.openSettings(); });
for (const b of $$('[data-look]')) b.addEventListener('click', () => {
  const v = b.dataset.look; if (!ov.open) stage.launchApp();
  if (v[0] === 't') stage.st.theme = +v[1]; else { stage.st.theme = 2; stage.st.custom = (0xff000000 | parseInt(v, 16)) >>> 0; }
  ov.afterSettings(); $$('[data-look]').forEach((x) => x.setAttribute('aria-pressed', x === b));
});
for (const b of $$('.below')) b.addEventListener('click', () => { b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true'); $('.count').textContent = `${$$('.below[aria-checked=true]').length} of 6`; });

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

// ---- one tab for each thing InkPop does. The example is simply there, drawn by the app; the bar stays the visitor's
const NUMBERS = 7, S = (...a) => stage.shape(...a), phone = () => innerWidth < 760;
const line = (el, pts, n = 14) => { const out = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)], t = k / n, f = (j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); out.push(stage.at(el, f(0), f(1))); } return out; };
const loop = (el, fx, fy, rx, ry) => { const c = stage.at(el, fx, fy), k = stage.dpr, p = []; for (let i = 0; i <= 44; i++) { const a = -2.4 + (i / 44) * 6.75, r = 1 + .05 * Math.sin(i / 7) + i / 900; p.push({ x: c.x + Math.cos(a) * rx * k * r, y: c.y + Math.sin(a) * ry * k * r }); } return p; };
const box = (el, m = 6) => { const a = stage.at(el, 0, 0), b = stage.at(el, 1, 1), k = m * stage.dpr; return { a: { x: a.x - k, y: a.y - k / 2 }, b: { x: b.x + k, y: b.y + k / 2 } }; };
/** a point of an inline drawing, in its own units */
const dot = (svg, x, y) => { const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()); return { x: p.x * stage.dpr, y: p.y * stage.dpr }; };
const TABS = {
  pen: { tool: 'pen', list: () => { const g = $('.words div'), w = g.clientWidth / 12, h = g.clientHeight / 8; return [S('pen', RED, 4, { pts: loop(g, 7 / 12, 2.53 / 8, w * 3.25, h * .5) })]; } },
  marker: { tool: 'marker', list: () => { const p = $('.rest'), r = p.getClientRects()[0], y = (r.top + r.height * .55) * stage.dpr, pts = []; for (let i = 0; i <= 20; i++) pts.push({ x: (r.left + (r.width * i) / 20) * stage.dpr, y: y + Math.sin(i / 3) * stage.dpr }); return [S('marker', YELLOW, 4, { pts })]; } },
  arrow: { tool: 'arrow', list: () => { const p = $('.chart svg'); return [S('arrow', RED, 5, { a: dot(p, 400, 90), b: dot(p, 572, 76) })]; } },
  shapes: { tool: 'rect', list: () => { const p = $('.seats svg'); return [S('rect', RED, 5, { a: dot(p, 412, 40), b: dot(p, 498, 202) })]; } },
  text: { tool: 'text', list: () => { const p = $('.plan svg'); return [S('text', RED, phone() ? 1 : 4, { a: dot(p, 285, 205), text: 'Table here?' })]; } },
  censor: { tool: 'censor', list: () => [S('censor', RED, 4, { ...box($('.f-name b')) }), S('censor', RED, 4, { ...box($('.f-code b')) })] },
  sticker: { tool: 'sticker', list: () => { const p = $('.router svg'), n = (i, x) => S('sticker', RED, phone() ? 0 : 5, { a: dot(p, x, 120), kind: NUMBERS, num: i }); return [n(1, 525), n(2, 120), n(3, 362)]; } },
  snip: { tool: 'pen', list: () => [S('ellipse', RED, 4, { ...box($('.day--sat'), 0) })] },
  static: { tool: 'arrow', list: () => [] },
  pointer: { through: true, list: () => { const r = $('.below'); return [S('ellipse', RED, 4, { a: stage.at(r, -.015, .04), b: stage.at(r, phone() ? .5 : .2, .96) }), S('text', RED, phone() ? 1 : 4, { a: stage.at(r, phone() ? .54 : .24, .22), text: 'Expires in May' })]; } },
  board: { tool: 'pen', list: () => [] },
  look: { list: () => [] },
};
const tabs = $$('[role=tab]'), kept = new Map(); let tab = 'pen';
const example = () => { if (ov.open) stage.put(TABS[tab].list()); };
/** drawings made on a tab stay with it */
function keep() {
  const b = $(`#p-${tab} .scene`).getBoundingClientRect(), k = stage.dpr, mine = [], rest = [];
  for (const s of ov.shapes) { const p = s.pts.length ? s.pts[s.pts.length >> 1] : s.b ? { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 } : s.a; (p.x >= b.left * k && p.x <= b.right * k && p.y >= b.top * k && p.y <= b.bottom * k ? mine : rest).push(s); }
  kept.set(tab, { shapes: mine, top: b.top * k }); ov.shapes = rest; ov.redoList = []; ov.cleared = null;
}
function show(id, use) {
  if (id !== tab) {
    if (ov.open) { ov.commitText?.(); if (!ov.live) ov.toggleLive(); keep(); }
    tab = id; for (const t of tabs) { const on = t.dataset.tab === id; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $(`#p-${t.dataset.tab}`).hidden = !on; }
    prepare(); const t = $(`#t-${id}`), row = t.parentNode; if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: t.offsetLeft - (row.clientWidth - t.offsetWidth) / 2, behavior: stage.animations() ? 'smooth' : 'auto' });
    if (ov.open) { const k = kept.get(id); if (k) { stage.put(k.shapes); const d = $(`#p-${id} .scene`).getBoundingClientRect().top * stage.dpr - k.top; if (d) { const all = ov.shapes; ov.shapes = k.shapes; ov.shift(0, d); ov.shapes = all; } ov.rebuild(); ov.dirty(); } else example(); }
    history.replaceState(null, '', `#${id}`);
  }
  if (!use) return; const t = TABS[id]; if (!ov.open) stage.launchApp();
  if (t.through) { ov.setInteract(true); if (stage.touch) ov.flash = null; } else { if (ov.interact) ov.setInteract(false); if (id === 'sticker') ov.stickerKind = NUMBERS; if (t.tool) ov.setTool(t.tool); }
  lit();
}
for (const t of tabs) { const c = $('canvas', t); icon(new G(c.getContext('2d'), 0), t.dataset.icon, 0, 0, 44, BLACK); t.addEventListener('click', () => show(t.dataset.tab, true)); }
$('.tabs').addEventListener('keydown', (e) => {
  const i = tabs.indexOf(document.activeElement), n = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (n === undefined || i < 0) return;
  e.preventDefault(); const t = tabs[(n + tabs.length) % tabs.length]; t.focus(); show(t.dataset.tab, true);
});
Object.assign(stage.on, {
  snip: receive, tool: lit, interact: lit, live: lit, board: lit, vertical: lit, open: (on) => { kept.clear(); if (on) example(); lit(); },
  resized: () => { kept.clear(); ov.shapes = ov.shapes.filter((s) => !s.demo); example(); },
});

// ---- opening: the bar alone, large, in the middle of the blurred page; then it goes where Windows keeps it
async function open() {
  const id = location.hash.slice(1), seen = sessionStorage.getItem('inkpop'), quick = !stage.animations() || scrollY > 40 || TABS[id] || document.hidden; sessionStorage.setItem('inkpop', '1');
  if (TABS[id]) show(id); ov.start({ hint: false, pulse: false }); if (stage.touch) ov.interact = true;
  if (!quick) {
    stage.intro = true; stage.zoomBar(0); html.classList.add('ready'); let skip; const cut = new Promise((r) => { skip = r; }); for (const t of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(t, skip, { once: true, passive: true });
    await Promise.race([wait(1300), cut]); html.classList.remove('intro'); await stage.barHome(900); stage.intro = false;
  }
  else { html.classList.add('quick'); if (TABS[id] && !stage.touch) show(id, true); }
  html.classList.remove('intro'); if (!seen && scrollY < 40) { ov.interact = false; ov.startTour(); } settle();
}
/** on a phone the page needs the finger to scroll: the app starts in its click-through mode */
function settle() { if (stage.touch && ov.tour === null) { ov.interact = false; ov.setInteract(true); ov.flash = null; ov.setCollapsed(true); } lit(); }
if (stage.touch) stage.on.tour = settle;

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
