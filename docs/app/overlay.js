// The drawing layer: a port of src/overlay.rs and src/toast.rs. Same layout numbers, same states, same
// texts, so the page shows the app itself. `stage` is what Windows is for the app: the screen below
// (stage.desk), the cursor, the clipboard and the settings window.
import * as gx from './gfx.js?v=3';
const { G, R, rnd, rgb, alpha, lum, blend, inflate, offset, inside, right, bottom, union, intersect, clamp, roundR, icon, sticker, measure, text, textIn, wrap, font, WHITE, BLACK, NUMBER, STICKERS } = gx;

const PALETTE = [0xffef4444, 0xfff97316, 0xfffacc15, 0xff22c55e, 0xff3b82f6, 0xffa855f7, 0xff111111, 0xffffffff];
export const TOOLS = ['pen', 'line', 'arrow', 'rect', 'ellipse', 'marker', 'text', 'censor', 'sticker'];
const LETTERS = { pen: 'P', line: 'L', arrow: 'A', rect: 'R', ellipse: 'E', marker: 'H', text: 'T', censor: 'C', sticker: 'K' };
const WIDTHS = [2, 4, 7, 11, 16];
const GROUPS = [
  [['pointer'], ['tool', 'pen'], ['tool', 'marker'], ['tool', 'arrow'], ['shapes'], ['tool', 'text'], ['tool', 'censor'], ['stickers']],
  [['style'], ['undo']], [['snip'], ['more']], [['collapse'], ['close']],
];
const TOUR = [['tourWelcome', []], ['tourTools', ['tool', 'shapes', 'stickers']], ['tourStyle', ['style']], ['tourPointer', ['pointer']], ['tourSnip', ['snip']], ['tourMore', ['more']], ['tourEnd', []]];
const ASK = 100, NOTE = 101, SHUTTER_MS = 320;
const T = Math.trunc;
const isShape = (t) => t === 'line' || t === 'rect' || t === 'ellipse';
const norm = (a, b) => R(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const act = (type, v) => ({ type, v });
const effWidth = (s) => (s.tool === 'marker' ? s.width * 4 + 8 : s.width);
const headLen = (s) => Math.max(s.width * 4.5, 16);
const fontPx = (s) => 16 + s.width * 3;
const stickerSize = (w) => 30 + w * 4;

export class Overlay {
  constructor(stage, settings, lang) {
    this.stage = stage; this.st = settings; this.lang = lang;
    this.tool = 'arrow'; this.colorIdx = 0; this.width = 4; this.collapsed = false; this.lastShape = 'rect'; this.stickerKind = 0;
    this.open = false; this.toast = null;
  }
  t(k) { return this.lang.t(k); }
  s(v) { return rnd(v * this.scale); }
  get color() { return PALETTE[this.colorIdx]; }
  get curWidth() { return this.width * Math.max(1, this.scale * 0.85); }
  get full() { return R(0, 0, this.w, this.h); }
  get hotkey() { return this.stage.hotkeyText(); }

  // ---------------------------------------------------------- opening, size
  resize(w, h, scale) {
    const old = this.scale;
    this.w = w; this.h = h; this.scale = scale; this.mr = this.full;
    const c = this.stage.sheet; c.width = w; c.height = h; // shown by the page, under the bar
    this.canvas = c; this.cx = c.getContext('2d');
    if (this.shapes && old && old !== scale) this.shapes.length = 0;
    this.fonts();
    if (!this.open) return;
    this.pop = null; this.cur = null; this.ghost = null;
    if (!this.live) this.shot = this.stage.grab();
    this.rebuild(); this.layoutToolbar(); this.dirty();
  }
  fonts() {
    const b = this.lang.brandFont;
    this.tipFont = font(this.s(13), false, b); this.tourFont = font(this.s(14), false, b); this.uiBold = b; this.textFam = this.lang.uiFont;
  }
  start({ snip = false, hint = true, tour = false, pulse = true } = {}) {
    if (this.open) return;
    Object.assign(this, {
      open: true, shapes: [], redoList: [], cleared: null, cur: null, textShape: null, board: false, visible: true, live: this.st.live,
      hover: -1, hoverGrip: false, hoverPill: false, dragging: false, dragOff: null, pillDown: null, pillDragging: false,
      snip: null, flash: null, pulse: 0, interact: false, hit: true, shutter: null, pop: null, popHover: -1, keysSheet: false,
      ghost: null, slide: null, showHint: hint, mouse: null, tour: null, tourHover: -1, vertical: this.st.vertical, glass: new Map(),
    });
    this.th = gx.theme(this.st.theme, this.st.custom);
    this.shot = this.live ? null : this.stage.grab();
    this.fonts(); this.rebuild(); this.layoutToolbar();
    this.pulseStart = pulse && this.stage.animations() ? performance.now() : 0;
    if (this.pulseStart) this.pulse = 1;
    if (snip) this.enterSnip(true); else if (tour) this.startTour();
    this.stage.opened?.(true); this.dirty();
  }
  close() {
    if (!this.open) return;
    this.endTextInput(); this.open = false; this.textShape = null; this.cur = null; this.stage.opened?.(false); this.stage.cursor('default'); this.dirty();
  }
  dirty() { this.need = true; this.stage.wake(); }
  /** moves time-based states on; returns true while something is animating */
  tick(now) {
    let busy = false;
    if (this.open) {
      if (this.pulseStart) {
        const t = now - this.pulseStart, p = t < 400 ? 1 : 1 - (t - 400) / 700;
        this.pulse = Math.max(0, p); if (p <= 0) this.pulseStart = 0; this.need = busy = true;
      }
      if (this.flash) { if (now > this.flashEnd) { this.flash = null; this.need = true; } else busy = true; }
      if (this.shutter) { if (now - this.shutter.start > SHUTTER_MS) this.shutter = null; this.need = busy = true; }
      if (this.closeAt && now > this.closeAt) { this.closeAt = 0; this.close(); } else if (this.closeAt) busy = true;
      if (this.slide) {
        const { from, to, start } = this.slide, t = Math.min(1, (now - start) / 180), e = 1 - (1 - t) ** 3;
        this.placeBar(from.x + T((to.x - from.x) * e), from.y + T((to.y - from.y) * e));
        if (t >= 1) { this.slide = null; this.saveBarPos(); }
        this.need = busy = true;
      }
      if (this.live && this.stage.deskVersion() !== this.seen && now - (this.seenAt || 0) > 140) {
        this.seen = this.stage.deskVersion(); this.seenAt = now;
        if (this.shapes.some((s) => s.tool === 'censor' && !s.solid)) { this.rebuild(); this.need = true; }
      }
    }
    if (this.toast) {
      const el = now - this.toast.start, end = 160 + 1700 + (this.toast.anim ? 110 : 0);
      if (el > end) this.toast = null;
      if (!this.toast || el < 160 || el > 1860) this.need = true;
      busy = true;
    }
    return busy;
  }

  // ---------------------------------------------------------- canvas
  rebuild() {
    const c = this.cx;
    c.clearRect(0, 0, this.w, this.h);
    if (this.board) { c.fillStyle = '#fff'; c.fillRect(0, 0, this.w, this.h); } else if (this.shot) c.drawImage(this.shot, 0, 0);
    for (const s of this.shapes) this.drawShape(new G(c), s, this.pixelate(s));
    this.glass?.clear();
  }
  commit(s) {
    this.drawShape(new G(this.cx), s, this.pixelate(s));
    this.shapes.push(s); this.redoList = []; this.cleared = null; this.glass.clear(); this.dirty(); this.stage.changed?.('draw', s.tool);
  }
  commitText() {
    const tx = this.textShape; if (!tx) return;
    this.textShape = null; this.endTextInput();
    if (tx.text.trim()) this.commit(tx); else this.dirty();
  }
  undo() {
    if (this.textShape) { this.textShape = null; this.endTextInput(); this.dirty(); return; }
    if (this.shapes.length) this.redoList.push(this.shapes.pop());
    else if (this.cleared) { this.shapes = this.cleared; this.cleared = null; } else return;
    this.rebuild(); this.dirty();
  }
  redo() { const s = this.redoList.pop(); if (!s) return; const keep = this.redoList; this.commit(s); this.redoList = keep; }
  clearAll() {
    this.textShape = null; this.endTextInput();
    if (!this.shapes.length) return;
    this.cleared = this.shapes; this.shapes = []; this.redoList = []; this.rebuild();
    this.showFlash(this.lang.f('cleared', 'Ctrl+Z'));
  }
  sources() { return this.board || this.shot ? [this.canvas] : [this.stage.desk, this.canvas]; }
  /** the page scrolled: drawings go with it */
  shift(dx, dy, more = []) {
    const pts = new Set();
    for (const s of [...this.shapes, ...this.redoList, ...(this.cleared || []), ...more, this.cur, this.textShape]) if (s) for (const p of [s.a, s.b, ...s.pts]) if (p) pts.add(p);
    for (const p of pts) { p.x += dx; p.y += dy; }
    if (pts.size) { this.rebuild(); this.dirty(); }
  }
  composite(rr) {
    const out = gx.newCanvas(rr.w, rr.h), c = out.getContext('2d');
    for (const src of this.sources()) c.drawImage(src, -rr.x, -rr.y);
    return out;
  }
  async copy(area = this.mr) {
    this.commitText();
    const b = this.composite(area);
    if (this.stage.animations()) this.shutter = { area, start: performance.now() };
    this.dirty();
    if (await this.stage.toClipboard(b)) this.showToast(b, this.t('copied'), this.t('pasteHint'), area);
    else if (this.open) this.showFlash(this.t('copied') + ' ✗');
    this.stage.changed?.('copy');
  }
  async save() {
    this.commitText();
    const b = this.composite(this.mr);
    await this.stage.savePng(b);
    this.showToast(b, this.lang.f('saved', 'InkPop'), '', null);
  }
  showFlash(msg) { this.flash = msg; this.flashEnd = performance.now() + 1800; this.dirty(); }

  // ---------------------------------------------------------- click-through, live
  setInteract(on) {
    if (on === this.interact) return;
    if (on) {
      if (!this.live) this.toggleLive();
      this.commitText(); this.cur = null; this.snip = null;
      if (this.board) this.toggleBoard();
      this.keysSheet = false; this.visible = true; this.interact = true; this.hit = true;
      this.showFlash(this.lang.f('interactOn', this.hotkey));
    } else { this.interact = false; this.hit = true; this.flash = null; }
    this.hover = -1; this.stage.changed?.('interact', on); this.dirty();
  }
  /** in click-through mode only the toolbar catches the mouse */
  overUi(x, y) { return this.visible && (inside(inflate(this.box, this.s(4)), x, y) || (this.pop && inside(this.pop.r, x, y))); }
  toggleLive() {
    if (!this.live) { this.live = true; this.shot = null; this.showFlash(this.t('liveOn')); }
    else { this.setInteract(false); this.shot = this.stage.grab(); this.live = false; this.showFlash(this.t('liveOff')); }
    this.rebuild(); this.st.live = this.live; this.stage.changed?.('live', this.live); this.dirty();
  }
  toggleBoard() { this.board = !this.board; this.rebuild(); this.dirty(); this.stage.changed?.('board'); }

  // ---------------------------------------------------------- shapes
  censorRect(s) { return intersect(norm(s.a, s.b), this.full); }
  pixelate(s) {
    if (s.tool !== 'censor' || s.solid) return null;
    const r = this.censorRect(s); if (r.w < 1 || r.h < 1) return null;
    const blk = Math.max(this.s(10), Math.min(this.s(22), T(Math.min(r.w, r.h) / 5)));
    const w = Math.max(1, T((r.w + blk - 1) / blk)), h = Math.max(1, T((r.h + blk - 1) / blk));
    const sm = gx.newCanvas(w, h), c = sm.getContext('2d'); c.imageSmoothingQuality = 'high';
    for (const src of this.sources()) c.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, w, h);
    return sm;
  }
  textFont(s) { return font(fontPx(s), true, this.textFam); }
  textLines(s) {
    const f = this.textFont(s);
    return s.text.split('\n').map((l, i) => ({ l, x: s.a.x + f.px / 6, y: s.a.y + f.px * (1.079 + i * 1.33), w: gx.advance(l, f) * 1.03 })); // GDI+ spaces outlined text 3 % wider
  }
  drawShape(g, s, px) {
    const w = effWidth(s), c = s.tool === 'marker' ? alpha(105, s.color) : s.color, o = { round: true };
    switch (s.tool) {
      case 'pen': case 'marker':
        if (s.pts.length === 1) g.disc(c, s.pts[0].x - w / 2, s.pts[0].y - w / 2, w); else g.lines(c, w, s.pts.map((p) => [p.x, p.y])); break;
      case 'line': g.lines(c, w, [[s.a.x, s.a.y], [s.b.x, s.b.y]]); break;
      case 'arrow': this.drawArrow(g, c, w, headLen(s), s.a, s.b); break;
      case 'rect': g.rect(c, w, norm(s.a, s.b), o); break;
      case 'ellipse': { const r = norm(s.a, s.b); g.ring(c, w, r.x, r.y, r.w, r.h); break; }
      case 'censor': {
        const r = this.censorRect(s); if (r.w < 1 || r.h < 1) return;
        if (px && !s.solid) { const k = g.c; k.save(); k.imageSmoothingEnabled = false; k.clearRect(r.x, r.y, r.w, r.h); k.drawImage(px, r.x, r.y, r.w, r.h); k.restore(); } else g.fillRect(rgb(14, 14, 16), r); break;
      }
      case 'sticker': sticker(g, s.kind, s.a.x, s.a.y, stickerSize(s.width), s.color, s.num, 1, this.textFam); break;
      case 'text': {
        if (!s.text) return;
        const k = g.c, f = this.textFont(s); gx.useFont(k, f); k.lineJoin = 'round'; k.lineWidth = Math.max(3, f.px / 7); k.setLineDash([]);
        k.strokeStyle = lum(s.color) > 150 ? 'rgba(0,0,0,.824)' : 'rgba(255,255,255,.902)'; k.fillStyle = gx.css(s.color);
        const ls = this.textLines(s); const sp = (l) => { k.letterSpacing = `${(l.w * 0.03) / 1.03 / Math.max(1, l.l.length)}px`; };
        ls.forEach((l) => { sp(l); k.strokeText(l.l, l.x, l.y); }); ls.forEach((l) => { sp(l); k.fillText(l.l, l.x, l.y); }); k.letterSpacing = '0px'; break;
      }
      default:
    }
  }
  drawArrow(g, c, w, headLength, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy); if (len < 1) return;
    const ux = dx / len, uy = dy / len, head = Math.min(headLength, len), hw = head * 0.55, at = (k) => [b.x - ux * head * k, b.y - uy * head * k], [bx, by] = at(1);
    g.lines(c, w, [[a.x, a.y], at(0.6)]); g.poly(c, [[b.x, b.y], [bx - uy * hw, by + ux * hw], at(0.78), [bx + uy * hw, by - ux * hw]]);
  }
  nextNumber() { return 1 + this.shapes.filter((s) => s.tool === 'sticker' && s.kind === NUMBER).length; }

  // ---------------------------------------------------------- paint
  render(c) {
    this.need = false;
    c.clearRect(0, 0, this.w, this.h);
    if (this.open) this.renderOverlay(c);
    if (this.toast) this.drawToast(c);
  }
  renderOverlay(c) {
    const g = new G(c);
    if (this.cur) {
      this.drawShape(g, this.cur, this.pixelate(this.cur));
      if (this.cur.tool === 'censor') { const r = this.censorRect(this.cur); g.rect(alpha(160, BLACK), 1, r); g.rect(alpha(230, WHITE), 1, r, { dash: true }); }
    }
    if (this.textShape) this.drawTextEditing(g);
    const m = this.stickerPreviewAt();
    if (m) sticker(g, this.stickerKind, m.x, m.y, stickerSize(this.curWidth), this.color, this.nextNumber(), 0.55, this.textFam);
    if (this.pulse > 0) {
      const n = Math.max(4, this.s(14)), r = this.mr;
      for (let i = 0; i < n; i++) { const k = 1 - i / n; g.rect(alpha(190 * this.pulse * k * k, this.th.frame), 1, R(r.x + i, r.y + i, r.w - 1 - 2 * i, r.h - 1 - 2 * i)); }
    }
    if (this.shutter) {
      const { area, start } = this.shutter, k = 1 - Math.min(1, (performance.now() - start) / SHUTTER_MS);
      if (k > 0) { g.fillRect(alpha(200 * k, WHITE), area); const w = this.s(3); g.at(0, () => g.rect(alpha(255 * k, this.th.frame), w, R(area.x + w / 2, area.y + w / 2, area.w - w, area.h - w))); }
    }
    if (this.snip) { this.drawSnip(g); return; }
    if (this.visible) {
      if (this.ghost) {
        const p = roundR(this.ghost.r, this.s(12)); g.fill(alpha(40, this.th.glow), p); g.stroke(alpha(220, this.th.glow), Math.max(1.5, 2 * this.scale), p, { dash: true });
      }
      if (this.interact && !this.hit && !this.pop) {
        // click-through and the mouse is on the apps: the bar steps back
        const a = this.barArea(), k = gx.newCanvas(a.w, a.h), kc = k.getContext('2d');
        kc.translate(-a.x, -a.y); this.stage.glassAlpha = 0.45; this.drawBarLayer(new G(kc)); this.stage.glassAlpha = 1; c.globalAlpha = 0.45; c.drawImage(k, a.x, a.y); c.globalAlpha = 1;
      } else this.drawBarLayer(g);
      if (this.keysSheet) this.drawKeys(g);
      this.drawTour(g);
    } else { if (this.flash) this.drawTip(g, this.flash, null); if (this.keysSheet) this.drawKeys(g); }
  }
  drawBarLayer(g) {
    if (this.collapsed) this.drawPill(g); else { this.drawToolbar(g); this.drawBarTip(g); }
    this.drawBadge(g); this.drawPop(g);
  }
  stickerPreviewAt() {
    if (this.tool !== 'sticker' || this.interact || this.snip || this.pop || this.keysSheet || !this.mouse) return null;
    if (this.visible && inside(inflate(this.box, this.s(8)), this.mouse.x, this.mouse.y)) return null;
    return this.mouse;
  }
  drawTextEditing(g) {
    const ts = this.textShape, fp = fontPx(ts);
    this.drawShape(g, ts, null);
    let x = ts.a.x + 2, y0 = ts.a.y + fp * 0.15, y1 = ts.a.y + fp * 1.25;
    if (ts.text.trim()) {
      const ls = this.textLines(ts); x = Math.max(...ls.map((l) => l.x + l.w)) + 4;
      y1 = Math.max(y1, ls[ls.length - 1].y + fp * 0.25); y0 = y1 - fp * 1.1;
    }
    g.lines(ts.color, Math.max(2, fp / 14), [[x, y0], [x, y1]], {});
  }

  // ---------------------------------------------------------- toolbar layout
  build(vertical) {
    const b = this.s(36), gap = this.s(2), pad = this.s(6), sep = this.s(13), btns = [], seps = [];
    let pos = pad + this.s(18) + this.s(2);
    GROUPS.forEach((grp, gi) => {
      grp.forEach(([kind, tool], k) => { if (k) pos += gap; btns.push({ kind, tool, l: vertical ? R(pad, pos, b, b) : R(pos, pad, b, b), r: null }); pos += b; });
      if (gi + 1 < GROUPS.length) { seps.push(pos + T(sep / 2)); pos += sep; }
    });
    const len = pos + pad, thick = b + 2 * pad;
    return { btns, seps, w: vertical ? thick : len, h: vertical ? len : thick };
  }
  applyBuild(v) { const b = this.build(v); this.btns = b.btns; this.seps = b.seps; this.barW = b.w; this.barH = b.h; this.vertical = v; }
  layoutToolbar() {
    this.pillSize = this.s(36) + this.s(6) * 2; this.gripW = this.s(18);
    let v = this.vertical;
    if (!v && this.build(false).w > this.mr.w - this.s(8)) v = true;
    this.applyBuild(v);
    const m = this.s(14), { mr } = this;
    this.placeBar(mr.x + m + T(this.st.fx * Math.max(0, mr.w - this.barW - 2 * m)), mr.y + m + T(this.st.fy * Math.max(0, mr.h - this.barH - 2 * m)));
  }
  placeBar(l, t) {
    const m = this.s(4), { mr } = this, w = this.collapsed ? this.pillSize : this.barW, h = this.collapsed ? this.pillSize : this.barH;
    l = Math.max(mr.x + m, Math.min(l, right(mr) - w - m)); t = Math.max(mr.y + m, Math.min(t, bottom(mr) - h - m));
    this.bar = R(l, t, this.barW, this.barH);
    for (const b of this.btns) b.r = offset(b.l, l, t);
  }
  saveBarPos() {
    const m = this.s(14), { mr } = this, aw = mr.w - this.barW - 2 * m, ah = mr.h - this.barH - 2 * m;
    this.st.fx = aw > 0 ? clamp((this.bar.x - mr.x - m) / aw, 0, 1) : 0.5; this.st.fy = ah > 0 ? clamp((this.bar.y - mr.y - m) / ah, 0, 1) : 0; this.st.vertical = this.vertical;
  }
  get gripRect() { const b = this.bar; return this.vertical ? R(b.x, b.y + this.s(5), b.w, this.gripW) : R(b.x + this.s(5), b.y, this.gripW, b.h); }
  get pillRect() { return R(this.bar.x, this.bar.y, this.pillSize, this.pillSize); }
  get box() { return this.collapsed ? this.pillRect : this.bar; }
  barArea() {
    const a = this.vertical ? inflate(this.box, this.s(560), this.s(40)) : inflate(this.box, this.s(320), this.s(64));
    return intersect(this.pop ? union(a, inflate(this.pop.r, this.s(20))) : a, this.full);
  }
  setVertical(v) {
    if (v === this.vertical) return;
    this.closePop();
    if (!v && this.build(false).w > this.mr.w - this.s(8)) return;
    const { x, y } = this.bar; this.applyBuild(v); this.hover = -1; this.placeBar(x, y); this.dirty(); this.stage.changed?.('vertical');
  }
  dockTarget(e) {
    const { mr } = this, edge = this.s(48), m = this.s(14);
    const side = e.x <= mr.x + edge ? 0 : e.x >= right(mr) - edge ? 1 : e.y <= mr.y + edge ? 2 : e.y >= bottom(mr) - edge ? 3 : -1;
    if (side < 0) return null;
    const v = side < 2, { w, h } = this.build(v);
    if (!v && w > mr.w - this.s(8)) return null;
    const cx = clamp(e.x - T(w / 2), mr.x + m, Math.max(right(mr) - w - m, mr.x + m)), cy = clamp(e.y - T(h / 2), mr.y + m, Math.max(bottom(mr) - h - m, mr.y + m));
    return { v, r: [R(mr.x + m, cy, w, h), R(right(mr) - w - m, cy, w, h), R(cx, mr.y + m, w, h), R(cx, bottom(mr) - h - m, w, h)][side] };
  }
  slideBarTo(to) {
    if (this.stage.animations()) this.slide = { from: { x: this.bar.x, y: this.bar.y }, to, start: performance.now() };
    else { this.placeBar(to.x, to.y); this.saveBarPos(); }
    this.dirty();
  }
  hitBtn(x, y) { return this.btns.findIndex((b) => inside(b.r, x, y)); }
  isSelected(b) {
    if (b.kind === 'pointer') return this.interact;
    if (this.interact) return false;
    return b.kind === 'tool' ? b.tool === this.tool : b.kind === 'shapes' ? isShape(this.tool) : b.kind === 'stickers' && this.tool === 'sticker';
  }
  tipFor(b) {
    const t = (k) => this.t(k);
    return { pointer: [t('interact'), 'I'], tool: [t(b.tool), LETTERS[b.tool]], shapes: [t('shapes'), 'L · R · E'], stickers: [`${t('sticker')} · ${t(STICKERS[this.stickerKind])}`, 'K'],
      style: [t('style'), '1–8'], undo: [t('undo'), 'Ctrl+Z'], snip: [t('snip'), 'S'], more: [t('more'), null], collapse: [t('collapse'), null], close: [t('close'), 'Esc'] }[b.kind];
  }
  glassPanel(g, r, rad) {
    if (r.w < 1 || r.h < 1) return;
    gx.glass(g, r, rad, this.stage.glassAt(r, rad), this.th.bar);
  }

  // ---------------------------------------------------------- toolbar drawing
  drawFrame(g, r) {
    const rad = Math.min(this.s(18), T(Math.min(r.h, r.w) / 2));
    for (let i = 3; i; i--) { const k = this.s(i * 2); g.fill(alpha(18, BLACK), roundR(offset(inflate(r, k), 0, this.s(4)), rad + k)); }
    const k = this.s(2); g.stroke(alpha(70 + 150 * this.pulse, this.th.frame), Math.max(1.5, 2 * this.scale), roundR(inflate(r, k), rad + k));
    this.glassPanel(g, r, rad);
  }
  centered(r, z) { return [r.x + (r.w - z) / 2, r.y + (r.h - z) / 2, z]; }
  drawToolbar(g) {
    const { bar, th } = this;
    this.drawFrame(g, bar);
    icon(g, this.vertical ? 'gripH' : 'grip', ...this.centered(this.gripRect, this.s(18)), alpha(this.hoverGrip || this.dragging ? 220 : 120, th.fg));
    for (const s of this.seps) {
      const k = this.s(12);
      g.lines(th.border, 1, this.vertical ? [[bar.x + k, bar.y + s], [right(bar) - k, bar.y + s]] : [[bar.x + s, bar.y + k], [bar.x + s, bottom(bar) - k]], {});
    }
    this.btns.forEach((b, i) => {
      const sel = this.isSelected(b), hot = i === this.hover, p = roundR(inflate(b.r, -this.s(1)), this.s(9));
      if (sel) g.fill(th.accent, p); else if (hot || this.pop?.anchor === i) g.fill(th.hover, p);
      this.drawBtn(g, b, sel, hot);
    });
  }
  drawBtn(g, b, sel, hot) {
    const { th } = this, r = b.r, fg = sel ? th.accentFg : alpha(hot ? 255 : 210, th.fg);
    if (b.kind === 'style') {
      const d = this.s(22), x = r.x + T((r.w - d) / 2), y = r.y + T((r.h - d) / 2), w = clamp(this.curWidth, 3, d - this.s(8));
      g.disc(this.color, x, y, d); g.ring(alpha(90, th.fg), 1, x, y, d);
      g.disc(lum(this.color) > 150 ? alpha(200, rgb(20, 20, 26)) : alpha(230, WHITE), x + (d - w) / 2, y + (d - w) / 2, w); return;
    }
    icon(g, b.kind === 'tool' ? b.tool : b.kind === 'shapes' ? this.lastShape : b.kind === 'stickers' ? '' : b.kind, ...this.centered(r, this.s(20)), fg);
    if (b.kind === 'stickers') { const z = this.s(22); sticker(g, this.stickerKind, r.x + r.w / 2, r.y + r.h / 2, z, this.color, 1, 1, this.textFam); }
    if (b.kind === 'stickers' || b.kind === 'shapes') {
      const k = this.s(5), x = right(r) - k, y = bottom(r) - k; g.poly(alpha(170, sel ? th.accentFg : th.fg), [[x, y - k], [x, y], [x - k, y]]);
    }
  }
  drawBarTip(g) {
    if (this.pop || this.slide) return;
    let a;
    if (this.flash) a = [this.flash]; else if (this.dragging) a = [this.t(this.ghost ? 'rotate' : 'move')]; else if (this.hoverGrip) a = [this.t('move')];
    else if (this.hover >= 0) a = this.tipFor(this.btns[this.hover]); else if (this.showHint && !this.interact) a = [this.lang.f('hint', 'S', 'Ctrl+C', 'Tab', 'Esc')]; else return;
    this.drawTip(g, a[0], a[1]);
  }
  drawPill(g) {
    const pr = this.pillRect, { th } = this; this.drawFrame(g, pr);
    const inner = inflate(pr, -this.s(6) - this.s(1));
    g.fill(this.hoverPill || this.pillDragging ? blend(th.accent, th.bar, 0.15) : th.accent, roundR(inner, this.s(9)));
    icon(g, this.interact ? 'pointer' : this.tool, ...this.centered(pr, this.s(20)), th.accentFg);
    if (!this.interact) { const d = this.s(10), x = right(inner) - d - this.s(2), y = bottom(inner) - d - this.s(2); g.disc(this.color, x, y, d); g.ring(th.accentFg, Math.max(1, 1.5 * this.scale), x, y, d); }
    if (this.flash) this.drawTip(g, this.flash, null); else if (this.hoverPill && !this.pillDragging) this.drawTip(g, this.t('expand'), null);
  }
  drawBadge(g) {
    if (this.live || !this.visible) return;
    const f = font(this.s(11), true, this.uiBold), label = this.t('badgeStatic'), [mw, mh] = measure(label, f), ic = this.s(9), { th } = this;
    const w = T(mw) + ic + this.s(18), h = T(mh) + this.s(4), b = this.box, y = b.y - T(h / 2) - this.s(2);
    const r = this.vertical || this.collapsed ? R(b.x + T(b.w / 2) - T(w / 2), y, w, h) : R(right(b) - w - this.s(14), y, w, h);
    g.fill(th.accent, roundR(r, h / 2));
    const x0 = r.x + this.s(8), cy = r.y + T(r.h / 2), bw = Math.max(2, T(ic / 3));
    g.fillRect(th.accentFg, R(x0, cy - T(ic / 2), bw, ic)); g.fillRect(th.accentFg, R(x0 + ic - bw, cy - T(ic / 2), bw, ic));
    text(g, label, f, th.accentFg, x0 + ic + this.s(4), r.y + this.s(2));
  }
  keyWidth(k) { return T(measure(k, this.tipFont)[0]) + this.s(8); }
  drawKey(g, key, x, cy, fg) {
    const w = this.keyWidth(key), h = T(this.tipFont.px * 1.375) + this.s(2), r = R(x, cy - T(h / 2), w, h), p = roundR(r, this.s(5));
    g.fill(alpha(34, fg), p); g.stroke(alpha(70, fg), 1, p); text(g, key, this.tipFont, fg, x + this.s(4), r.y + this.s(1));
  }
  drawTip(g, tip, key) {
    const { mr } = this, [mw, mh] = measure(tip, this.tipFont), w = T(mw) + (key ? this.keyWidth(key) + this.s(8) : 0) + this.s(24), h = T(mh) + this.s(10), k4 = this.s(4), gap = this.s(10);
    let x, y;
    if (!this.visible || this.snip) { x = mr.x + T(mr.w / 2) - T(w / 2); y = mr.y + this.s(16); } else {
      const a = this.box, hov = this.hover >= 0 && !this.collapsed ? this.btns[this.hover].r : null;
      if (this.vertical) {
        x = a.x + T(a.w / 2) < mr.x + T(mr.w / 2) ? right(a) + gap : a.x - gap - w;
        y = Math.min(Math.max((hov ? hov.y + T(hov.h / 2) : a.y + T(a.h / 2)) - T(h / 2), mr.y + k4), bottom(mr) - h - k4);
      } else {
        y = a.y + T(a.h / 2) > mr.y + T(mr.h / 2) ? a.y - gap - h : bottom(a) + gap;
        x = Math.min(Math.max((hov ? hov.x + T(hov.w / 2) : a.x + T(a.w / 2)) - T(w / 2), mr.x + k4), right(mr) - w - k4);
      }
    }
    const r = R(x, y, w, h); this.glassPanel(g, r, h / 2);
    text(g, tip, this.tipFont, alpha(this.flash ? 255 : 225, this.th.fg), x + this.s(12), y + this.s(5));
    if (key) this.drawKey(g, key, x + this.s(12) + T(mw) + this.s(8), y + T(h / 2), this.th.fg);
  }

  // ---------------------------------------------------------- popovers
  closePop() { if (this.pop) { this.pop = null; this.popHover = -1; this.dirty(); } }
  placePop(a, w, h) {
    const { mr, bar: b } = this, gap = this.s(10), m = this.s(4);
    if (this.vertical) return R(b.x + T(b.w / 2) < mr.x + T(mr.w / 2) ? right(b) + gap : b.x - gap - w, clamp(a.y + T(a.h / 2) - T(h / 2), mr.y + m, Math.max(bottom(mr) - h - m, mr.y + m)), w, h);
    return R(clamp(a.x + T(a.w / 2) - T(w / 2), mr.x + m, Math.max(right(mr) - w - m, mr.x + m)), b.y + T(b.h / 2) < mr.y + T(mr.h / 2) ? bottom(b) + gap : b.y - gap - h, w, h);
  }
  openPop(kind, btn) {
    if (this.pop?.kind === kind) { this.closePop(); return; }
    this.closePop();
    const anchor = this.btns[btn].r, items = [], s = (v) => this.s(v); let pr;
    if (kind === 'style') {
      const c = s(32), g8 = s(8), g4 = s(4), p = s(12), cw = 4 * c + 3 * g8, ww = 5 * c + 4 * g4, inner = Math.max(cw, ww);
      pr = this.placePop(anchor, inner + 2 * p, p + 2 * c + g8 + s(17) + c + p);
      this.colorItems(items, pr.x + p + T((inner - cw) / 2), pr.y + p, c, g8); this.widthItems(items, pr.x + p + T((inner - ww) / 2), pr.y + p + 2 * c + g8 + s(17), c, g4);
    } else if (kind === 'stickers') {
      const c = s(40), g6 = s(6), p = s(12);
      pr = this.placePop(anchor, 5 * c + 4 * g6 + 2 * p, p + 2 * c + g6 + s(30) + p);
      STICKERS.forEach((_, k) => items.push({ r: R(pr.x + p + (k % 5) * (c + g6), pr.y + p + T(k / 5) * (c + g6), c, c), act: act('sticker', k), cell: true }));
    } else {
      const acts = kind === 'shapes' ? ['line', 'rect', 'ellipse'].map((v) => act('shape', v)) : ['static', 'board', 'redo', 'clear', 'sep', 'copy', 'save', 'sep', 'vertical', 'keys', 'settings'].map((v) => act(v));
      let lw = 0, kw = 0;
      for (const a of acts) { const i = this.actInfo(a); lw = Math.max(lw, T(measure(i.label, this.tipFont)[0])); if (i.key) kw = Math.max(kw, this.keyWidth(i.key)); }
      const row = s(32), sep = s(9), p = s(6), hOf = (a) => (a.type === 'sep' ? sep : row);
      const w = p + s(38) + lw + s(20) + kw + (kind === 'more' ? s(40) : 0) + s(12) + p;
      pr = this.placePop(anchor, w, p * 2 + acts.reduce((n, a) => n + hOf(a), 0));
      let y = pr.y + p; for (const a of acts) { items.push({ r: R(pr.x + p, y, w - 2 * p, hOf(a)), act: a }); y += hOf(a); }
    }
    this.pop = { kind, anchor: btn, r: pr, items }; this.popHover = -1; this.dirty(); this.stage.changed?.('menu', kind);
  }
  colorItems(items, x0, y0, c, g) { PALETTE.forEach((_, i) => items.push({ r: R(x0 + (i % 4) * (c + g), y0 + T(i / 4) * (c + g), c, c), act: act('color', i) })); }
  widthItems(items, x0, y0, c, g) { WIDTHS.forEach((_, i) => items.push({ r: R(x0 + i * (c + g), y0, c, c), act: act('width', i) })); }
  openQuick(at) {
    this.closePop();
    const s = (v) => this.s(v), cell = s(34), g6 = s(6), c = s(32), g8 = s(8), g4 = s(4), p = s(12), sep = s(17), tw = 5 * cell + 4 * g6, cw = 4 * c + 3 * g8, ww = 5 * c + 4 * g4;
    const inner = Math.max(tw, cw, ww), h = p + (2 * cell + g6) + sep + (2 * c + g8) + sep + c + sep + cell + p, w = inner + 2 * p, { mr } = this, m = s(4);
    const x = at.x + 4 + w <= right(mr) - m ? at.x + 4 : at.x - 4 - w, y1 = at.y + 4 + h <= bottom(mr) - m ? at.y + 4 : at.y - 4 - h;
    const pr = R(clamp(x, mr.x + m, Math.max(right(mr) - w - m, mr.x + m)), clamp(y1, mr.y + m, Math.max(bottom(mr) - h - m, mr.y + m)), w, h), items = [];
    let y = pr.y + p; const cx = (q) => pr.x + p + T((inner - q) / 2);
    ['pen', 'marker', 'arrow', 'line', 'rect', 'ellipse', 'text', 'censor', 'sticker'].forEach((t, i) => items.push({ r: R(cx(tw) + (i % 5) * (cell + g6), y + T(i / 5) * (cell + g6), cell, cell), act: act('tool', t), cell: true }));
    y += 2 * cell + g6 + sep; this.colorItems(items, cx(cw), y, c, g8);
    y += 2 * c + g8 + sep; this.widthItems(items, cx(ww), y, c, g4);
    y += c + sep; ['undo', 'redo', 'clear', 'snip'].forEach((a, i) => items.push({ r: R(cx(tw) + i * (cell + g6), y, cell, cell), act: act(a), cell: true }));
    this.pop = { kind: 'quick', anchor: -1, r: pr, items }; this.popHover = -1; this.dirty();
  }
  actInfo(a) {
    const i = (label, key, ic, toggle) => ({ label: this.t(label), key, icon: ic, toggle });
    switch (a.type) {
      case 'shape': case 'tool': return i(a.v, LETTERS[a.v], a.v);
      case 'static': return i('live', 'F', 'static', !this.live);
      case 'board': return i('board', 'W', 'board', this.board);
      case 'redo': return i('redo', 'Ctrl+Y', 'redo');
      case 'clear': return i('clear', 'Del', 'trash');
      case 'copy': return i('copy', 'Ctrl+C', 'copy');
      case 'save': return i('save', 'Ctrl+S', 'save');
      case 'vertical': return i('rotate', 'V', 'rotate', this.vertical);
      case 'keys': return i('hTitle', '?', 'help');
      case 'settings': return i('settings', null, 'settings');
      case 'undo': return i('undo', 'Ctrl+Z', 'undo');
      case 'snip': return i('snip', 'S', 'snip');
      case 'sticker': return i(STICKERS[a.v], null, 'sticker');
      default: return { label: '', key: null, icon: '' };
    }
  }
  drawPop(g) {
    const { pop, th } = this; if (!pop) return;
    const rad = this.s(12), pr = pop.r, f = this.tipFont;
    for (let i = 3; i; i--) { const k = this.s(i * 3); g.fill(alpha(16, BLACK), roundR(offset(inflate(pr, k), 0, this.s(4)), rad + k)); }
    this.glassPanel(g, pr, rad);
    if (pop.kind === 'stickers') {
      const label = this.t(STICKERS[this.popHover >= 0 ? pop.items[this.popHover].act.v : this.stickerKind]);
      text(g, label, f, alpha(220, th.fg), pr.x + (pr.w - measure(label, f)[0]) / 2, bottom(pr) - this.s(12) - this.s(24) + this.s(3));
    }
    if (pop.kind === 'quick') {
      let last = null;
      for (const it of pop.items) {
        const grp = { tool: 0, color: 1, width: 2 }[it.act.type] ?? 3;
        if (last && last[0] !== grp) { const y = T((last[1] + it.r.y) / 2); g.lines(th.border, 1, [[pr.x + this.s(12), y], [right(pr) - this.s(12), y]], {}); }
        last = [grp, bottom(it.r)];
      }
    }
    pop.items.forEach((it, i) => this.drawPopItem(g, it, i === this.popHover));
  }
  drawPopItem(g, it, hot) {
    const { th } = this, { r, act: a } = it, f = this.tipFont;
    if (a.type === 'sticker') {
      const sel = a.v === this.stickerKind && this.tool === 'sticker', p = roundR(r, this.s(10));
      if (hot) g.fill(th.hover, roundR(r, this.s(9)));
      if (sel) { g.fill(th.hover, p); g.stroke(th.accent, Math.max(1.5, 2 * this.scale), p); } else if (hot) g.fill(th.hover, p);
      sticker(g, a.v, r.x + r.w / 2, r.y + r.h / 2, this.s(hot ? 30 : 28), this.color, 1, 1, this.textFam); return;
    }
    if (it.cell) {
      const sel = a.type === 'tool' && a.v === this.tool && !this.interact;
      if (sel || hot) g.fill(sel ? th.accent : th.hover, roundR(r, this.s(9)));
      icon(g, this.actInfo(a).icon, ...this.centered(r, this.s(20)), sel ? th.accentFg : alpha(hot ? 255 : 215, th.fg)); return;
    }
    if (a.type === 'color') {
      const sel = a.v === this.colorIdx, d = hot || sel ? r.w : r.w - this.s(4), x = r.x + T((r.w - d) / 2), y = r.y + T((r.h - d) / 2), k = this.s(3);
      g.disc(PALETTE[a.v], x, y, d); g.ring(alpha(80, th.fg), 1, x, y, d); if (sel) g.ring(th.fg, Math.max(1.5, 2 * this.scale), x - k, y - k, d + 2 * k); return;
    }
    if (a.type === 'width') {
      const sel = Math.abs(WIDTHS[a.v] - this.width) < 0.3; if (sel || hot) g.fill(sel ? th.hover : alpha(20, th.fg), roundR(r, this.s(8)));
      const d = Math.min(Math.max(WIDTHS[a.v] * Math.max(1, this.scale * 0.85), 3), r.w - this.s(6)), x = r.x + (r.w - d) / 2, y = r.y + (r.h - d) / 2;
      g.disc(this.color, x, y, d); g.ring(alpha(80, th.fg), 1, x, y, d); return;
    }
    if (a.type === 'sep') { const y = r.y + T(r.h / 2); g.lines(th.border, 1, [[r.x + this.s(6), y], [right(r) - this.s(6), y]], {}); return; }
    const i = this.actInfo(a), sel = a.type === 'shape' && a.v === this.tool && !this.interact, z = this.s(18);
    if (sel || hot) g.fill(sel ? th.accent : th.hover, roundR(r, this.s(8)));
    const fg = sel ? th.accentFg : th.fg;
    icon(g, i.icon, r.x + this.s(10), r.y + (r.h - z) / 2, z, fg); text(g, i.label, f, fg, r.x + this.s(38), r.y + (r.h - f.px * 1.375) / 2);
    let rx = right(r) - this.s(10);
    if (i.toggle !== undefined) { const sr = R(rx - this.s(28), r.y + T((r.h - this.s(16)) / 2), this.s(28), this.s(16)); this.drawSwitch(g, sr, i.toggle, this.s(2), 60, th.fg); rx = sr.x - this.s(10); }
    if (i.key) this.drawKey(g, i.key, rx - this.keyWidth(i.key), r.y + T(r.h / 2), alpha(sel ? 255 : 190, fg));
  }
  drawSwitch(g, r, on, m, off, knob) {
    const { th } = this, k = r.h - 2 * m;
    g.fill(on ? th.accent : alpha(off, th.fg), roundR(r, r.h / 2)); g.disc(on ? th.accentFg : knob, on ? right(r) - k - m : r.x + m, r.y + m, k);
  }
  popHit(x, y) { return this.pop ? this.pop.items.findIndex((it) => it.act.type !== 'sep' && inside(it.r, x, y)) : -1; }
  doAct(a) {
    if (a.type === 'color') { this.setColor(a.v); return; }
    if (a.type === 'width') { this.setWidth(WIDTHS[a.v]); return; }
    this.closePop();
    switch (a.type) {
      case 'shape': case 'tool': this.setTool(a.v); break;
      case 'sticker': this.stickerKind = a.v; this.setTool('sticker'); break;
      case 'undo': this.undo(); break;
      case 'snip': this.enterSnip(false); break;
      case 'static': this.toggleLive(); break;
      case 'board': if (this.interact) this.setInteract(false); this.toggleBoard(); break;
      case 'redo': this.redo(); break;
      case 'clear': this.clearAll(); break;
      case 'copy': this.copy(); break;
      case 'save': this.save(); break;
      case 'vertical': this.setVertical(!this.vertical); this.saveBarPos(); break;
      case 'keys': this.toggleKeys(); break;
      case 'settings': this.openSettings(); break;
      default:
    }
    this.dirty();
  }
  clickBtn(i) {
    const { kind, tool } = this.btns[i];
    switch (kind) {
      case 'pointer': { const on = !this.interact; this.closePop(); this.setInteract(on); break; }
      case 'tool': this.closePop(); this.setTool(tool); break;
      // first click picks the last shape, a click on the selected shape opens the list
      case 'shapes': if (isShape(this.tool) && !this.interact) this.openPop('shapes', i); else { this.closePop(); this.setTool(this.lastShape); } break;
      case 'stickers': if (this.tool === 'sticker' && !this.interact) this.openPop('stickers', i); else { this.closePop(); this.setTool('sticker'); } break;
      case 'style': case 'more': this.openPop(kind, i); break;
      case 'undo': this.closePop(); this.undo(); break;
      case 'snip': this.closePop(); this.enterSnip(false); break;
      case 'collapse': this.setCollapsed(true); break;
      case 'close': this.close(); break;
      default:
    }
    this.dirty();
  }

  // ---------------------------------------------------------- shortcut map ("?")
  toggleKeys() { if (this.interact) this.setInteract(false); this.closePop(); this.keysSheet = !this.keysSheet; this.dirty(); }
  drawKeys(g) {
    const t = (k) => this.t(k);
    const A = [['P', 'pen'], ['H', 'marker'], ['A', 'arrow'], ['L', 'line'], ['R', 'rect'], ['E', 'ellipse'], ['T', 'text'], ['C', 'censor'], ['K', 'sticker'], ['I', 'interact'], ['1–8', 'style'], ['+ / −', 'width']];
    const B = [['Ctrl+Z', 'undo'], ['Ctrl+Y', 'redo'], ['Del', 'clear'], ['W', 'board'], ['F', 'live'], ['S', 'snip'], ['Ctrl+C', 'copy'], ['Ctrl+S', 'save'], ['V', 'rotate'], ['Tab', 'hideBar'], [this.hotkey, 'trayDraw']];
    const colW = (rows) => [Math.max(...rows.map((r) => (r[0] ? this.keyWidth(r[0]) : 0))), Math.max(...rows.map((r) => T(measure(t(r[1]), this.tipFont)[0])))];
    const keep = [this.scale, this.tipFont], { mr } = this;
    const size = () => { const [ka, la] = colW(A), [kb, lb] = colW(B), p = this.s(24); return { ka, la, kb, lb, p, w: p * 2 + ka + this.s(12) + la + this.s(36) + kb + this.s(12) + lb, h: p + this.s(34) + 12 * this.s(30) + this.s(14) + 2 * this.s(22) + p }; };
    let z = size();
    // a screen smaller than any Windows one (a phone): the same sheet, scaled to fit
    const fit = Math.min(1, (mr.w - 16) / z.w, (mr.h - 16) / z.h);
    if (fit < 1) { this.scale *= fit; this.tipFont = font(this.s(13), false, this.uiBold); z = size(); }
    const { ka, la, kb, p, w, h } = z, row = this.s(30), gap = this.s(36), f = this.tipFont, { fg } = this.th;
    const r = R(mr.x + T((mr.w - w) / 2), mr.y + T((mr.h - h) / 2), w, h);
    for (let i = 4; i; i--) { const k = this.s(i * 4); g.fill(alpha(16, BLACK), roundR(offset(inflate(r, k), 0, this.s(6)), this.s(16) + k)); }
    this.glassPanel(g, r, this.s(16));
    text(g, t('hTitle'), font(this.s(18), true, this.uiBold), fg, r.x + p, r.y + p - this.s(4));
    const y0 = r.y + p + this.s(34);
    for (const [rows, kw, x] of [[A, ka, r.x + p], [B, kb, r.x + p + ka + this.s(12) + la + gap]]) rows.forEach(([k, l], i) => {
      const cy = y0 + i * row + T(row / 2); if (k) this.drawKey(g, k, x, cy, fg); text(g, t(l), f, alpha(225, fg), x + kw + this.s(12), cy - (f.px * 1.375) / 2);
    });
    let fy = y0 + 12 * row + this.s(14);
    for (const l of [t('hShift'), `?  ·  Esc   →   ${t('close')}`]) { text(g, l, f, alpha(160, fg), r.x + p, fy); fy += this.s(22); }
    [this.scale, this.tipFont] = keep;
  }

  // ---------------------------------------------------------- tutorial
  startTour() {
    if (this.interact) this.setInteract(false);
    this.closePop(); this.snip = null; this.keysSheet = false; this.visible = true; if (this.collapsed) this.setCollapsed(false);
    this.tour = 0; this.tourHover = -1; this.dirty();
  }
  skipTour() { if (this.stage.web) { this.endTour(); return; } this.tour = ASK; this.tourHover = -1; this.dirty(); }
  answerStartup(yes) { this.st.startup = yes; if (yes) this.endTour(); else { this.tour = NOTE; this.tourHover = -1; this.dirty(); } }
  tourStep(d) {
    if (this.tour === ASK) { if (d > 0) this.answerStartup(true); return; }
    if (this.tour === NOTE) { if (d > 0) this.endTour(); return; }
    const n = this.tour + d; if (n < 0) return;
    if (n >= TOUR.length) this.endTour(); else { this.tour = n; this.tourHover = -1; this.dirty(); }
  }
  endTour() { this.tour = null; this.dirty(); this.stage.changed('tour'); }
  tourText(i) { return this.stage.captions?.[i] ?? (i === ASK ? this.lang.f('tourAsk', this.hotkey) : i === NOTE ? this.t('tourLater') : this.lang.f(TOUR[i][0], this.hotkey)); }
  tourLayout() {
    const i = this.tour; if (i === null) return null;
    const { mr, bar: b } = this, pad = this.s(18), bh = this.s(34), gap = this.s(16), m = this.s(8);
    const w = Math.min(this.s(360), this.vertical ? mr.w - b.w - gap - 2 * m - this.s(20) : mr.w - 2 * m);
    const lines = wrap(this.tourText(i), this.tourFont, w - 2 * pad), th = Math.ceil(lines.length * this.tourFont.px * 1.25 + this.tourFont.px * 0.125);
    const h = pad + th + this.s(16) + (i === 0 && !this.stage.web ? this.s(46) : 0) + bh + pad;
    const hs = i < TOUR.length ? this.btns.filter((x) => TOUR[i][1].includes(x.kind)).map((x) => x.r) : [], hl = hs.length ? hs.reduce(union) : null;
    const a = hl || b;
    const card = this.vertical ? R(b.x + T(b.w / 2) < mr.x + T(mr.w / 2) ? right(b) + gap : b.x - gap - w, clamp(a.y + T(a.h / 2) - T(h / 2), mr.y + m, Math.max(bottom(mr) - h - m, mr.y + m)), w, h)
      : R(clamp(a.x + T(a.w / 2) - T(w / 2), mr.x + m, Math.max(right(mr) - w - m, mr.x + m)), b.y + T(b.h / 2) < mr.y + T(mr.h / 2) ? bottom(b) + gap : b.y - gap - h, w, h);
    const nw = this.s(i + 1 === TOUR.length ? 150 : 96), next = R(right(card) - pad - nw, bottom(card) - pad - bh, nw, bh), skip = R(next.x - this.s(8) - this.s(84), next.y, this.s(84), bh);
    const tr = R(card.x + pad, card.y + pad, w - 2 * pad, th + 2);
    const row = i === 0 && !this.stage.web ? R(card.x + pad - this.s(6), bottom(tr) + this.s(10), w - 2 * pad + this.s(12), this.s(38)) : null;
    return { card, tr, lines, next, skip, row, hl: hl && inflate(hl, this.s(4)) };
  }
  drawTour(g) {
    const i = this.tour, l = this.tourLayout(); if (!l) return;
    const { th } = this, { fg } = th, { rtl } = this.lang;
    if (l.hl) { const p = roundR(l.hl, this.s(12)); g.stroke(alpha(70, th.glow), this.s(6), p); g.stroke(th.glow, Math.max(1.5, 2 * this.scale), p); }
    for (let k = 4; k; k--) { const e = this.s(k * 4); g.fill(alpha(14, BLACK), roundR(offset(inflate(l.card, e), 0, this.s(6)), this.s(16) + e)); }
    this.glassPanel(g, l.card, this.s(16));
    textIn(g, '', this.tourFont, fg, l.tr, 0, 0, rtl, l.lines);
    const rad = this.s(9);
    if (l.row) {
      if (this.tourHover === 2) g.fill(th.hover, roundR(l.row, rad));
      const sr = R(right(l.row) - this.s(8) - this.s(40), l.row.y + T((l.row.h - this.s(22)) / 2), this.s(40), this.s(22)); this.drawSwitch(g, sr, this.st.startup, this.s(3), 70, WHITE);
      const x = l.row.x + this.s(8), bw = sr.x - l.row.x - this.s(16); let s = this.lang.f('sStartupCheck', 'InkPop');
      if (measure(s, this.tipFont)[0] > bw) { while (s && measure(`${s}…`, this.tipFont)[0] > bw) s = s.slice(0, -1); s = `${s.trimEnd()}…`; }
      textIn(g, s, this.tipFont, fg, R(x, l.row.y, bw, l.row.h), 0, 1, rtl);
    }
    if (i < TOUR.length) textIn(g, `${i + 1} / ${TOUR.length}`, this.tipFont, alpha(150, fg), R(l.card.x + this.s(18), l.next.y, this.s(50), l.next.h), 0, 1, false);
    if (this.tourHover === 1) g.fill(th.hover, roundR(l.skip, rad));
    if (i + 1 < TOUR.length || i === ASK) textIn(g, this.t(i === ASK ? 'tourNo' : 'tourSkip'), this.tipFont, alpha(200, fg), l.skip, 1, 1, rtl);
    g.fill(this.tourHover === 0 ? blend(fg, th.bar, 0.12) : fg, roundR(l.next, rad));
    textIn(g, this.t(i === ASK ? 'tourYes' : i === NOTE ? 'tourOk' : i + 1 === TOUR.length ? 'tourDone' : 'tourNext'), this.tourFont, th.bar, l.next, 1, 1, rtl);
  }
  tourHit(x, y) {
    const l = this.tourLayout(); if (!l) return -1;
    if (l.row && inside(l.row, x, y)) return 2;
    const last = this.tour + 1 === TOUR.length || this.tour === NOTE;
    return inside(l.next, x, y) ? 0 : !last && inside(l.skip, x, y) ? 1 : -1;
  }

  setCollapsed(on) {
    this.closePop();
    const c = this.btns.find((b) => b.kind === 'collapse').l, ps = this.pillSize, b = this.bar, cx = c.x + T(c.w / 2), cy = c.y + T(c.h / 2);
    const [l, t] = on ? [b.x + cx - T(ps / 2), b.y + cy - T(ps / 2)] : [b.x + T(ps / 2) - cx, b.y + T(ps / 2) - cy];
    this.collapsed = on; this.hover = -1; this.hoverGrip = false; this.hoverPill = on && !this.stage.touch; this.placeBar(l, t); this.dirty();
  }
  openSettings() { this.commitText(); this.hover = -1; this.dirty(); this.stage.openSettings(); }
  afterSettings() {
    this.fonts(); if (!this.open) return;
    this.th = gx.theme(this.st.theme, this.st.custom); this.layoutToolbar(); this.glass.clear(); this.rebuild(); this.dirty();
  }
  setTool(t) {
    if (this.interact) this.setInteract(false);
    if (isShape(t)) this.lastShape = t;
    if (t !== 'text') this.commitText();
    this.tool = t; this.stage.changed?.('tool', t); this.dirty();
  }
  setColor(i) { this.colorIdx = i; if (this.textShape) this.textShape.color = this.color; this.dirty(); }
  /** returns false when the thickness is already at its limit */
  wheel(delta) { if (this.tour !== null) return false; const w = this.width; this.setWidth(w * 1.16 ** (delta / 120)); return this.width !== w; }
  setWidth(w) { this.width = clamp(w, 1.5, 28); if (this.textShape) this.textShape.width = this.curWidth; this.dirty(); }

  // ---------------------------------------------------------- screenshot
  enterSnip(closeAfter) {
    if (this.interact) this.setInteract(false);
    this.closePop(); this.keysSheet = false; this.commitText(); this.cur = null; this.hover = -1;
    this.snip = { start: null, pos: { x: 0, y: 0 }, closeAfter }; this.stage.cursor('crosshair'); this.dirty();
  }
  cancelSnip() { const s = this.snip; this.snip = null; if (s?.closeAfter) this.close(); this.dirty(); }
  finishSnip() {
    const sn = this.snip; this.snip = null;
    const sel = norm(sn.start, sn.pos), area = sel.w > 3 && sel.h > 3 ? intersect(sel, this.full) : this.mr;
    this.copy(area); if (sn.closeAfter) this.closeAt = performance.now() + SHUTTER_MS + 30;
  }
  drawSnip(g) {
    const c = g.c, sel = this.snip.start && norm(this.snip.start, this.snip.pos), p = new Path2D(); p.rect(0, 0, this.w, this.h);
    if (sel) p.rect(sel.x, sel.y, sel.w, sel.h);
    c.fillStyle = gx.css(alpha(110, BLACK)); c.fill(p, 'evenodd');
    if (sel) {
      g.rect(alpha(200, BLACK), 1, inflate(sel, 1)); g.rect(WHITE, 1, R(sel.x, sel.y, sel.w - 1, sel.h - 1));
      const label = `${sel.w} × ${sel.h}`, [mw, mh] = measure(label, this.tipFont), w = T(mw) + this.s(16), h = T(mh) + this.s(6), k = this.s(8);
      const r = R(sel.x, bottom(sel) + k + h < this.h ? bottom(sel) + k : sel.y - k - h, w, h);
      g.fill(alpha(242, this.th.bar), roundR(r, h / 2)); text(g, label, this.tipFont, this.th.fg, r.x + k, r.y + this.s(3));
    }
    this.drawTip(g, this.flash || this.t('snipHint'), null);
  }

  // ---------------------------------------------------------- toast
  showToast(img, title, sub, near) {
    const s = (v) => Math.round(v * this.scale), b = this.lang.brandFont, ft = font(s(17), true, b), fs = font(s(13), false, b), th = gx.theme(this.st.theme, this.st.custom), mon = this.stage.workArea();
    const [tw, tmh] = measure(title, ft), [sw, smh] = sub ? measure(sub, fs) : [0, 0], pad = s(16), sh = s(14), ic = s(30);
    const k = Math.min(s(200) / img.width, s(120) / img.height, 1), iw = Math.max(s(24), Math.round(img.width * k)), ih = Math.max(s(24), Math.round(img.height * k));
    const textH = T(tmh + smh), cw = pad + iw + s(16) + ic + s(12) + T(Math.max(tw, sw)) + pad, ch = pad + Math.max(ih, ic, textH) + pad, w = cw + 2 * sh, h = ch + 2 * sh;
    let x = mon.x + T((mon.w - w) / 2), y = bottom(mon) - h - s(28);
    if (near && (near.w < T((mon.w * 9) / 10) || near.h < T((mon.h * 9) / 10))) {
      x = clamp(near.x + T(near.w / 2) - T(w / 2), mon.x, Math.max(right(mon) - w, mon.x)); const below = bottom(near) + s(6); y = below + h <= bottom(mon) ? below : Math.max(near.y - h - s(6), mon.y);
    }
    const out = gx.newCanvas(w, h), c = out.getContext('2d'), g = new G(c), card = R(sh, sh, cw, ch), rad = s(16);
    for (let i = 4; i; i--) { const e = s(i * 3); g.fill(alpha(14, BLACK), roundR(offset(inflate(card, e), 0, s(4)), rad + e)); }
    const bg = { css: true, behind: this.stage.behind(offset(card, x, y)) }; gx.glass(g, card, rad, bg, th.bar);
    let cx = card.x + pad; const tr = R(cx, card.y + T((ch - ih) / 2), iw, ih), clip = roundR(tr, s(8));
    c.save(); c.clip(clip); c.imageSmoothingQuality = 'high'; c.drawImage(img, tr.x, tr.y, iw, ih); c.restore(); g.stroke(alpha(70, th.fg), 1, clip); cx += iw + s(16);
    const iy = card.y + T((ch - ic) / 2), q = ic / 24, lw = gx.strokeFor(ic) * q;
    g.ring(th.fg, lw, cx + 2.5 * q, iy + 2.5 * q, 19 * q); g.lines(th.fg, lw, [[cx + 7.5 * q, iy + 12.3 * q], [cx + 10.6 * q, iy + 15.4 * q], [cx + 16.5 * q, iy + 9 * q]]); cx += ic + s(12);
    const ty = card.y + T((ch - textH) / 2); text(g, title, ft, th.fg, cx, ty); if (sub) text(g, sub, fs, alpha(190, th.fg), cx, ty + tmh);
    const anim = this.stage.animations();
    this.toast = { img: out, card, rad, x, y, start: performance.now(), slide: anim ? s(14) : 0, anim }; this.dirty();
  }
  drawToast(c) {
    const { img, x, y, start, slide, anim, card, rad } = this.toast, el = performance.now() - start, rise = (1 - Math.min(1, el / 160)) ** 2;
    c.globalAlpha = !anim ? 1 : el < 160 ? el / 160 : el < 1860 ? 1 : clamp(1 - (el - 1860) / 110, 0, 1); const a = c.globalAlpha, r = offset(card, x, y + T(slide * rise)); this.stage.glassAlpha = a; this.stage.glassAt(r, rad); this.stage.glassAlpha = 1;
    c.save(); c.clip(roundR(r, rad)); c.globalAlpha = 1; c.clearRect(r.x, r.y, r.w, r.h); c.restore(); c.drawImage(img, x, y + T(slide * rise)); c.globalAlpha = 1;
  }

  // ---------------------------------------------------------- input
  constrain(t, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (t === 'rect' || t === 'ellipse' || t === 'censor') { const d = Math.max(Math.abs(dx), Math.abs(dy)); return { x: a.x + (dx < 0 ? -d : d), y: a.y + (dy < 0 ? -d : d) }; }
    const q = Math.PI / 4, an = rnd(Math.atan2(dy, dx) / q) * q, len = Math.hypot(dx, dy); return { x: a.x + rnd(Math.cos(an) * len), y: a.y + rnd(Math.sin(an) * len) };
  }
  down(e) {
    if (this.tour !== null) {
      const h = this.tourHit(e.x, e.y);
      if (h === 0) this.tourStep(1); else if (h === 1) { if (this.tour === ASK) this.answerStartup(false); else this.skipTour(); } else if (h === 2) { this.st.startup = !this.st.startup; this.dirty(); }
      return;
    }
    if (this.keysSheet) { this.toggleKeys(); return; }
    if (this.snip) { this.snip.start = e; this.snip.pos = e; this.dirty(); return; }
    if (this.pop) {
      const i = this.popHit(e.x, e.y); if (i >= 0) { this.doAct(this.pop.items[i].act); return; }
      if (inside(this.pop.r, e.x, e.y)) return;
      const hb = this.collapsed ? -1 : this.hitBtn(e.x, e.y); if (hb !== this.pop.anchor) this.closePop();
      if (hb < 0) { this.closePop(); return; }
    }
    if (this.visible && inside(this.box, e.x, e.y)) {
      this.dragOff = { x: e.x - this.bar.x, y: e.y - this.bar.y };
      if (this.collapsed) { this.pillDown = e; this.pillDragging = false; return; }
      const i = this.hitBtn(e.x, e.y); if (i >= 0) { this.clickBtn(i); return; }
      this.dragging = true; this.slide = null; this.dirty(); return;
    }
    if (this.interact) return;
    this.showHint = false;
    this.commitText();
    const sh = { tool: this.tool, color: this.color, width: this.curWidth, solid: this.st.solid, pts: [e], a: e, b: e, text: '', kind: this.stickerKind, num: this.nextNumber() };
    if (this.tool === 'sticker') { this.commit(sh); return; }
    if (this.tool === 'text') { sh.a = { x: e.x, y: e.y - T(fontPx(sh) * 0.6) }; this.textShape = sh; this.stage.startText?.(sh); this.dirty(); return; }
    this.cur = sh; this.dirty();
  }
  rightDown(e) {
    if (this.tour !== null) return;
    if (this.snip) { this.cancelSnip(); return; }
    if (this.keysSheet) { this.toggleKeys(); return; }
    if (this.cur || this.dragging || this.pillDown) return;
    if (this.pop) { if (!inside(this.pop.r, e.x, e.y)) this.closePop(); return; }
    if (this.visible && this.collapsed && inside(this.pillRect, e.x, e.y)) { this.openQuick(e); return; }
    if (this.visible && !this.collapsed && inside(this.bar, e.x, e.y)) {
      const i = this.hitBtn(e.x, e.y); if (i < 0) return;
      const { kind } = this.btns[i]; if (['shapes', 'stickers', 'more'].includes(kind)) this.openPop(kind, i); else if (['tool', 'style', 'pointer', 'undo'].includes(kind)) this.openPop('style', i); return;
    }
    if (this.interact) return;
    this.commitText(); this.openQuick(e);
  }
  move(e, shift) {
    const cur = (c) => this.stage.cursor(c);
    if (this.snip) { this.snip.pos = e; cur('crosshair'); if (this.snip.start) this.dirty(); return; }
    if (this.pillDown) {
      const d = this.pillDown; if (!this.pillDragging && Math.abs(e.x - d.x) + Math.abs(e.y - d.y) > this.s(4)) this.pillDragging = true;
      if (this.pillDragging) { this.placeBar(e.x - this.dragOff.x, e.y - this.dragOff.y); this.dirty(); } return;
    }
    if (this.dragging) { this.ghost = this.dockTarget(e); this.placeBar(e.x - this.dragOff.x, e.y - this.dragOff.y); this.dirty(); return; }
    if (this.cur) {
      const c = this.cur, l = c.pts[c.pts.length - 1];
      if (c.tool === 'pen' || c.tool === 'marker') { if (l.x === e.x && l.y === e.y) return; c.pts.push(e); } else c.b = shift ? this.constrain(c.tool, c.a, e) : e;
      this.dirty(); return;
    }
    if (this.tool === 'sticker') { this.mouse = e; this.dirty(); } else this.mouse = null;
    const base = this.interact ? 'default' : this.tool === 'text' ? 'text' : 'crosshair';
    if (this.tour !== null) { const h = this.tourHit(e.x, e.y); if (h !== this.tourHover) { this.tourHover = h; this.dirty(); } cur(h >= 0 ? 'pointer' : 'default'); return; }
    if (this.keysSheet) { cur('default'); return; }
    if (this.pop) {
      const h = this.popHit(e.x, e.y); if (h !== this.popHover) { this.popHover = h; this.dirty(); }
      if (h >= 0) { cur('pointer'); return; } if (inside(this.pop.r, e.x, e.y)) { cur('default'); return; }
    }
    if (this.collapsed) { const o = this.visible && inside(this.pillRect, e.x, e.y); cur(o ? 'pointer' : base); if (o !== this.hoverPill) { this.hoverPill = o; this.dirty(); } return; }
    const over = this.visible && inside(this.bar, e.x, e.y), h = over ? this.hitBtn(e.x, e.y) : -1, gr = over && h < 0;
    cur(h >= 0 ? 'pointer' : gr ? 'move' : base);
    if (h !== this.hover || gr !== this.hoverGrip) { this.hover = h; this.hoverGrip = gr; this.dirty(); }
  }
  up() {
    if (this.snip?.start) { this.finishSnip(); return; }
    if (this.pillDown) { this.pillDown = null; if (this.pillDragging) { this.pillDragging = false; this.saveBarPos(); this.dirty(); } else this.setCollapsed(false); return; }
    if (this.dragging) {
      this.dragging = false; const g = this.ghost; this.ghost = null;
      if (g) { if (g.v !== this.vertical) { this.applyBuild(g.v); this.placeBar(this.bar.x, this.bar.y); } this.slideBarTo({ x: g.r.x, y: g.r.y }); } else this.saveBarPos();
      this.dirty(); return;
    }
    const s = this.cur; if (!s) return; this.cur = null;
    if (s.tool === 'pen' || s.tool === 'marker' || Math.abs(s.a.x - s.b.x) + Math.abs(s.a.y - s.b.y) > 3) this.commit(s); else this.dirty();
  }
  leave() { this.mouse = null; this.hover = -1; this.hoverGrip = this.hoverPill = false; this.popHover = -1; this.tourHover = -1; this.dirty(); }
  endTextInput() { this.stage.endText?.(); }
  /** returns true when the key was used */
  key(e) {
    const k = e.key, l = k.length === 1 ? k.toLowerCase() : k, ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (this.tour !== null) {
      if (e.altKey) return false;
      if (k === 'Enter' || k === ' ' || k === 'ArrowRight') this.tourStep(1); else if (k === 'ArrowLeft') this.tourStep(-1);
      else if (k === 'Escape') { if (this.tour === ASK) this.answerStartup(false); else if (this.tour === NOTE) this.endTour(); else this.skipTour(); } else return false;
      return true;
    }
    if (this.snip) { if (k === 'Escape') this.cancelSnip(); return !ctrl && k !== 'Tab'; }
    if (this.interact) return false;
    if (this.keysSheet && (k === 'Escape' || k === 'F1')) { this.toggleKeys(); return true; }
    if (this.pop && k === 'Escape') { this.closePop(); return true; }
    if (this.textShape) {
      if (k === 'Escape') { this.textShape = null; this.endTextInput(); this.dirty(); return true; }
      if (k === 'Enter' && !e.shiftKey) { this.commitText(); return true; }
      if (!ctrl || !'zys'.includes(l)) return false;
    }
    if (e.altKey) return false;
    if (ctrl) { const f = { z: () => this.undo(), y: () => this.redo(), c: () => this.copy(), s: () => this.save() }[l]; if (!f || e.shiftKey) return false; f(); return true; }
    const tl = { p: 'pen', l: 'line', a: 'arrow', r: 'rect', e: 'ellipse', o: 'ellipse', h: 'marker', t: 'text', k: 'sticker', c: 'censor', x: 'censor' }[l];
    if (tl) { this.setTool(tl); return true; }
    if (l >= '1' && l <= '8' && l.length === 1) { this.setColor(+l - 1); return true; }
    switch (l) {
      case 'Escape': if (this.cur) { this.cur = null; this.dirty(); } else this.close(); break;
      case '?': case 'F1': this.toggleKeys(); break;
      case 'w': this.closePop(); this.toggleBoard(); break;
      case 's': this.enterSnip(false); break;
      case 'f': this.toggleLive(); break;
      case 'i': this.setInteract(true); break;
      case 'v': this.setVertical(!this.vertical); this.saveBarPos(); break;
      case 'Tab': this.closePop(); this.visible = !this.visible; this.hover = -1; this.hoverPill = false; this.dirty(); break;
      case 'Delete': case 'Backspace': this.clearAll(); break;
      case '+': case '=': this.wheel(120); break;
      case '-': case '−': this.wheel(-120); break;
      default: return false;
    }
    return true;
  }
}
