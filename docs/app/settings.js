// The settings window: a port of src/settings_ui.rs. Text is laid out as GDI's DrawText does.
import * as gx from './gfx.js';
const { G, R, alpha, blend, lum, inflate, offset, inside, right, bottom, roundR, clamp, font, WHITE, BLACK } = gx;

const PRESETS = [0xff312e81, 0xff0f766e, 0xff6b21a8, 0xff9f1239, 0xff111827, 0xff475569, 0xfff5ecd7, 0xffcfe8fc];
const W96 = 560, H96 = 670, BAR96 = 32;
const T = Math.trunc;

export class SettingsWindow {
  constructor(stage, st, lang) { this.stage = stage; this.st = st; this.lang = lang; this.isOpen = false; }
  s(v) { return T(v * this.k); }
  get th() { return gx.theme(this.d.theme, this.d.custom); }
  get field() { const { th } = this; return blend(th.bar, th.fg, 0.07); }
  sr(x, y, w, h) { const r = R(this.s(x), this.s(y), this.s(w), this.s(h)); return this.lang.rtl ? R(this.s(W96) - r.x - r.w, r.y, r.w, r.h) : r; }

  open(below) {
    this.below = below; this.d = { ...this.st }; this.isOpen = true;
    this.hover = null; this.focus = null; this.combo = false; this.scroll = 0; this.drag = null; this.hotkey = this.st.hotkey; this.hint = this.lang.t('sShortcutHint');
    this.langIdx = this.lang.listIndex(this.st.lang);
    this.place();
  }
  place() {
    const a = this.stage.workArea(), sc = this.stage.scale();
    this.k = Math.min(sc, (a.w - 12 * sc) / W96, (a.h - 12 * sc) / (H96 + BAR96));
    this.layout(); this.x = T((a.w - this.s(W96)) / 2); this.y = T((a.h - this.h - this.s(BAR96)) / 2); this.backdrop = null; this.stage.wake();
  }
  close() { this.isOpen = false; this.stage.closedSettings(); }
  save() {
    Object.assign(this.st, { theme: this.d.theme, custom: this.d.custom, solid: this.d.solid, updates: this.d.updates, startup: this.d.startup, hotkey: this.hotkey, lang: this.lang.listCode(this.langIdx) });
    this.lang.set(this.st.lang); this.close();
  }

  layout() {
    const t = (k) => this.lang.t(k), b = this.lang.brandFont, px = (pt) => Math.round((pt * this.k * 96) / 72);
    const f = this.fonts = [font(px(10), false, b), font(px(10.5), true, b), font(px(15), true, b), font(px(10), false, b)];
    const tw = (s, i) => Math.ceil(gx.advance(s, f[i])) / this.k;
    this.cards = []; this.rules = []; this.texts = []; this.items = []; this.groups = [];
    const cx = 20, cw = 520, rx = cx + cw - 18, label = (s, x, y, w, h, i, muted) => this.texts.push({ s, r: this.sr(x, y, w, h), f: f[i], muted });
    const item = (id, r, s = '') => this.items.push({ id, r, s });
    const segs = (y, opts) => {
      const ws = opts.map(([, s]) => T(tw(s, 0)) + 28), total = ws.reduce((a, v) => a + v, 0) + 8; let x = rx - total + 4;
      this.groups.push(this.sr(rx - total, y, total, 40)); opts.forEach(([id, s], i) => { item(id, this.sr(x, y + 4, ws[i], 32), s); x += ws[i]; });
    };
    this.logo = this.sr(24, 20, 102, 26); label(t('sTitle'), 24, 52, 300, 20, 3, true);
    let y = 86, c = y;
    const rule = () => this.rules.push(y + 56);
    label(t('sLanguage'), cx + 18, y, 260, 56, 1); this.comboR = this.sr(rx - 230, y + 11, 230, 34); rule(); y += 56;
    label(this.lang.f('sStartupCheck', 'InkPop'), cx + 18, y, 400, 56, 1); item('startup', this.sr(rx - 44, y + 17, 44, 22)); this.startupRow = this.sr(cx, y, cw, 56); rule(); y += 56;
    label(t('sUpdates'), cx + 18, y, 400, 56, 1); item('updates', this.sr(rx - 44, y + 17, 44, 22)); this.updatesRow = this.sr(cx, y, cw, 56); y += 56;
    this.cards.push(this.sr(cx, c, cw, y - c)); y += 12; c = y;
    label(this.lang.f('sShortcut', 'InkPop'), cx + 18, y + 12, 460, 24, 1); this.edit = this.sr(cx + 18, y + 42, 300, 36);
    item('default', this.sr(cx + 328, y + 42, cw - 346, 36), t('sDefault')); this.hintR = this.sr(cx + 18, y + 84, cw - 36, 36); y += 128;
    this.cards.push(this.sr(cx, c, cw, y - c)); y += 12; c = y;
    label(t('sTheme'), cx + 18, y, 180, 56, 1); segs(y + 8, [['theme0', t('sDark')], ['theme1', t('sLight')], ['theme2', t('sCustom')]]); rule(); y += 56;
    PRESETS.forEach((_, i) => item(`swatch${i}`, this.sr(cx + 18 + i * 40, y + 12, 32, 32)));
    const mw = Math.max(90, T(tw(t('sMore'), 0)) + 32); item('more', this.sr(rx - mw, y + 12, mw, 32), t('sMore')); y += 56;
    this.cards.push(this.sr(cx, c, cw, y - c)); y += 12; c = y;
    label(t('sCensor'), cx + 18, y, 200, 56, 1); segs(y + 8, [['censor0', t('sPixel')], ['censor1', t('sSolid')]]); y += 56;
    this.cards.push(this.sr(cx, c, cw, y - c)); y += 22;
    const ws = Math.max(110, T(tw(t('sSave'), 1)) + 40), wc = Math.max(110, T(tw(t('sCancel'), 1)) + 40);
    label('InkPop 1.0', cx + 4, y, 180, 38, 3, true); item('save', this.sr(cx + cw - ws, y, ws, 38), t('sSave')); item('cancel', this.sr(cx + cw - ws - 10 - wc, y, wc, 38), t('sCancel'));
    this.w = this.s(W96); this.h = this.s(y + 60);
  }
  checked(id) {
    const { d } = this;
    if (id === 'startup' || id === 'updates') return d[id];
    if (id.startsWith('theme')) return d.theme === +id[5];
    if (id.startsWith('censor')) return d.solid === (id[6] === '1');
    return id.startsWith('swatch') && d.theme === 2 && PRESETS[+id[6]] === d.custom;
  }
  text(g, s, r, f, col, center, lines) {
    const c = g.c, rtl = this.lang.rtl, lh = Math.round(f.px * 1.25); gx.useFont(c, f); c.fillStyle = gx.css(col); c.direction = rtl ? 'rtl' : 'ltr';
    const ls = lines || [s]; let y = (lines ? r.y : r.y + T((r.h - lh) / 2)) + f.px;
    for (const l of ls) { const w = c.measureText(l).width; c.fillText(l, center ? r.x + (r.w - w) / 2 : rtl ? right(r) - w : r.x, y); y += lh; }
    c.direction = 'ltr';
  }

  render(c) {
    const { th, w, h } = this, bar = this.s(BAR96), dark = lum(th.bar) < 140, win = R(this.x, this.y, w, h + bar);
    if (!this.backdrop) this.backdrop = gx.blurred(this.below, R(this.x, this.y + bar, w, h), this.s(40), this.stage.full());
    const g = new G(c, 0), rad = this.s(8);
    c.save();
    c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = this.s(32); c.shadowOffsetY = this.s(12); g.fill(alpha(255, th.bar), roundR(win, rad)); c.shadowColor = 'transparent';
    c.clip(roundR(win, rad));
    // title bar, in the toolbar's own colors
    g.fillRect(th.bar, R(win.x, win.y, w, bar)); gx.appIcon(c, win.x + this.s(10), win.y + this.s(8), this.s(16));
    c.font = `400 ${this.s(12)}px ${this.lang.uiFont}`; c.fillStyle = gx.css(th.fg); c.fillText(`InkPop - ${this.lang.t('sTitle')}`, win.x + this.s(34), win.y + this.s(20));
    this.closeR = R(right(win) - this.s(46), win.y, this.s(46), bar);
    if (this.hover === 'x') g.fillRect(0xffc42b1c, this.closeR);
    const xx = this.closeR.x + this.closeR.w / 2, xy = win.y + bar / 2, q = this.s(5), xc = this.hover === 'x' ? WHITE : th.fg;
    g.lines(xc, Math.max(1, this.k), [[xx - q, xy - q], [xx + q, xy + q]], {}); g.lines(xc, Math.max(1, this.k), [[xx + q, xy - q], [xx - q, xy + q]], {});
    // glass
    if (this.backdrop) { c.save(); c.beginPath(); c.rect(win.x, win.y + bar, w, h); c.clip(); gx.paintBlur(c, this.backdrop); c.restore(); g.fillRect(alpha(gx.tintFor(th.bar, this.backdrop.behind, true), th.bar), R(win.x, win.y + bar, w, h)); }
    c.translate(this.x, this.y + bar);
    const line = dark ? alpha(34, WHITE) : alpha(26, BLACK), mix = (t) => blend(th.bar, th.fg, t);
    gx.lockup(c, this.logo.x, this.logo.y, this.logo.h, lum(th.bar) > 140 ? BLACK : WHITE);
    for (const r of this.cards) { const p = roundR(r, this.s(10)); g.fill(alpha(dark ? 18 : 150, WHITE), p); g.stroke(line, 1, p); }
    for (const y of this.rules) g.lines(line, 1, [[this.s(38), this.s(y)], [this.s(522), this.s(y)]], {});
    for (const r of this.groups) g.fill(alpha(dark ? 22 : 16, th.fg), roundR(r, this.s(9)));
    this.box(g, this.edit, this.focus === 'edit');
    for (const { id, r } of this.items) {
      const hot = this.hover === id, on = this.checked(id);
      if (/^(theme|censor)/.test(id)) { if (on || hot) g.fill(on ? th.accent : mix(0.14), roundR(r, this.s(7))); }
      else if (id === 'startup' || id === 'updates') {
        const k = r.h - this.s(6); g.fill(on ? th.accent : mix(hot ? 0.32 : 0.25), roundR(r, r.h / 2)); g.disc(on ? th.accentFg : WHITE, on ? right(r) - k - this.s(3) : r.x + this.s(3), r.y + this.s(3), k);
      } else if (id.startsWith('swatch')) {
        const d = hot && !on ? inflate(r, this.s(1)) : r, o = inflate(r, this.s(4)); g.disc(PRESETS[+id[6]], d.x, d.y, d.w); g.ring(mix(0.28), 1, d.x, d.y, d.w); if (on) g.ring(th.fg, this.s(2), o.x, o.y, o.w);
      } else if (id === 'save') g.fill(hot ? blend(th.fg, th.bar, 0.12) : th.fg, roundR(r, this.s(8)));
      else { const p = roundR(r, this.s(8)); g.fill(mix(hot ? 0.13 : 0.08), p); g.stroke(mix(0.16), 1, p); }
    }
    const muted = mix(0.62);
    for (const t of this.texts) this.text(g, t.s, t.r, t.f, t.muted ? muted : th.fg);
    this.text(g, this.typing || this.hotkey, R(this.edit.x + this.s(12), this.edit.y, this.edit.w - this.s(24), this.edit.h), this.fonts[1], th.fg);
    this.text(g, '', this.hintR, this.fonts[3], muted, false, gx.wrap(this.hint, this.fonts[3], this.hintR.w + this.fonts[3].px / 3));
    for (const { id, r, s } of this.items) if (s) this.text(g, s, r, this.fonts[id === 'save' || id === 'cancel' ? 1 : 0], id === 'save' ? th.bar : /^(theme|censor)/.test(id) && this.checked(id) ? th.accentFg : th.fg, true);
    // language list
    const cb = this.comboR; this.box(g, cb, this.focus === 'combo');
    const ax = this.lang.rtl ? cb.x + this.s(16) : right(cb) - this.s(16), ay = cb.y + cb.h / 2, a = this.s(4);
    g.lines(th.fg, Math.max(1.4, 1.6 * this.k), [[ax - a, ay - a / 2], [ax, ay + a / 2], [ax + a, ay - a / 2]]);
    this.text(g, this.lang.listName(this.langIdx), R(cb.x + this.s(12), cb.y, cb.w - this.s(24), cb.h), this.nameFont(this.langIdx), th.fg);
    c.restore();
    g.stroke(dark ? alpha(60, WHITE) : alpha(60, BLACK), 1, roundR(R(win.x + 0.5, win.y + 0.5, win.w - 1, win.h - 1), rad));
    if (this.combo) this.drawList(g);
  }
  nameFont() { return this.fonts[0]; }
  box(g, r, focus) { const { th } = this, p = roundR(r, this.s(8)); g.fill(this.field, p); g.stroke(focus ? th.accent : blend(th.bar, th.fg, 0.18), focus ? this.s(2) : 1, p); }
  listRect() { const cb = this.comboR, row = this.s(28), y = bottom(cb) + this.y + this.s(BAR96); return { row, n: 10, r: R(cb.x + this.x, y, cb.w, row * 10 + 2) }; }
  drawList(g) {
    const { row, n, r } = this.listRect(), { th } = this, c = g.c;
    g.fillRect(this.field, r); g.rect(blend(th.bar, th.fg, 0.35), 1, R(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1));
    for (let i = 0; i < n; i++) {
      const k = i + this.scroll, q = R(r.x + 1, r.y + 1 + i * row, r.w - 2, row), sel = k === this.listHot;
      if (sel) g.fillRect(th.accent, q); this.text(g, this.lang.listName(k), R(q.x + this.s(12), q.y, q.w - this.s(24), row), this.nameFont(k), sel ? th.accentFg : th.fg);
    }
    c.fillStyle = gx.css(alpha(110, th.fg)); const sh = (r.h - 8) * (n / 13); c.fill(roundR(R(right(r) - this.s(7), r.y + 4 + ((r.h - 8) * this.scroll) / 13, this.s(4), sh), this.s(2)));
  }

  local(e) { return [e.x - this.x, e.y - this.y - this.s(BAR96)]; }
  hit(e) {
    if (this.closeR && inside(this.closeR, e.x, e.y)) return 'x';
    const [x, y] = this.local(e);
    if (inside(this.comboR, x, y)) return 'combo'; if (inside(this.edit, x, y)) return 'edit';
    if (inside(this.startupRow, x, y)) return 'startup'; if (inside(this.updatesRow, x, y)) return 'updates';
    return this.items.find((i) => inside(inflate(i.r, this.s(2)), x, y))?.id ?? null;
  }
  setFocus(f) {
    if (this.focus === 'edit' && f !== 'edit') this.typing = '';
    if (f === 'edit' && this.focus !== 'edit') this.hint = this.lang.t('sPressNow');
    this.focus = f;
  }
  move(e) {
    if (this.drag) {
      this.x = this.drag.x + e.x - this.drag.e.x; this.y = Math.max(0, this.drag.y + e.y - this.drag.e.y); this.backdrop = null; this.stage.wake(); return;
    }
    if (this.combo) { const { r, row } = this.listRect(); this.listHot = inside(r, e.x, e.y) ? clamp(T((e.y - r.y - 1) / row), 0, 9) + this.scroll : this.listHot; this.stage.cursor('default'); this.stage.wake(); return; }
    const h = this.hit(e); if (h !== this.hover) { this.hover = h; this.stage.wake(); }
    this.stage.cursor(h === 'edit' ? 'text' : h && h !== 'x' && h !== 'combo' ? 'pointer' : 'default');
  }
  down(e) {
    this.stage.wake();
    if (this.combo) { const { r } = this.listRect(); this.combo = false; if (inside(r, e.x, e.y)) { this.move(e); this.langIdx = clamp(T((e.y - r.y - 1) / this.s(28)), 0, 9) + this.scroll; } return; }
    const h = this.hit(e);
    this.setFocus(h === 'edit' || h === 'combo' ? h : null);
    if (h) this.click(h); else if (inside(R(this.x, this.y, this.w, this.s(BAR96)), e.x, e.y)) this.drag = { e, x: this.x, y: this.y };
  }
  up() { this.drag = null; }
  leave() { this.hover = null; this.stage.wake(); }
  click(id) {
    const { d } = this;
    if (id === 'x' || id === 'cancel') this.close(); else if (id === 'save') this.save();
    else if (id === 'combo') this.toggleList(true);
    else if (id === 'startup' || id === 'updates') d[id] = !d[id];
    else if (id === 'default') { this.hotkey = 'Win+Shift+D'; this.hint = this.lang.t('sNewKey'); }
    else if (id === 'more') this.stage.pickColor(d.custom, (c) => { d.custom = c; d.theme = 2; this.stage.wake(); });
    else if (id.startsWith('theme')) d.theme = +id[5]; else if (id.startsWith('censor')) d.solid = id[6] === '1';
    else if (id.startsWith('swatch')) { d.custom = PRESETS[+id[6]]; d.theme = 2; }
  }
  toggleList(on) { this.combo = on; this.listHot = this.langIdx; this.scroll = clamp(this.langIdx - 4, 0, 3); }
  wheel(dy) { if (!this.combo) return false; this.scroll = clamp(this.scroll + Math.sign(dy), 0, 3); this.stage.wake(); return true; }
  key(e) {
    this.stage.wake(); const k = e.key;
    if (this.combo) {
      if (k === 'Escape') this.combo = false; else if (k === 'Enter') { this.langIdx = this.listHot; this.combo = false; }
      else if (k === 'ArrowDown' || k === 'ArrowUp') { this.listHot = clamp(this.listHot + (k === 'ArrowDown' ? 1 : -1), 0, 12); this.scroll = clamp(this.scroll, this.listHot - 9, this.listHot); }
      return true;
    }
    if (k === 'Escape') { this.close(); return true; }
    if (this.focus === 'edit' && k !== 'Tab') {
      const m = (e.metaKey ? 'Win+' : '') + (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '');
      if (['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'].includes(k)) { this.typing = `${m}…`; return true; }
      if (!m && !/^F\d+$/.test(k)) { this.hint = this.lang.t('sNeedMod'); return true; }
      const c = e.code; this.typing = ''; this.hotkey = m + (/^Key/.test(c) ? c.slice(3) : /^Digit/.test(c) ? c.slice(5) : k === ' ' ? 'Space' : k.replace('Arrow', '')); this.hint = this.lang.t('sNewKey'); return true;
    }
    if (k === 'Enter') { this.save(); return true; }
    if (k === 'Tab') { this.setFocus(this.focus === 'edit' ? 'combo' : 'edit'); return true; }
    if (this.focus === 'combo' && (k === ' ' || k === 'ArrowDown')) { this.toggleList(true); return true; }
    return true;
  }
  keyup() { if (this.typing) { this.typing = ''; this.stage.wake(); } }
}
