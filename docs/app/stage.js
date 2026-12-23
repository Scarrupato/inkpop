// What Windows does for the app, done by the page: here the screen InkPop works on is the website itself.
import * as gx from './gfx.js';
import { Overlay } from './overlay.js';
import { SettingsWindow } from './settings.js';
import { Lang } from './lang.js';
import { paint } from './page.js';

const still = matchMedia('(prefers-reduced-motion: reduce)'), html = document.documentElement;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const GESTURE = 4;

export class Stage {
  constructor() {
    const $ = (s) => document.querySelector(s);
    this.web = true; this.sheet = $('.ink-sheet'); this.ui = $('.ink-ui'); this.panes = $('.ink-glass'); this.input = $('.ink-type'); this.color = $('.ink-color'); this.tray = $('.ink-tray');
    this.c = this.ui.getContext('2d'); this.screen = gx.newCanvas(1, 1); this.version = 0; this.glassAlpha = 1; this.list = []; this.on = {}; this.scenes = [];
    this.captions = { 2: 'Color and thickness. Right-click the page for a quick menu.' }; // here the wheel keeps scrolling the page
    this.st = { theme: 0, custom: gx.rgb(49, 46, 129), solid: false, fx: 0.5, fy: 0, vertical: false, live: true, startup: true, updates: true, lang: 'en', hotkey: 'Win+Shift+D' };
    this.lang = new Lang('en'); this.ov = new Overlay(this, this.st, this.lang); this.win = new SettingsWindow(this, this.st, this.lang);
    this.touch = matchMedia('(pointer: coarse)').matches; if (this.touch) Object.assign(this.st, { fx: 1, fy: 1 }); this.y = scrollY; this.run = 0;
    this.resize(); this.bind(); this.ov.tool = 'pen';
    new ResizeObserver(() => this.resize()).observe(html);
  }
  // ---- what the app asks of Windows
  scale() { return this.sc; }
  full() { return gx.R(0, 0, this.w, this.h); }
  workArea() { return this.full(); }
  animations() { return !still.matches; }
  deskVersion() { return this.version; }
  hotkeyText() { return this.st.hotkey; }
  /** the page as it looks now, painted when somebody needs its pixels */
  get desk() { const t = performance.now(); if (t - (this.painted || 0) > 12 || this.paintedY !== scrollY) { paint(this.screen, this.dpr); this.painted = performance.now(); this.paintedY = scrollY; } return this.screen; }
  /** "Static background": everything that moves on the page stops, so nothing has to be copied over it */
  grab() { return null; }
  behind(r) {
    const x = (r.x + r.w / 2) / this.dpr, y = (r.y + r.h / 2) / this.dpr; let v = 250;
    for (const e of [...document.querySelectorAll('main [data-lum]'), document.querySelector('header')]) { const b = e.getBoundingClientRect(); if (x >= b.left && x < b.right && y >= b.top && y < b.bottom) v = +(e.dataset.lum ?? 250); }
    return v;
  }
  /** asks for blurred glass under r in this frame; the app paints its tint and edges over it */
  glassAt(r, rad) { this.list.push([r, rad, this.glassAlpha]); return { css: true, behind: this.behind(r) }; }
  cursor(c) { if (c === this.cur) return; this.cur = c; html.classList.toggle('ink-cursor', !!c); html.style.setProperty('--ink-cursor', c || 'auto'); }
  async toClipboard(b) {
    this.changed('snip', b);
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise((r) => b.toBlob(r, 'image/png')) })]); return true; } catch { return false; }
  }
  async savePng(b) {
    const blob = await new Promise((r) => b.toBlob(r, 'image/png')), a = document.createElement('a'), p = (n) => String(n).padStart(2, '0'), d = new Date();
    a.href = URL.createObjectURL(blob); a.download = `InkPop_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  opened(on) { this.sheet.hidden = !on; this.tray.hidden = on; if (!on) this.cursor(''); this.changed('open', on); this.wake(); }
  openSettings() { this.win.open(); this.wake(); }
  closedSettings() { this.ov.afterSettings(); this.cursor(''); this.wake(); }
  pickColor(cur, done) { this.color.value = `#${(cur & 0xffffff).toString(16).padStart(6, '0')}`; this.color.oninput = () => done((0xff000000 | parseInt(this.color.value.slice(1), 16)) >>> 0); this.color.click(); }
  startText(s) { Object.assign(this.input.style, { left: `${s.a.x / this.dpr}px`, top: `${Math.max(0, s.a.y / this.dpr)}px` }); this.input.value = ''; this.typing = true; this.input.focus({ preventScroll: true }); }
  endText() { if (!this.typing) return; this.typing = false; this.input.value = ''; this.input.blur(); }
  changed(what, v) { this.on[what]?.(v); }
  get paused() { return this.ov.open && !this.ov.live; }

  // ---- size, scrolling, frames
  resize() {
    const dpr = Math.min(3, devicePixelRatio || 1), cw = html.clientWidth, ch = innerHeight, w = Math.round(cw * dpr), h = Math.round(ch * dpr); if (!w || !h || (w === this.w && h === this.h)) return;
    const wide = w !== this.w; Object.assign(this, { w, h, dpr, sc: dpr * (cw < 640 ? 0.9 : 1) });
    for (const c of [this.ui, this.screen]) { c.width = w; c.height = h; }
    for (const c of [this.ui, this.sheet]) { c.style.width = `${cw}px`; c.style.height = `${ch}px`; }
    this.sheet.style.top = `${scrollY}px`; this.ov.resize(w, h, this.sc);
    if (this.win.isOpen) this.win.place();
    if (wide && this.ov.open) this.changed('width');
    this.ov.need = true; this.wake();
  }
  scrolled() {
    const d = scrollY - this.y; if (!d) return; this.y = scrollY; this.sheet.style.top = `${scrollY}px`;
    this.ov.shift(0, -d * this.dpr, this.playing); if (this.ov.tour !== null && !this.intro) this.ov.endTour(); this.wake();
  }
  wake() { this.need = true; if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }
  frame(now) {
    this.raf = 0; let busy = false;
    if (!still.matches) for (const s of this.scenes) if (s.seen) { busy = true; if (!this.paused && now - s.last > 30) { s.draw(Math.min(100, now - s.last)); s.last = now; this.version++; } else if (this.paused) s.last = now; }
    if (this.tween) { busy = true; this.tween(now); }
    const { ov } = this; busy = ov.tick(performance.now()) || busy;
    if (this.need || ov.need) {
      this.need = false; this.list = []; ov.render(this.c); if (this.win.isOpen) this.win.render(this.c); this.paneSync();
      html.classList.toggle('ink-tool', ov.open && !ov.interact); html.classList.toggle('ink-snip', !!(ov.open && (ov.snip || ov.keysSheet || ov.pop) || this.win.isOpen));
    }
    if (busy) this.raf ||= requestAnimationFrame((t) => this.frame(t));
  }
  paneSync() {
    const box = this.panes, k = this.dpr;
    while (box.children.length < this.list.length) box.append(document.createElement('div'));
    [...box.children].forEach((e, i) => {
      const it = this.list[i]; e.hidden = !it; if (!it) return; const [r, rad, a] = it;
      e.style.cssText = `left:${r.x / k}px;top:${r.y / k}px;width:${r.w / k}px;height:${r.h / k}px;border-radius:${Math.min(rad, r.h / 2) / k}px;opacity:${a}`;
    });
  }
  /** slides the bar slowly, for the opening */
  glide(from, to, ms) {
    const { ov } = this, t0 = performance.now();
    return new Promise((done) => { this.tween = () => { const t = Math.min(1, (performance.now() - t0) / ms), e = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2; ov.placeBar(Math.round(from.x + (to.x - from.x) * e), Math.round(from.y + (to.y - from.y) * e)); ov.dirty(); if (t === 1) { this.tween = null; done(); } }; this.wake(); });
  }

  // ---- drawings made by the page, with the same code as the mouse
  shape(tool, color, width, o) { return { tool, color, width: width * Math.max(1, this.sc * 0.85), solid: this.st.solid, pts: [], a: null, b: null, text: '', kind: 0, num: 1, demo: true, ...o }; }
  /** a point inside an element, from 0 to 1 */
  at(el, fx, fy) { const b = el.getBoundingClientRect(); return { x: (b.left + b.width * fx) * this.dpr, y: (b.top + b.height * fy) * this.dpr }; }
  /** plays strokes one after the other; a click or a key ends the show and leaves the finished drawing */
  async play(strokes, instant) {
    this.finish?.(); const id = ++this.run, { ov } = this; let i = 0; this.playing = strokes;
    this.finish = () => { this.finish = null; this.run++; this.playing = []; ov.cur = null; ov.textShape = null; if (ov.open) strokes.slice(i).forEach((s) => ov.commit(s)); };
    if (instant || still.matches) { this.finish(); return; }
    for (; i < strokes.length; i++) {
      const s = strokes[i]; await wait(240); if (id !== this.run) return;
      if (s.tool === 'text') {
        ov.textShape = { ...s, text: '' }; for (const ch of s.text) { ov.textShape.text += ch; ov.dirty(); await wait(40); if (id !== this.run) return; }
        ov.textShape = null;
      } else if (s.tool !== 'sticker') {
        const start = performance.now(), ms = s.ms || 420;
        for (let t = 0; t < 1;) {
          t = Math.min(1, (performance.now() - start) / ms); const e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
          ov.cur = s.pts.length ? { ...s, pts: s.pts.slice(0, Math.max(1, Math.round(s.pts.length * e))) } : { ...s, b: { x: s.a.x + (s.b.x - s.a.x) * e, y: s.a.y + (s.b.y - s.a.y) * e } };
          ov.dirty(); await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); }); if (id !== this.run) return;
        }
        ov.cur = null;
      }
      ov.commit(s);
    }
    this.finish = null; this.playing = [];
  }
  /** a screenshot of one element, dragged by the page */
  async snipOf(el) {
    this.finish?.(); const { ov } = this, a = this.at(el, 0, 0), z = this.at(el, 1, 1), m = 10 * this.dpr, q = { x: Math.round(a.x - m), y: Math.round(a.y - m) }, e = { x: Math.round(z.x + m), y: Math.round(z.y + m) };
    ov.enterSnip(false); const id = ++this.run, start = performance.now(); ov.snip.start = q;
    for (let t = 0; t < 1 && !still.matches;) { t = Math.min(1, (performance.now() - start) / 650); const k = t * t * (3 - 2 * t); ov.snip.pos = { x: Math.round(q.x + (e.x - q.x) * k), y: Math.round(q.y + (e.y - q.y) * k) }; ov.dirty(); await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); }); if (id !== this.run || !ov.snip) return; }
    ov.snip.pos = e; ov.finishSnip();
  }
  launchApp() { const { ov } = this; if (ov.open) return; ov.start({ hint: !this.touch }); if (this.touch) ov.setInteract(true); }
  /** a button of the page picks a tool, or does what its key does */
  press(k) { this.finish?.(); if (!this.ov.open) this.launchApp(); if (this.ov.tour !== null) this.ov.endTour(); if (k === 'i') { this.ov.setInteract(!this.ov.interact); return; } if (this.ov.interact && !'f'.includes(k)) this.ov.setInteract(false); this.ov.key(typeof k === 'string' ? { key: k } : k); }

  // ---- input: the whole window, seen before the page sees it
  bind() {
    const { ov, win } = this, o = { capture: true }, pos = (e) => ({ x: Math.round(e.clientX * this.dpr), y: Math.round(e.clientY * this.dpr) });
    const link = (e) => e.target.closest?.('a, button:not(.below)');
    const modal = (p) => ov.snip || ov.keysSheet || ov.pop || ov.overUi(p.x, p.y);
    addEventListener('scroll', () => this.scrolled(), { passive: true });
    this.tray.addEventListener('click', () => this.launchApp());
    addEventListener('pointerdown', (e) => {
      this.eaten = false; this.mode = null; this.pointer = true; if (e.button === 1 || this.intro) return;
      const p = pos(e), eat = (mode) => { this.eaten = true; this.mode = mode; e.stopPropagation(); if (e.pointerType === 'mouse') try { html.setPointerCapture(e.pointerId); } catch { /* gone */ } };
      clearTimeout(this.unhover);
      if (win.isOpen) { win.move(p); win.down(p); eat('win'); return; }
      if (!ov.open) return;
      if (ov.tour !== null) { const l = ov.tourLayout(); if (gx.inside(l.card, p.x, p.y)) { ov.down(p); eat('ui'); return; } ov.endTour(); }
      if (e.button === 2) { if (ov.interact && !modal(p)) return; this.finish?.(); ov.rightDown(p); eat('menu'); return; }
      if (modal(p)) { this.finish?.(); if (e.pointerType !== 'mouse') ov.move(p); ov.down(p); eat('ui'); return; }
      if (ov.interact || (e.pointerType !== 'mouse' && !e.target.closest('.scene'))) return;
      this.link = link(e);
      if (this.link && (ov.tool === 'text' || ov.tool === 'sticker')) return;
      this.finish?.(); this.from = p; ov.down(p);
      if (this.link) this.mode = 'draw'; else eat('draw'); // a plain click on a link stays a click
    }, o);
    addEventListener('mousedown', (e) => { if (this.eaten || this.mode) e.preventDefault(); }, o);
    addEventListener('click', (e) => { if (this.eaten && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } }, o);
    addEventListener('dragstart', (e) => { if (ov.open && !ov.interact) e.preventDefault(); }, o);
    addEventListener('contextmenu', (e) => { if (this.eaten || win.isOpen) e.preventDefault(); }, o);
    addEventListener('pointermove', (e) => {
      if (this.intro) return; const p = pos(e);
      if (win.isOpen) { win.move(p); return; }
      if (!ov.open) return;
      if (this.mode === 'draw' && this.link && !this.eaten && Math.abs(p.x - this.from.x) + Math.abs(p.y - this.from.y) > GESTURE * this.dpr) this.eaten = true;
      const busy = this.mode || ov.dragging || ov.pillDown;
      if (!busy && ov.interact) { const over = !!modal(p); if (over !== ov.hit) { ov.hit = over; if (!over) ov.leave(); ov.dirty(); } if (!over) { this.cursor(''); return; } }
      const fine = ov.cur && this.mode && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const q of fine.length ? fine : [e]) ov.move(pos(q), e.shiftKey);
      if (!busy && ov.tour === null && !modal(p) && link(e)) this.cursor('pointer');
    }, o);
    const up = (e) => {
      const m = this.mode; this.mode = null;
      if (win.isOpen) win.up(); else if (ov.open && m) { if (m === 'draw' && this.link && !this.eaten) { ov.cur = null; ov.dirty(); } else ov.up(); }
      if (e.pointerType !== 'mouse') this.unhover = setTimeout(() => { ov.leave(); win.leave(); }, 1400);
    };
    addEventListener('pointerup', up, o); addEventListener('pointercancel', (e) => { if (this.mode === 'draw') { ov.cur = null; ov.dirty(); } up(e); }, o);
    html.addEventListener('pointerleave', () => { if (ov.open && !this.mode) ov.leave(); win.leave(); });
    addEventListener('wheel', (e) => { if (win.isOpen && (win.wheel(e.deltaY) || true)) e.preventDefault(); }, { passive: false });
    this.input.addEventListener('input', () => { if (ov.textShape) { ov.textShape.text = this.input.value; ov.dirty(); } });
    addEventListener('keydown', (e) => {
      if (e.isComposing || this.intro) return; const use = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.metaKey && e.shiftKey && e.code === 'KeyD') { if (ov.open) ov.close(); else this.launchApp(); use(); return; }
      if (win.isOpen) { if (win.key(e)) use(); return; }
      if (!ov.open) return;
      const el = document.activeElement, onPage = el && el !== document.body && el !== this.input, plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      if (e.key === 'Tab') { if (onPage || !this.pointer || ov.interact) { this.pointer = false; return; } }
      if (onPage && (e.key === 'Enter' || e.key === ' ')) return;
      if (ov.interact) { // the page has the keyboard, except for the letters printed on it
        if (plain && e.key.length === 1 && 'plarehtkcsfwi12345678?'.includes(e.key.toLowerCase())) { this.press(e.key.toLowerCase()); use(); } return;
      }
      if (ov.tour !== null && plain && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' '].includes(e.key)) return;
      if (!(e.shiftKey && e.key === 'Shift')) this.finish?.();
      if (ov.key(e)) use();
    }, o);
    addEventListener('keyup', () => win.keyup());
  }
}
