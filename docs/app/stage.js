// What Windows does for the app, done by the page: screen, mouse, keyboard, clipboard, files.
import * as gx from './gfx.js';
import { Overlay } from './overlay.js';
import { SettingsWindow } from './settings.js';
import { Desk, PLACES } from './desk.js';
import { Lang } from './lang.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class Stage {
  constructor(root) {
    this.root = root; this.layer = root.querySelector('.layer'); this.input = root.querySelector('.typing'); this.color = root.querySelector('.color'); this.launch = root.querySelector('.launch');
    this.c = this.layer.getContext('2d');
    this.d = new Desk(root.querySelector('.desk')); this.desk = this.d.canvas;
    this.st = { theme: 0, custom: gx.rgb(49, 46, 129), solid: false, fx: 0.5, fy: 0, vertical: false, live: true, startup: true, updates: true, lang: 'en', hotkey: 'Win+Shift+D' };
    this.lang = new Lang('en'); this.ov = new Overlay(this, this.st, this.lang); this.win = new SettingsWindow(this, this.st, this.lang);
    this.touch = matchMedia('(pointer: coarse)').matches; this.seeded = false; this.run = 0; this.listeners = [];
    this.resize(); this.bind();
    if (!this.touch) this.ov.start(); else this.opened(false);
    new ResizeObserver(() => this.resize()).observe(root);
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) { this.last = 0; this.wake(); if (!this.seeded && e.intersectionRatio > 0.2) { this.seeded = true; if (this.ov.open) this.seed(); } } }, { threshold: [0, 0.25] }).observe(root);
  }
  // ---- what the app asks of Windows
  scale() { return this.sc; }
  full() { return gx.R(0, 0, this.w, this.h); }
  workArea() { return gx.R(0, 0, this.w, this.h - Math.round(this.d.bar * this.d.k)); }
  animations() { return !still.matches; }
  deskVersion() { return this.d.version; }
  deskMoving() { return performance.now() - (this.d.movedAt || -1e4) < 400; }
  hotkeyText() { return this.st.hotkey; }
  grab() { const c = gx.newCanvas(this.w, this.h); c.getContext('2d').drawImage(this.desk, 0, 0); return c; }
  cursor(c) { if (this.layer.style.cursor !== c) this.layer.style.cursor = c; }
  async toClipboard(b) {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise((r) => b.toBlob(r, 'image/png')) })]); return true; } catch { return false; }
  }
  async savePng(b) {
    const blob = await new Promise((r) => b.toBlob(r, 'image/png')), a = document.createElement('a'), p = (n) => String(n).padStart(2, '0'), d = new Date();
    a.href = URL.createObjectURL(blob); a.download = `InkPop_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  opened(on) { this.launch.hidden = on; this.root.classList.toggle('is-open', on); if (!on && this.engaged) this.layer.focus({ preventScroll: true }); }
  openSettings() {
    const below = [this.desk], c = gx.newCanvas(this.w, this.h); this.ov.render(c.getContext('2d')); below.push(c); this.win.open(below); this.wake();
  }
  closedSettings() { this.ov.afterSettings(); this.cursor('default'); this.wake(); }
  pickColor(cur, done) { this.color.value = `#${(cur & 0xffffff).toString(16).padStart(6, '0')}`; this.color.oninput = () => done((0xff000000 | parseInt(this.color.value.slice(1), 16)) >>> 0); this.color.click(); }
  startText(s) { const k = this.layer.clientWidth / this.w; Object.assign(this.input.style, { left: `${s.a.x * k}px`, top: `${s.a.y * k}px` }); this.input.value = ''; this.typing = true; this.input.focus({ preventScroll: true }); }
  endText() { if (!this.typing) return; this.typing = false; this.input.value = ''; if (document.activeElement === this.input) this.layer.focus({ preventScroll: true }); }
  changed(what, v) { this.listeners.forEach((f) => f(what, v)); }

  // ---- size and frames
  resize() {
    const b = this.root.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(b.width * dpr), h = Math.round(b.height * dpr); if (!w || !h || (w === this.w && h === this.h)) return;
    const first = !this.w; this.w = w; this.h = h; this.dpr = dpr; this.sc = dpr * (b.width < 640 ? 0.9 : 1);
    this.layer.width = w; this.layer.height = h; this.d.resize(w, h, dpr);
    if (first && b.width < 640) this.st.fx = 0;
    this.ov.resize(w, h, this.sc);
    if (this.ov.open && this.fresh) this.seed(true);
    if (this.win.isOpen) { this.win.below = [this.desk]; this.win.place(); }
    this.ov.need = true; this.wake();
  }
  wake() { this.need = true; if (!this.raf && this.visible !== false) this.raf = requestAnimationFrame((t) => this.frame(t)); }
  frame(now) {
    this.raf = 0; if (!this.visible) return;
    if (!still.matches && now - (this.last || 0) > 48) { this.d.tick(this.last ? Math.min(100, now - this.last) : 16); this.last = now; }
    this.ov.tick(performance.now());
    if (this.need || this.ov.need) { this.need = false; this.ov.render(this.c); if (this.win.isOpen) this.win.render(this.c); }
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  // ---- drawings made by the page, with the same code as the mouse
  /** plays strokes one after the other; a click or a key ends the show and leaves the finished drawing */
  async play(strokes, instant) {
    const id = ++this.run, ov = this.ov; this.finish = () => { if (id === this.run) { this.run++; ov.cur = null; strokes.slice(i).forEach((s) => ov.commit(s)); } this.finish = null; };
    let i = 0;
    if (instant || still.matches) { this.finish(); return true; }
    for (; i < strokes.length; i++) {
      const s = strokes[i]; await wait(s.tool === 'sticker' ? 160 : 220); if (id !== this.run) return false;
      if (s.tool === 'text') {
        ov.textShape = { ...s, text: '' }; for (const ch of s.text) { ov.textShape.text += ch; ov.dirty(); await wait(45); if (id !== this.run) { ov.textShape = null; return false; } }
        ov.textShape = null;
      } else if (s.tool !== 'sticker') {
        const start = performance.now(), ms = s.ms || 420;
        for (let t = 0; t < 1;) {
          t = Math.min(1, (performance.now() - start) / ms); const e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
          ov.cur = s.tool === 'pen' || s.tool === 'marker' ? { ...s, pts: s.pts.slice(0, Math.max(1, Math.round(s.pts.length * e))) } : { ...s, b: { x: s.a.x + (s.b.x - s.a.x) * e, y: s.a.y + (s.b.y - s.a.y) * e } };
          ov.dirty(); await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); }); if (id !== this.run) return false;
        }
        ov.cur = null;
      }
      ov.commit(s);
    }
    this.finish = null; return true;
  }
  shape(tool, color, width, o) { const k = this.sc; return { tool, color, width: width * Math.max(1, k * 0.85), solid: this.st.solid, pts: [], a: null, b: null, text: '', kind: 0, num: 1, ...o }; }
  at(p, dx = 0, dy = 0) { const q = this.d.toScreen(p), k = this.d.k; return { x: Math.round((q.x + dx) * k), y: Math.round((q.y + dy) * k) }; }
  /** the plan already on the map when the page opens: the route, and a note on the last stop */
  async seed(instant) {
    const BLUE = 0xff3b82f6, RED = 0xffef4444, P = PLACES, pts = [], ph = this.d.phone;
    this.fresh = true; this.ov.shapes.length = 0; this.ov.redoList = []; this.ov.rebuild();
    const ctl = [P.station, { x: 735, y: 470 }, { x: 800, y: 360 }, P.market, { x: 975, y: 335 }, { x: 1035, y: 385 }, { x: 1092, y: 418 }];
    for (let i = 0; i < ctl.length - 1; i++) for (let n = 0; n < 14; n++) { // Catmull-Rom through the stops
      const [a, b, c, d] = [ctl[Math.max(0, i - 1)], ctl[i], ctl[i + 1], ctl[Math.min(ctl.length - 1, i + 2)]], t = n / 14, f = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3); pts.push(this.at({ x: f('x'), y: f('y') }));
    }
    const ring = [], c = P.lido; for (let i = 0; i <= 44; i++) { const a = -2.4 + (i / 44) * 6.75, r = 1 + 0.05 * Math.sin(i / 7) + i / 900; ring.push(this.at({ x: c.x + 4 + Math.cos(a) * 78 * r, y: c.y + 14 + Math.sin(a) * 62 * r })); }
    const note = ph ? this.at({ x: c.x - 235, y: c.y + 205 }) : this.at({ x: c.x - 40, y: c.y + 215 });
    note.x = Math.min(note.x, this.w - Math.round(180 * this.sc)); // keep the words on the screen
    const list = [this.shape('pen', BLUE, 5, { pts, ms: 900 }), this.shape('pen', RED, 4, { pts: ring, ms: 520 })];
    if (!ph) list.push(this.shape('arrow', RED, 4, { a: this.at({ x: c.x + 45, y: c.y + 205 }), b: this.at({ x: c.x + 22, y: c.y + 92 }), ms: 260 }), this.shape('text', RED, 4, { a: note, text: 'Bring a towel' }));
    await this.play(list, instant);
  }
  /** the buttons under the demo: the app does it by itself, once */
  async show(what) {
    const ov = this.ov; this.finish?.(); this.engaged = true; if (!this.seeded) { this.seeded = true; this.seed(true); } this.fresh = false;
    if (this.win.isOpen) this.win.close();
    if (!ov.open) ov.start({ hint: false, pulse: false });
    if (ov.tour !== null) ov.endTour(); if (ov.keysSheet) ov.toggleKeys(); if (ov.snip) ov.cancelSnip(); ov.closePop();
    this.root.classList.add('by-mouse'); this.layer.focus({ preventScroll: true });
    if (what === 'number' || what === 'snip') this.d.recentre();
    if (what === 'hide') { ov.setTool('censor'); const r = this.d.phoneRect, k = this.d.k; await this.play([this.shape('censor', ov.color, 4, { a: { x: Math.round(r.x * k), y: Math.round(r.y * k) }, b: { x: Math.round((r.x + r.w) * k), y: Math.round((r.y + r.h) * k) }, ms: 480 })]); }
    if (what === 'number') { ov.stickerKind = gx.NUMBER; ov.setTool('sticker'); const n = ov.nextNumber(); await this.play(Object.values(PLACES).map((p, i) => this.shape('sticker', 0xffef4444, 4, { a: this.at(p, 0, 24), kind: gx.NUMBER, num: n + i }))); }
    if (what === 'use') ov.setInteract(true);
    if (what === 'pause') ov.toggleLive();
    if (what === 'look') this.openSettings();
    if (what === 'tour') ov.startTour();
    if (what === 'snip') {
      const q = this.at({ x: PLACES.lido.x - 150, y: PLACES.lido.y - 90 }), e = this.at({ x: PLACES.lido.x + 175, y: PLACES.lido.y + 140 }), end = { x: Math.min(e.x, this.w - 12), y: e.y }; ov.enterSnip(false);
      const id = ++this.run, start = performance.now(); ov.snip.start = q;
      for (let t = 0; t < 1 && !still.matches;) { t = Math.min(1, (performance.now() - start) / 620); const m = t * t * (3 - 2 * t); ov.snip.pos = { x: Math.round(q.x + (end.x - q.x) * m), y: Math.round(q.y + (end.y - q.y) * m) }; ov.dirty(); await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); }); if (id !== this.run || !ov.snip) return; }
      ov.snip.pos = end; ov.finishSnip();
    }
  }

  // ---- input
  pos(e) { const b = this.layer.getBoundingClientRect(); return { x: Math.round(((e.clientX - b.left) * this.w) / b.width), y: Math.round(((e.clientY - b.top) * this.h) / b.height) }; }
  /** the map gets the mouse when InkPop is closed or in pointer mode */
  below(p) { const { ov } = this; if (this.win.isOpen) return false; if (!ov.open) return true; if (!ov.interact || ov.dragging || ov.pillDown) return false; const over = ov.overUi(p.x, p.y); if (over !== ov.hit) { ov.hit = over; if (!over) ov.leave(); ov.dirty(); } return !over; }
  bind() {
    const el = this.layer, { ov, win, d } = this, k = () => d.k;
    this.launch.querySelector('button').addEventListener('click', () => this.launchApp());
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.button === 1) return; this.engaged = true; this.root.classList.add('by-mouse'); this.finish?.();
      if (!this.typing) el.focus({ preventScroll: true });
      const p = this.pos(e); clearTimeout(this.unhover); this.fresh = false;
      if (this.below(p)) {
        const x = p.x / k(), y = p.y / k(); if (d.hitTray(x, y)) { if (ov.open) ov.setInteract(false); else this.launchApp(); return; }
        if (e.pointerType === 'mouse' || ov.open) { d.down(x, y); el.setPointerCapture(e.pointerId); this.cursor('grabbing'); } return;
      }
      el.setPointerCapture(e.pointerId);
      if (win.isOpen) { win.move(p); win.down(p); return; }
      if (e.button === 2) { ov.rightDown(p); return; }
      if (e.pointerType !== 'mouse') ov.move(p);
      ov.down(p);
    });
    el.addEventListener('pointermove', (e) => {
      this.over = true;
      const fine = ov.cur && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const q of fine.length ? fine : [e]) {
        const p = this.pos(q);
        if (d.drag || this.below(p)) this.cursor(d.move(p.x / k(), p.y / k())); else if (win.isOpen) win.move(p); else ov.move(p, e.shiftKey);
      }
    });
    const up = (e) => {
      if (d.drag) { d.up(); this.cursor('grab'); } else if (win.isOpen) win.up(); else if (ov.open) ov.up();
      if (e.pointerType !== 'mouse') this.unhover = setTimeout(() => { ov.leave(); win.leave(); }, 1400);
      if (this.typing) this.input.focus({ preventScroll: true });
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', () => { this.over = false; this.engaged = document.activeElement === el && this.engaged; this.wheeling = false; if (ov.open && !ov.dragging && !ov.cur) ov.leave(); if (win.isOpen) win.leave(); });
    el.addEventListener('pointerdown', () => { this.wheeling = true; });
    el.addEventListener('wheel', (e) => {
      if (!this.wheeling || e.ctrlKey) return; // the page scrolls until the demo is in use
      const dy = e.deltaMode ? e.deltaY * 40 : e.deltaY, p = this.pos(e); let used;
      if (win.isOpen) used = win.wheel(dy); else if (this.below(p)) used = ov.open && d.zoom(dy, p.x / k(), p.y / k()); else if (ov.interact || ov.snip) used = false; else used = ov.wheel(-dy * 1.2);
      if (used) e.preventDefault();
    }, { passive: false });
    this.input.addEventListener('input', () => { if (ov.textShape) { ov.textShape.text = this.input.value; ov.dirty(); } });
    const key = (e) => {
      if (e.isComposing) return;
      if (e.metaKey && e.shiftKey && e.code === 'KeyD') { e.preventDefault(); this.launchApp(); return; }
      if (!ov.open && !win.isOpen) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.launchApp(); } return; }
      if (e.key === 'Tab' && !win.isOpen && !this.engaged) return; // keyboard users can always leave
      if (e.key === 'Escape' && ov.interact && !win.isOpen) { ov.setInteract(false); e.preventDefault(); return; }
      this.finish?.();
      if (win.isOpen ? win.key(e) : ov.key(e)) { e.preventDefault(); e.stopPropagation(); }
    };
    el.addEventListener('keydown', key); this.input.addEventListener('keydown', key); this.root.addEventListener('keyup', () => win.keyup());
    // like the app, single keys work with the mouse over the screen, even before the first click
    window.addEventListener('keydown', (e) => { if (this.over && document.activeElement === document.body && !e.ctrlKey && !e.metaKey && !['Tab', ' ', 'Escape', 'PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp'].includes(e.key)) key(e); });
    el.addEventListener('blur', () => { if (!this.typing) this.root.classList.remove('by-mouse'); if (!this.typing) this.engaged = false; });
  }
  launchApp() {
    const { ov } = this; if (ov.open) { if (ov.interact) ov.setInteract(false); else ov.close(); return; }
    ov.start({ hint: !this.d.phone }); this.layer.focus({ preventScroll: true }); if (!this.first) { this.first = true; this.seed(); }
  }
}
