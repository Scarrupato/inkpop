// Paints what the browser shows onto a canvas, so the app can copy, snip and pixelate the page itself.
// It knows only what this page uses: backgrounds, borders, text, canvases, pictures and inline drawings.
const svgs = new WeakMap();
function drawing(el) { // inline SVG as a picture, once
  let im = svgs.get(el);
  if (!im) {
    const k = el.cloneNode(true), b = el.getBoundingClientRect(); k.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); k.setAttribute('width', b.width * 2); k.setAttribute('height', b.height * 2);
    k.style.color = getComputedStyle(el).color; im = new Image(); im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(k))}`; svgs.set(el, im);
  }
  return im;
}
export const prepare = () => document.querySelectorAll('main svg, header svg').forEach((e) => { if (e.getClientRects().length) drawing(e); });
const words = document.createRange();
function paintText(c, node, st) {
  const s = node.data; if (!/\S/.test(s)) return;
  c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; c.fillStyle = st.color; c.letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  const up = c.measureText('x'), put = (t, b) => { const a = up.fontBoundingBoxAscent, d = up.fontBoundingBoxDescent; c.fillText(t, b.left, b.top + (b.height - a - d) / 2 + a); };
  words.selectNodeContents(node); const all = words.getClientRects();
  if (all.length === 1) { put(s.trim().replace(/\s+/g, ' '), all[0]); return; }
  for (const m of s.matchAll(/\S+/g)) { words.setStart(node, m.index); words.setEnd(node, m.index + m[0].length); const b = words.getBoundingClientRect(); if (b.width) put(m[0], b); }
}
function walk(c, el, h) {
  if (el.hasAttribute('data-ink')) return;
  const b = el.getBoundingClientRect(), out = b.bottom < 0 || b.top > h; if (out && b.height) return;
  const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return;
  c.globalAlpha = +st.opacity;
  const rad = Math.min(parseFloat(st.borderTopLeftRadius) * (st.borderTopLeftRadius.endsWith('%') ? b.width / 100 : 1) || 0, b.width / 2, b.height / 2), bw = parseFloat(st.borderTopWidth) || 0;
  if (!/, 0\)$/.test(st.backgroundColor) && st.backgroundColor !== 'transparent') { c.fillStyle = st.backgroundColor; c.beginPath(); c.roundRect(b.left, b.top, b.width, b.height, rad); c.fill(); }
  if (bw && st.borderTopStyle !== 'none') { c.strokeStyle = st.borderTopColor; c.lineWidth = bw; c.beginPath(); if (parseFloat(st.borderLeftWidth)) c.roundRect(b.left + bw / 2, b.top + bw / 2, b.width - bw, b.height - bw, Math.max(0, rad - bw / 2)); else { c.moveTo(b.left, b.top + bw / 2); c.lineTo(b.right, b.top + bw / 2); } c.setLineDash(st.borderTopStyle === 'dashed' ? [6, 6] : []); c.stroke(); c.setLineDash([]); }
  const tag = el.tagName.toLowerCase();
  if (tag === 'canvas' || tag === 'img' || tag === 'svg') {
    const src = tag === 'svg' ? drawing(el) : el; if ((src.complete ?? true) && (src.naturalWidth ?? src.width)) { c.save(); if (rad) { c.beginPath(); c.roundRect(b.left, b.top, b.width, b.height, rad); c.clip(); } try { c.drawImage(src, b.left, b.top, b.width, b.height); } catch { /* not ready */ } c.restore(); }
    c.globalAlpha = 1; return;
  }
  for (const n of el.childNodes) { if (n.nodeType === 3) paintText(c, n, st); else if (n.nodeType === 1) walk(c, n, h); }
  c.globalAlpha = 1;
}
export function paint(canvas, dpr) {
  const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); const h = canvas.height / dpr;
  c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width / dpr, h);
  walk(c, document.querySelector('main'), h); walk(c, document.querySelector('header'), h);
  c.letterSpacing = '0px'; c.setTransform(1, 0, 0, 1, 0, 0);
}
