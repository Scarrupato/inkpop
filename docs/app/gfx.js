// The app's drawing layer in the browser: a port of src/gdip.rs, icons.rs, stickers.rs, glass.rs and logo.rs.
// Coordinates are physical pixels, as in the app. GDI+ puts pixel centers on whole numbers, so everything
// drawn without PixelOffsetHighQuality is shifted by half a pixel (see G.off).

export const rgb = (r, g, b) => ((0xff << 24) | (r << 16) | (g << 8) | b) >>> 0;
const clamp255 = (v) => Math.max(0, Math.min(255, Math.trunc(v)));
export const alpha = (a, c) => ((c & 0xffffff) | (clamp255(a) << 24)) >>> 0;
export const cr = (c) => (c >>> 16) & 255, cg = (c) => (c >>> 8) & 255, cb = (c) => c & 255, ca = (c) => c >>> 24;
export const WHITE = 0xffffffff, BLACK = 0xff000000;
export const css = (c) => `rgba(${cr(c)},${cg(c)},${cb(c)},${ca(c) / 255})`;
export const lum = (c) => Math.trunc((cr(c) * 299 + cg(c) * 587 + cb(c) * 114) / 1000);
export const blend = (a, b, t) => {
  const m = (x, y) => Math.trunc(x + (y - x) * t);
  return rgb(m(cr(a), cr(b)), m(cg(a), cg(b)), m(cb(a), cb(b)));
};
/** f32::round_ties_even */
export const rnd = (v) => { const r = Math.round(v); return Math.abs(v % 1) === 0.5 && r % 2 ? r - 1 : r; };

// ---------------------------------------------------------------- integer rectangles
export const R = (x, y, w, h) => ({ x, y, w, h });
export const right = (r) => r.x + r.w, bottom = (r) => r.y + r.h;
export const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
export const inflate = (r, a, b = a) => R(r.x - a, r.y - b, r.w + 2 * a, r.h + 2 * b);
export const offset = (r, a, b) => R(r.x + a, r.y + b, r.w, r.h);
export const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return R(x, y, Math.max(right(a), right(b)) - x, Math.max(bottom(a), bottom(b)) - y); };
export const intersect = (a, b) => {
  const l = Math.max(a.x, b.x), t = Math.max(a.y, b.y), r = Math.min(right(a), right(b)), m = Math.min(bottom(a), bottom(b));
  return r >= l && m >= t ? R(l, t, r - l, m - t) : R(0, 0, 0, 0);
};
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------------------------------------------------------------- paths
export function roundRect(x, y, w, h, r) {
  const p = new Path2D(), d = Math.max(0, Math.min(r, w / 2, h / 2));
  p.moveTo(x, y + d); p.arc(x + d, y + d, d, Math.PI, 1.5 * Math.PI);
  p.arc(x + w - d, y + d, d, 1.5 * Math.PI, 2 * Math.PI);
  p.arc(x + w - d, y + h - d, d, 0, 0.5 * Math.PI);
  p.arc(x + d, y + h - d, d, 0.5 * Math.PI, Math.PI);
  p.closePath();
  return p;
}
export const roundR = (r, rad) => roundRect(r.x, r.y, r.w, r.h, rad);
const deg = Math.PI / 180;
const arcTo = (p, x, y, w, h, s, sw) => p.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, s * deg, (s + sw) * deg, sw < 0);

// ---------------------------------------------------------------- drawing
let probe;
export class G {
  /** `off`: 0.5 as GDI+ does by default, 0 for PixelOffsetHighQuality */
  constructor(ctx, off = 0.5) { this.c = ctx; this.off = off; }
  at(off, fn) { const o = this.off; this.off = off; fn(this); this.off = o; }
  sh(fn) { const { c, off } = this; if (!off) { fn(c); return; } c.save(); c.translate(off, off); fn(c); c.restore(); }
  pen(col, w, round, dash) {
    const c = this.c;
    c.strokeStyle = typeof col === 'number' ? css(col) : col;
    c.lineWidth = w;
    c.lineCap = round ? 'round' : 'butt';
    c.lineJoin = round ? 'round' : 'miter';
    c.setLineDash(dash ? [3 * w, w] : []);
  }
  fill(col, path) { this.sh((c) => { c.fillStyle = typeof col === 'number' ? css(col) : col; c.fill(path); }); }
  stroke(col, w, path, o = {}) { this.sh((c) => { this.pen(col, w, o.round, o.dash); c.stroke(path); }); }
  fillRect(col, r) { this.c.fillStyle = css(col); this.c.fillRect(r.x, r.y, r.w, r.h); }
  rect(col, w, r, o) { const p = new Path2D(); p.rect(r.x, r.y, r.w, r.h); this.stroke(col, w, p, o); }
  disc(col, x, y, w, h = w) { const p = new Path2D(); p.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); this.fill(col, p); }
  ring(col, w, x, y, dx, dy = dx, o) { const p = new Path2D(); p.ellipse(x + dx / 2, y + dy / 2, dx / 2, dy / 2, 0, 0, 7); this.stroke(col, w, p, o); }
  lines(col, w, pts, o = { round: true }, close = false) {
    const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); if (close) p.closePath();
    this.stroke(col, w, p, o);
  }
  poly(col, pts) { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); this.fill(col, p); }
}

// ---------------------------------------------------------------- text, measured as GdipMeasureString does:
// letters counted 3 % wider than they are drawn, a sixth of an em of space on each side, lines of 1.25 em
// and an eighth of an em below
export const font = (px, bold, fam) => ({ px, bold, fam, css: `${bold ? 700 : 500} ${px}px ${fam}` });
export function useFont(c, f) { c.font = f.css; c.fontKerning = 'none'; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; }
export function advance(s, f) {
  probe ??= document.createElement('canvas').getContext('2d');
  useFont(probe, f);
  return probe.measureText(s).width;
}
export const measure = (s, f) => [advance(s, f) * 1.03 + f.px / 3, f.px * 1.375];
const BASE = 1.0; // Quicksand's ascent
export function text(g, s, f, col, x, y) {
  const c = g.c; useFont(c, f); c.fillStyle = css(col);
  c.fillText(s, x + f.px / 6, y + f.px * BASE);
}
export function wrap(s, f, width) {
  const max = (width - f.px / 3) / 1.03, out = [];
  for (const para of s.split('\n')) {
    let line = '';
    // languages without spaces break between characters
    const parts = /[\u3000-\u9fff\uac00-\ud7af]/.test(para) && !/ .* .* /.test(para) ? [...para] : para.split(/(?<= )/);
    for (const w of parts) {
      if (line && advance((line + w).trimEnd(), f) > max) { out.push(line.trimEnd()); line = w; } else line += w;
    }
    out.push(line);
  }
  return out;
}
/** text inside a box: h and v are 0 near, 1 center, 2 far */
export function textIn(g, s, f, col, r, h, v, rtl, lines = [s]) {
  const c = g.c; useFont(c, f); c.fillStyle = css(col);
  const lh = f.px * 1.25, H = lines.length * lh + f.px * 0.125;
  let y = r.y + (v === 1 ? (r.h - H) / 2 : 0) + f.px * BASE;
  c.direction = rtl ? 'rtl' : 'ltr';
  for (const l of lines) {
    const w = advance(l, f);
    const near = rtl ? r.x + r.w - f.px / 6 - w : r.x + f.px / 6;
    c.fillText(l, h === 1 ? r.x + (r.w - w) / 2 : near, y);
    y += lh;
  }
  c.direction = 'ltr';
}

// ---------------------------------------------------------------- icons, on a 24 x 24 grid
export const strokeFor = (px) => (px <= 20.5 ? 2.6 : px <= 32.5 ? 2.3 : 2.0);
export function icon(g, name, x, y, size, col) {
  const c = g.c, w = strokeFor(size);
  c.save(); c.translate(x, y); c.scale(size / 24, size / 24);
  const q = new G(c, 0);
  const L = (...p) => { const a = []; for (let i = 0; i < p.length; i += 2) a.push([p[i], p[i + 1]]); q.lines(col, w, a); };
  const P = (...p) => { const a = []; for (let i = 0; i < p.length; i += 2) a.push([p[i], p[i + 1]]); q.lines(col, w, a, { round: true }, true); };
  const S = (p) => q.stroke(col, w, p, { round: true });
  const RR = (...a) => S(roundRect(...a));
  const D = (...a) => q.disc(col, ...a);
  const O = (...a) => q.ring(col, w, ...a);
  const A = (...a) => { const p = new Path2D(); arcTo(p, ...a); S(p); };
  switch (name) {
    case 'pen': P(17.2, 2.8, 21.2, 6.8, 7.6, 20.4, 2.6, 21.4, 3.6, 16.4); L(15, 5, 19, 9); break;
    case 'line': L(5.5, 18.5, 18.5, 5.5); D(3, 16, 5); D(16, 3, 5); break;
    case 'arrow': L(5.5, 18.5, 18, 6); L(8.5, 6, 18, 6, 18, 15.5); break;
    case 'rect': RR(3.5, 5.5, 17, 13, 2.5); break;
    case 'ellipse': O(3, 5, 18, 14); break;
    case 'marker': L(9, 11, 3, 17, 3, 20, 12, 20, 15, 17); L(21.5, 12.5, 17.4, 16.6, 14.6, 16.6, 9.4, 11.4, 9.4, 8.6, 13.5, 4.5); break;
    case 'text': L(4.5, 7.5, 4.5, 4.5, 19.5, 4.5, 19.5, 7.5); L(12, 4.5, 12, 19.5); L(9, 19.5, 15, 19.5); break;
    case 'censor': S(new Path2D('M3 12C5.6 7.6 8.6 5.8 12 5.8S18.4 7.6 21 12C18.4 16.4 15.4 18.2 12 18.2S5.6 16.4 3 12Z')); O(9.3, 9.3, 5.4); L(4, 20, 20, 4); break;
    case 'undo': { L(9, 14, 4, 9, 9, 4); const p = new Path2D(); p.moveTo(4, 9); p.lineTo(14.5, 9); arcTo(p, 9, 9, 11, 11, -90, 180); p.lineTo(11, 20); S(p); break; }
    case 'redo': { L(15, 14, 20, 9, 15, 4); const p = new Path2D(); p.moveTo(20, 9); p.lineTo(9.5, 9); arcTo(p, 4, 9, 11, 11, 270, -180); p.lineTo(13, 20); S(p); break; }
    case 'trash':
      L(3.5, 6.5, 20.5, 6.5); L(5.5, 6.5, 6.5, 19, 8, 20.5, 16, 20.5, 17.5, 19, 18.5, 6.5);
      L(8.5, 6.5, 8.5, 4.5, 9.5, 3.5, 14.5, 3.5, 15.5, 4.5, 15.5, 6.5); L(10, 11, 10, 16.5); L(14, 11, 14, 16.5); break;
    case 'board': RR(2.5, 3.5, 19, 12.5, 2); L(12, 16, 8, 21); L(12, 16, 16, 21); L(6.5, 12, 9.5, 9, 12, 11, 16.5, 7); break;
    case 'copy': {
      RR(8.5, 8.5, 12.5, 12.5, 2.5); const p = new Path2D(); p.moveTo(8.5, 15.5); p.lineTo(5.5, 15.5); arcTo(p, 3, 10.5, 5, 5, 90, 90);
      arcTo(p, 3, 3, 5, 5, 180, 90); arcTo(p, 10.5, 3, 5, 5, 270, 90); p.lineTo(15.5, 8.5); S(p); break;
    }
    case 'save': L(12, 3.5, 12, 15); L(7, 10, 12, 15, 17, 10); L(3.5, 15, 3.5, 18.5, 5.5, 20.5, 18.5, 20.5, 20.5, 18.5, 20.5, 15); break;
    case 'settings': {
      const a = []; const pol = (t, r) => a.push(12 + Math.cos(t) * r, 12 + Math.sin(t) * r);
      for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4; pol(t - 0.27, 7.2); pol(t - 0.15, 9.6); pol(t + 0.15, 9.6); pol(t + 0.27, 7.2); }
      P(...a); O(9, 9, 6); break;
    }
    case 'close': L(6.5, 6.5, 17.5, 17.5); L(17.5, 6.5, 6.5, 17.5); break;
    case 'grip': for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) D(7.4 + i * 6, 4.4 + j * 6, 3.2); break;
    case 'gripH': for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) D(4.4 + i * 6, 7.4 + j * 6, 3.2); break;
    case 'snip': L(3.5, 8.5, 3.5, 3.5, 8.5, 3.5); L(15.5, 3.5, 20.5, 3.5, 20.5, 8.5); L(20.5, 15.5, 20.5, 20.5, 15.5, 20.5); L(8.5, 20.5, 3.5, 20.5, 3.5, 15.5); O(8.5, 8.5, 7); break;
    case 'sticker': {
      const p = new Path2D(); p.moveTo(14.5, 20.5); p.lineTo(6, 20.5); arcTo(p, 3.5, 15.5, 5, 5, 90, 90); arcTo(p, 3.5, 3.5, 5, 5, 180, 90); arcTo(p, 15.5, 3.5, 5, 5, 270, 90); p.lineTo(20.5, 14.5); p.closePath(); S(p);
      L(20.5, 14.5, 15.5, 14.5, 14.5, 15.5, 14.5, 20.5); L(8.5, 11.5, 10.5, 13.5, 14.5, 9); break;
    }
    case 'more': for (const u of [5.5, 12, 18.5]) D(u - 1.7, 10.3, 3.4); break;
    case 'help': O(3, 3, 18); A(9.3, 6.6, 5.4, 5.4, 180, 230); L(12, 12.2, 12, 13.6); D(11, 15.9, 2); break;
    case 'pointer': P(6, 3.5, 6, 18.5, 10, 14.8, 12.8, 20.8, 15.4, 19.6, 12.7, 13.8, 18, 13.6); break;
    case 'static': RR(3.5, 4.5, 17, 15, 2.5); L(10, 9, 10, 15); L(14, 9, 14, 15); break;
    case 'rotate': RR(3.5, 14.5, 10, 6, 1.5); RR(14.5, 3.5, 6, 10, 1.5); A(3.5, 4, 14, 14, 180, 75); L(5.5, 6, 8.6, 5, 8.8, 8.3); break;
    case 'collapse': L(7, 8, 12, 13, 17, 8); L(6, 18.5, 18, 18.5); break;
    default:
  }
  c.restore();
}

// ---------------------------------------------------------------- stickers
export const STICKERS = ['stCheck', 'stCross', 'stWarn', 'stQuestion', 'stInfo', 'stStar', 'stHeart', 'stNumber', 'stClick', 'stNo'];
export const NUMBER = 7;
export function sticker(g0, kind, cx, cy, size, color, num, al, fam) {
  const g = new G(g0.c, 0), x0 = cx - size / 2, y0 = cy - size / 2, INK = 0xff111111;
  const p = (u, v) => [x0 + u * size, y0 + v * size];
  const a = (c) => alpha(ca(c) * al, c);
  const lw = Math.max(size * 0.085, 1.8), d = lw * 1.25;
  const disc = (c) => g.disc(a(c), x0, y0, size);
  const seg = (c, w, m, n) => g.lines(a(c), w, [m, n]);
  switch (kind) {
    case 0: disc(0xff22c55e); g.lines(a(WHITE), lw, [p(0.3, 0.52), p(0.44, 0.66), p(0.71, 0.38)]); break;
    case 1: disc(0xffef4444); seg(WHITE, lw, p(0.36, 0.36), p(0.64, 0.64)); seg(WHITE, lw, p(0.64, 0.36), p(0.36, 0.64)); break;
    case 2: {
      const t = [p(0.5, 0.12), p(0.92, 0.86), p(0.08, 0.86)]; g.poly(a(0xfff59e0b), t); g.lines(a(0xfff59e0b), size * 0.1, t, { round: true }, true);
      seg(INK, lw, p(0.5, 0.42), p(0.5, 0.6)); g.disc(a(INK), cx - d / 2, y0 + 0.73 * size - d / 2, d); break;
    }
    case 3: {
      disc(0xff3b82f6); const q = new Path2D(); arcTo(q, x0 + 0.38 * size, y0 + 0.25 * size, 0.24 * size, 0.24 * size, 190, 250);
      q.lineTo(...p(0.5, 0.51)); q.lineTo(...p(0.5, 0.57)); g.stroke(a(WHITE), lw, q, { round: true });
      g.disc(a(WHITE), cx - d / 2, y0 + 0.72 * size - d / 2, d); break;
    }
    case 4: disc(0xff0ea5e9); g.disc(a(WHITE), cx - d / 2, y0 + 0.31 * size - d / 2, d); seg(WHITE, lw, p(0.5, 0.45), p(0.5, 0.7)); break;
    case 5: {
      const s = []; for (let i = 0; i < 10; i++) { const t = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.19 : 0.44; s.push([cx + Math.cos(t) * r * size, cy + 0.03 * size + Math.sin(t) * r * size]); }
      g.poly(a(0xfffacc15), s); g.lines(a(0xfffacc15), size * 0.06, s, { round: true }, true); break;
    }
    case 6: {
      const h = new Path2D(), m = new DOMMatrix([size / 24, 0, 0, size / 24, x0, y0]);
      h.addPath(new Path2D('M12 20.5C6 16.2 2.6 12.7 2.6 9C2.6 6 4.9 3.8 7.7 3.8C9.5 3.8 11.1 4.8 12 6.4C12.9 4.8 14.5 3.8 16.3 3.8C19.1 3.8 21.4 6 21.4 9C21.4 12.7 18 16.2 12 20.5Z'), m);
      g.fill(a(0xffec4899), h); g.stroke(a(0xffec4899), size * 0.05, h, { round: true }); break;
    }
    case 7: {
      const c = alpha(255, color), n = String(num); disc(c);
      const f = font(size * (n.length >= 3 ? 0.38 : n.length === 2 ? 0.48 : 0.56), true, fam);
      const k = g.c; useFont(k, f); const b = k.measureText(n);
      k.fillStyle = css(a(lum(c) > 150 ? INK : WHITE));
      k.fillText(n, cx - (b.actualBoundingBoxRight - b.actualBoundingBoxLeft) / 2, cy + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2); break;
    }
    case 8: {
      const ar = [p(0.36, 0.26), p(0.36, 0.8), p(0.49, 0.67), p(0.58, 0.86), p(0.66, 0.82), p(0.57, 0.64), p(0.74, 0.64)];
      const ray = [[p(0.25, 0.24), p(0.18, 0.17)], [p(0.36, 0.16), p(0.36, 0.07)], [p(0.25, 0.36), p(0.15, 0.36)]];
      const hw = Math.max(size * 0.13, 3), iw = Math.max(size * 0.065, 1.6), o = { round: true };
      g.lines(a(WHITE), hw, ar, o, true); ray.forEach((r) => g.lines(a(WHITE), hw, r)); g.poly(a(WHITE), ar);
      g.lines(a(INK), iw, ar, o, true); ray.forEach((r) => g.lines(a(INK), iw, r)); break;
    }
    default: {
      disc(0xffef4444); const r = 0.22 * size, o = r * Math.SQRT1_2;
      g.ring(a(WHITE), lw, cx - r, cy - r, 2 * r); g.lines(a(WHITE), lw, [[cx - o, cy - o], [cx + o, cy + o]]);
    }
  }
}

// ---------------------------------------------------------------- glass
const scratch = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
export const newCanvas = scratch;
const small = [null, null];
function pooled(i, w, h) {
  const c = (small[i] ??= document.createElement('canvas'));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d', { willReadFrequently: i === 1 }); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  return [c, x];
}
/** the `target` part of what `srcs` show (bottom first), shrunk 16 times and saturated: painted back large it is the app's blur */
export function blurred(srcs, target, pad, full) {
  const area = intersect(inflate(target, pad), full);
  if (area.w < 1 || area.h < 1) return null;
  const w1 = Math.max(1, Math.trunc(area.w / 4)), h1 = Math.max(1, Math.trunc(area.h / 4));
  const w2 = Math.max(1, Math.trunc(w1 / 4)), h2 = Math.max(1, Math.trunc(h1 / 4));
  const [a, ax] = pooled(0, w1, h1);
  ax.fillStyle = '#000'; ax.fillRect(0, 0, w1, h1);
  for (const src of srcs) ax.drawImage(src, area.x, area.y, area.w, area.h, 0, 0, w1, h1);
  const [, bx] = pooled(1, w2, h2); bx.drawImage(a, 0, 0, w1, h1, 0, 0, w2, h2);
  const im = bx.getImageData(0, 0, w2, h2), d = im.data, s = 1.7, k = 1 - s;
  let sum = 0, n = 0;
  const tx0 = target.x - area.x, ty0 = target.y - area.y;
  for (let y = 0, i = 0; y < h2; y++) for (let x = 0; x < w2; x++, i += 4) {
    const l = k * (d[i] * 0.3086 + d[i + 1] * 0.6094 + d[i + 2] * 0.082);
    d[i] = l + s * d[i]; d[i + 1] = l + s * d[i + 1]; d[i + 2] = l + s * d[i + 2]; d[i + 3] = 255;
    const px = ((x + 0.5) * area.w) / w2, py = ((y + 0.5) * area.h) / h2;
    if (px >= tx0 && px < tx0 + target.w && py >= ty0 && py < ty0 + target.h) { sum += (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; n++; }
  }
  const out = scratch(w2, h2); out.getContext('2d').putImageData(im, 0, 0);
  return { img: out, area, behind: n ? Math.trunc(sum / n) : 128 };
}
export function tintFor(bar, behind, strong) {
  const extra = strong ? 24 : 0;
  return lum(bar) < 140 ? clamp(112 + Math.trunc((behind * 2) / 5) + extra, 108, 228) : clamp(100 + Math.trunc(((255 - behind) * 3) / 10) + extra, 96, 210);
}
export function paintBlur(c, b) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(b.img, b.area.x, b.area.y, b.area.w, b.area.h); }
export function glass(g, r, rad, bg, bar) {
  const c = g.c, path = roundR(r, rad), dark = lum(bar) < 140;
  if (bg?.css) { // the blur is a page element under this canvas: cut a window for it
    c.save(); c.globalCompositeOperation = 'destination-out'; g.fill(0xff000000, path); c.restore();
    g.fill(alpha(tintFor(bar, bg.behind, false), bar), path);
  } else if (bg) {
    c.save(); c.beginPath(); c.translate(g.off, g.off); c.clip(path); c.translate(-g.off, -g.off); paintBlur(c, bg); c.restore();
    g.fill(alpha(tintFor(bar, bg.behind, false), bar), path);
  } else g.fill(alpha(250, bar), path);
  const v = (a, b) => { const q = c.createLinearGradient(0, r.y - 1, 0, bottom(r) + 1); q.addColorStop(0, css(alpha(a, WHITE))); q.addColorStop(1, css(alpha(b, WHITE))); return q; };
  g.fill(v(dark ? 30 : 46, 0), path);
  g.stroke(alpha(dark ? 70 : 30, BLACK), 1, roundR(inflate(r, 1), rad + 1));
  g.stroke(v(dark ? 120 : 230, dark ? 14 : 90), 1, roundR(R(r.x, r.y, r.w - 1, r.h - 1), rad));
}

// ---------------------------------------------------------------- logo (the original paths of res/logo)
const FRAME = 'M216 92 V84 A44 44 0 0 0 172 40 H84 A44 44 0 0 0 40 84 V172 A44 44 0 0 0 84 216 H172 A44 44 0 0 0 216 172 V156';
const FRAME_S = 'M216 90 V84 A44 44 0 0 0 172 40 H84 A44 44 0 0 0 40 84 V172 A44 44 0 0 0 84 216 H172 A44 44 0 0 0 216 172 V158';
const INKP = 'M78 184 C86 130 128 70 182 84 C210 92 206 162 162 162 C120 162 128 124 178 124 H236';
const WORD = 'M0 0 V-100 M50 -100 V0 M50 -62 A38 38 0 0 1 126 -62 V0 M174 -150 V0 M236 -100 L178 -42 M198 -60 L240 0 M290 -100 V52 M290 -50 A50 50 0 1 1 390 -50 A50 50 0 1 1 290 -50 M478 -102 A52 52 0 1 1 478 2 A52 52 0 1 1 478 -102 M566 -100 V52 M566 -50 A50 50 0 1 1 666 -50 A50 50 0 1 1 566 -50';
export function symbol(c, x, y, size, col, sm = size <= 32) {
  c.save(); c.translate(x, y); c.scale(size / 256, size / 256); c.translate(-6, 0);
  c.strokeStyle = css(col); c.lineWidth = sm ? 24 : 20; c.lineCap = c.lineJoin = 'round'; c.setLineDash([]);
  c.stroke(new Path2D(sm ? FRAME_S : FRAME)); c.stroke(new Path2D(INKP)); c.restore();
}
export function lockup(c, x, y, h, col) {
  symbol(c, x, y, h, col, false);
  c.save(); c.translate(x, y); c.scale(h / 256, h / 256); c.translate(310, 176);
  c.strokeStyle = c.fillStyle = css(col); c.lineWidth = 20; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(WORD));
  c.beginPath(); c.arc(0, -136, 15, 0, 7); c.fill(); c.restore();
}
export function appIcon(c, x, y, size) {
  const k = size / 256; c.fillStyle = '#000'; c.fill(roundRect(x, y, size, size, 57.6 * k));
  symbol(c, x + 21.08 * k, y + 24.32 * k, size * 0.81, WHITE, true);
}

// ---------------------------------------------------------------- themes (src/settings.rs)
export function theme(kind, custom) {
  let bar, fg, accent, accentFg, glow;
  if (kind === 1) { bar = rgb(250, 250, 252); fg = rgb(28, 28, 34); accent = rgb(79, 70, 229); accentFg = WHITE; glow = accent; }
  else if (kind === 2) { bar = alpha(255, custom); fg = lum(bar) > 150 ? rgb(24, 24, 30) : WHITE; accent = fg; accentFg = bar; glow = fg; }
  else { bar = rgb(28, 29, 35); fg = WHITE; accent = rgb(99, 102, 241); accentFg = WHITE; glow = rgb(129, 140, 248); }
  const frame = kind === 1 ? rgb(28, 28, 34) : kind === 2 ? (lum(bar) < 70 || lum(bar) > 215 ? fg : bar) : WHITE;
  return { bar, fg, hover: alpha(38, fg), accent, accentFg, glow, border: alpha(50, fg), frame };
}
