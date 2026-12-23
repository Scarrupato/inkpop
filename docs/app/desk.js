// The computer InkPop runs on in the demo: a small desktop with a map app that really pans, zooms and moves.
import { roundRect, appIcon, newCanvas } from './gfx.js';

const UI = '"Segoe UI", system-ui, sans-serif';
export const PLACES = { station: { x: 690, y: 590, name: 'Station' }, market: { x: 885, y: 345, name: 'Market hall' }, lido: { x: 1172, y: 425, name: 'Lido' } };
const LINES = [['Start', '9:30, Station'], ['Coffee', '10:45, Market hall'], ['Swim', '12:00, Lido']];
const ROT = -0.23, CX = 800, CY = 500;
const rand = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const bez = (p, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return { x: a * p[0] + b * p[2] + c * p[4] + d * p[6], y: a * p[1] + b * p[3] + c * p[5] + d * p[7] }; };
const RIVER = 'M1600 -900 C1560 -300 1290 60 1310 470 S1130 900 1060 1300 S900 1800 760 2200';
const ROADS = [
  { p: [-900, 860, 100, 640, 700, 760, 2500, 300], w: 26, main: true }, { p: [500, -900, 640, 200, 820, 420, 760, 2100], w: 24, main: true },
  { p: [-900, 120, 300, 330, 900, 120, 2500, -60], w: 22 }, { p: [-900, 1290, 300, 1090, 1100, 1180, 2500, 900], w: 22 },
];
const RAIL = [-900, 470, 200, 620, 760, 560, 2500, 1120];
const PARKS = [[985, 505, 105, 72], [420, 330, 150, 110], [1500, 640, 170, 220], [300, 960, 210, 110], [1010, -60, 150, 110], [-160, 620, 160, 130], [1560, 60, 130, 120]];

export class Desk {
  constructor(canvas) { this.canvas = canvas; this.c = canvas.getContext('2d'); this.base = newCanvas(1, 1); this.version = 0; this.t = 0; this.drag = null; }
  resize(w, h, k) {
    this.k = k; this.w = w / k; this.h = h / k; this.canvas.width = this.base.width = w; this.canvas.height = this.base.height = h;
    this.phone = this.w < 640; this.bar = this.phone ? 40 : 44; this.title = 34;
    this.home(); this.paintBase(); this.tick(0, true);
  }
  recentre() { if (this.moved) { this.home(); this.paintBase(); this.tick(0, true); } }
  home() { this.moved = false; this.view = this.phone ? { x: 915, y: 520, z: Math.min(0.5, this.w / 730) } : { x: 960 - 150 / Math.min(1, this.w / 1180), y: 455, z: Math.min(1.15, Math.max(0.62, this.w / 1180)) }; }
  get card() { return this.phone ? { x: 68, y: this.h - this.bar - 168, w: this.w - 78, h: 158 } : { x: 16, y: this.title + 62, w: 268, h: 226 }; }
  toScreen(p) { return { x: this.w / 2 + (p.x - this.view.x) * this.view.z, y: this.h / 2 + (p.y - this.view.y) * this.view.z }; }
  /** where the phone number is, to hide it */
  get phoneRect() { const c = this.card; return this.phone ? { x: c.x + 86, y: c.y + 126, w: 96, h: 24 } : { x: c.x + 84, y: c.y + 187, w: 100, h: 26 }; }
  get trayRect() { return { x: this.w - (this.phone ? 92 : 116), y: this.h - this.bar, w: 36, h: this.bar }; }

  paintBase() {
    const c = this.base.getContext('2d'), { x, y, z } = this.view, k = this.k;
    c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#eeebe4'; c.fillRect(0, 0, this.w, this.h);
    c.setTransform(k * z, 0, 0, k * z, k * (this.w / 2 - x * z), k * (this.h / 2 - y * z));
    const hw = this.w / 2 / z, hh = this.h / 2 / z, see = (px, py, m) => Math.abs(px - x) < hw + m && Math.abs(py - y) < hh + m;
    const cs = Math.cos(ROT), sn = Math.sin(ROT), world = (u, v) => [CX + u * cs - v * sn, CY + u * sn + v * cs];
    // blocks and buildings on a turned grid
    c.save(); c.translate(CX, CY); c.rotate(ROT);
    for (let i = -16; i < 17; i++) for (let j = -18; j < 19; j++) {
      const u = i * 118, v = j * 86, [px, py] = world(u + 59, v + 43); if (!see(px, py, 90)) continue;
      const green = rand(i, j) > 0.93; c.fillStyle = green ? '#cfe5c0' : '#e6e1d7'; c.fill(roundRect(u + 6, v + 6, 106, 74, 7));
      if (green) continue;
      const n = 2 + Math.floor(rand(i + 9, j) * 3), bw = 94 / n;
      for (let b = 0; b < n; b++) for (let q = 0; q < 2; q++) {
        const r = rand(i * 5 + b, j * 7 + q); if (r < 0.12) continue;
        c.fillStyle = r > 0.9 ? '#f3cfa8' : r > 0.5 ? '#d8d1c4' : '#dfd9ce'; c.fill(roundRect(u + 12 + b * bw, v + 12 + q * 32 + r * 4, bw - 5, 27 - r * 5, 3));
      }
    }
    c.restore();
    for (const [px, py, rx, ry] of PARKS) {
      c.fillStyle = '#bfdfae'; c.beginPath(); c.ellipse(px, py, rx, ry, ROT, 0, 7); c.fill(); c.fillStyle = '#9fcd8c';
      for (let i = 0; i < 16; i++) { const a = i * 2.4, r = Math.sqrt((i + 0.5) / 16) * 0.82; c.beginPath(); c.arc(px + Math.cos(a) * rx * r, py + Math.sin(a) * ry * r, 7 + rand(i, px) * 6, 0, 7); c.fill(); }
    }
    const river = new Path2D(RIVER); c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = '#d8e8c9'; c.lineWidth = 196; c.stroke(river); c.strokeStyle = '#8cc8ee'; c.lineWidth = 164; c.stroke(river); c.strokeStyle = '#9bd1f3'; c.lineWidth = 120; c.stroke(river);
    c.fillStyle = '#4fb3e8'; c.save(); c.translate(1182, 446); c.rotate(-0.1); c.fillStyle = '#fff'; c.fill(roundRect(-46, 6, 92, 44, 8)); c.fillStyle = '#4fb3e8'; c.fill(roundRect(-40, 12, 80, 32, 5)); c.strokeStyle = '#c9ecff'; c.lineWidth = 1.5; for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(-38, 12 + i * 8); c.lineTo(38, 12 + i * 8); c.stroke(); } c.restore();
    const path = (p) => { c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(...p.slice(2)); };
    path(RAIL); c.strokeStyle = '#fff'; c.lineWidth = 11; c.stroke(); c.strokeStyle = '#8f8b84'; c.lineWidth = 6; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.lineCap = 'butt'; c.setLineDash([12, 12]); c.stroke(); c.setLineDash([]);
    for (const r of ROADS) { path(r.p); c.strokeStyle = r.main ? '#e3b64c' : '#cfc8ba'; c.lineWidth = r.w + 4; c.stroke(); }
    for (const r of ROADS) { path(r.p); c.strokeStyle = r.main ? '#fbdc86' : '#fff'; c.lineWidth = r.w; c.stroke(); }
    c.setTransform(k, 0, 0, k, 0, 0);
    const halo = (s, p, size, col, w = 600) => { const q = this.toScreen(p); c.font = `${w} ${size}px ${UI}`; c.textAlign = 'center'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3.5; c.strokeText(s, q.x, q.y); c.fillStyle = col; c.fillText(s, q.x, q.y); };
    for (const [s, px, py] of [['Old Town', 960, 200], ['Harbour', 1490, 330], ['Southside', 640, 930], ['Orchards', 420, 335], ['Mill Hill', 1010, -60], ['Eastbank', 1600, 850], ['Fairfield', 120, 200]]) halo(s, { x: px, y: py }, 14, '#6d675d');
    for (const p of Object.values(PLACES)) {
      const q = this.toScreen(p); c.fillStyle = '#fff'; c.beginPath(); c.arc(q.x, q.y, 9, 0, 7); c.fill(); c.fillStyle = '#26231f'; c.beginPath(); c.arc(q.x, q.y, 6, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(q.x, q.y, 2.2, 0, 7); c.fill();
      halo(p.name, { x: p.x, y: p.y - 17 / z }, 13, '#26231f', 700);
    }
    this.version++;
  }
  chrome(c) {
    const { w, h, card: a, phone } = this, f = (s, wt = 400) => { c.font = `${wt} ${s}px ${UI}`; };
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#fbfaf8'; c.fillRect(0, 0, w, this.title); c.fillStyle = '#dcd8d0'; c.fillRect(0, this.title - 1, w, 1); c.fillStyle = '#26231f'; f(12.5); c.fillText('Maps', 16, 22);
    c.strokeStyle = '#55504a'; c.lineWidth = 1.1; const y = 17; c.beginPath(); c.moveTo(w - 118, y); c.lineTo(w - 108, y); c.rect(w - 73, y - 5, 10, 10); c.moveTo(w - 28, y - 5); c.lineTo(w - 18, y + 5); c.moveTo(w - 18, y - 5); c.lineTo(w - 28, y + 5); c.stroke();
    c.save(); c.shadowColor = 'rgba(40,34,24,.22)'; c.shadowBlur = 18 * this.k; c.shadowOffsetY = 4 * this.k; c.fillStyle = '#fff'; c.fill(roundRect(a.x, a.y, a.w, a.h, 10)); c.restore();
    c.fillStyle = '#26231f'; f(phone ? 15 : 17, 600); c.fillText('Saturday ride', a.x + 16, a.y + (phone ? 26 : 32));
    LINES.forEach(([l, v], i) => { const ly = a.y + (phone ? 50 + i * 20 : 64 + i * 26); f(13); c.fillStyle = '#6d675d'; c.fillText(l, a.x + 16, ly); c.fillStyle = '#26231f'; c.fillText(v, a.x + 92, ly); });
    const sy = a.y + (phone ? 102 : 134); c.fillStyle = '#e6e2da'; c.fillRect(a.x + 16, sy, a.w - 32, 1);
    [['Guide', 'Mara Lind'], ['Phone', '555 0142']].forEach(([l, v], i) => { const ly = sy + (phone ? 20 + i * 21 : 32 + i * 38); f(13); c.fillStyle = '#6d675d'; c.fillText(l, a.x + 16, ly); c.fillStyle = '#26231f'; f(13, 600); c.fillText(v, a.x + 92, ly); });
    // taskbar, with InkPop in the tray
    const ty = h - this.bar; c.fillStyle = '#ece9e3'; c.fillRect(0, ty, w, this.bar); c.fillStyle = '#d6d2c9'; c.fillRect(0, ty, w, 1);
    const cx = w / 2, cy = ty + this.bar / 2; c.fillStyle = '#fff'; c.fill(roundRect(cx - 18, cy - 17, 36, 34, 6)); c.fillStyle = '#8cc8ee'; c.fill(roundRect(cx - 11, cy - 12, 22, 22, 5)); c.fillStyle = '#26231f'; c.beginPath(); c.arc(cx, cy - 3, 4.5, 0, 7); c.moveTo(cx - 4, cy - 1); c.lineTo(cx, cy + 6); c.lineTo(cx + 4, cy - 1); c.fill(); c.fillRect(cx - 7, cy + 14, 14, 2.5);
    const tr = this.trayRect; if (this.trayHot) { c.fillStyle = 'rgba(0,0,0,.08)'; c.fill(roundRect(tr.x, tr.y + 5, tr.w, tr.h - 10, 6)); }
    appIcon(c, tr.x + 9, cy - 9, 18); c.fillStyle = '#26231f'; f(12); c.textAlign = 'right'; const d = new Date(); c.fillText(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, w - 16, cy + 4); c.textAlign = 'left';
  }
  /** moves the traffic by dt milliseconds and paints a new picture of the screen */
  tick(dt, force) {
    this.t += dt; if (!dt && !force) return;
    const { c, k } = this, z = this.view.z; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.base, 0, 0); c.setTransform(k, 0, 0, k, 0, 0);
    const unit = (p, t, len, w, col, off) => {
      const a = bez(p, t), b = bez(p, t + 0.002), n = Math.atan2(b.y - a.y, b.x - a.x), q = this.toScreen({ x: a.x - Math.sin(n) * off, y: a.y + Math.cos(n) * off });
      c.save(); c.translate(q.x, q.y); c.rotate(n); c.fillStyle = 'rgba(0,0,0,.18)'; c.fill(roundRect((-len / 2) * z, (-w / 2 + 2) * z, len * z, w * z, 3 * z)); c.fillStyle = col; c.fill(roundRect((-len / 2) * z, (-w / 2) * z, len * z, w * z, 3 * z)); c.restore();
    };
    for (let i = 0; i < 4; i++) unit(RAIL, (this.t / 60000 + 0.55 - i * 0.0125) % 1, 36, 13, i ? '#3d5a6c' : '#2c4453', 0);
    const cols = ['#d8493c', '#ffffff', '#2f6fb3', '#3a3a3a', '#ffffff', '#e8a13a'];
    ROADS.forEach((r, j) => { for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, t = (((this.t / 90000) * s + i / 9 + j * 0.07) % 1 + 1) % 1; unit(r.p, t, i % 4 === 0 ? 26 : 15, 8, cols[(i + j) % 6], s * 6); } });
    this.chrome(c); this.version++;
  }
  hitTray(x, y) { const r = this.trayRect; return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h; }
  move(x, y) {
    const t = this.hitTray(x, y); if (t !== this.trayHot) { this.trayHot = t; this.tick(0, true); }
    if (this.drag) { this.pan(this.drag.vx - (x - this.drag.x) / this.view.z, this.drag.vy - (y - this.drag.y) / this.view.z); return 'grabbing'; }
    return t || y > this.h - this.bar || y < this.title ? 'default' : 'grab';
  }
  pan(x, y) { this.moved = true; this.movedAt = performance.now(); this.view.x = Math.max(200, Math.min(1500, x)); this.view.y = Math.max(-100, Math.min(1100, y)); this.paintBase(); this.tick(0, true); }
  down(x, y) { if (y > this.title && y < this.h - this.bar) this.drag = { x, y, vx: this.view.x, vy: this.view.y }; }
  up() { this.drag = null; }
  zoom(dy, x, y) {
    const z = Math.max(0.45, Math.min(2.6, this.view.z * 1.0016 ** -dy)); if (z === this.view.z) return false;
    const wx = this.view.x + (x - this.w / 2) / this.view.z, wy = this.view.y + (y - this.h / 2) / this.view.z; this.view.z = z; this.pan(wx - (x - this.w / 2) / z, wy - (y - this.h / 2) / z); return true;
  }
}
