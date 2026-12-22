/**
 * Paints what a rider wears and looks like into one texture: fabrics, faces, and the prints of the game's own fashion houses.
 * Every region has its own ruler, roughly one unit per millimetre, so the drawing code can think in clothes instead of pixels.
 */
import '@fontsource/bodoni-moda/latin-800.css';
import '@fontsource/black-ops-one/latin-400.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/permanent-marker/latin-400.css';
import '@fontsource/pirata-one/latin-400.css';
import '@fontsource/rubik-mono-one/latin-400.css';
import '@fontsource/shrikhand/latin-400.css';
import '@fontsource/syne/latin-800.css';
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { css, dark, light, lum, mix, near, pop } from '../core/color';
import { TAU, clamp, lerp, rng, smooth } from '../core/math';
import { ATLAS, PAD, R, hairline, hash, type Rect } from './kit';
import { LABELS, WHO, type Look, type Piece } from './look';

type G = CanvasRenderingContext2D;

const FONT: Record<string, string> = { '': '900 100px "Big Shoulders Stencil Variable"', nox: '400 100px "Pirata One"', volt: '800 100px "Bodoni Moda"', harrow: '700 100px "Cinzel"', crev: '800 100px "Syne"', cinder: '400 100px "Permanent Marker"', drain: '400 100px "Rubik Mono One"', kilo: '400 100px "Black Ops One"', carp: '400 100px "Shrikhand"', loop: '900 100px "Big Shoulders Stencil Variable"' };
const TEXT: Record<string, string> = { nox: 'Nox & Thorn', volt: 'MAISON VOLT', harrow: 'HARROW & VANE', crev: 'CREVASSE', cinder: 'Cinder St.', drain: 'DRAIN', kilo: 'KILOWATT', carp: 'Lucky Carp', loop: 'LOOPOUT' };
const NUM: Record<string, string> = { '': '00', nox: '13', volt: '60', harrow: '4', crev: '88', cinder: '451', drain: '32', kilo: '240', carp: '8', loop: '50' };
/** Canvas text falls back silently, so wait for the lettering before painting. */
export const fonts = () => Promise.all(Object.values(FONT).map((f) => document.fonts.load(f, 'Aa&').catch(() => []))).then(() => {});

// ---------------------------------------------------------------------------------------------- cloth
const tiles = new Map<string, HTMLCanvasElement>();
const tile = (id: string, w: number, h: number, f: (g: G) => void) => { let c = tiles.get(id); if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')!); tiles.set(id, c); } return c; };
/** Cloudy grey that tiles, at several scales at once. */
const cloud = () => tile('cloud', 256, 256, (g) => {
  const im = g.createImageData(256, 256), r = rng(7), grids = [8, 16, 32, 64, 128].map((n) => ({ n, v: Array.from({ length: n * n }, r) }));
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    let s = 0, w = 0; for (const { n, v } of grids) { const fx = (x / 256) * n, fy = (y / 256) * n, i = Math.floor(fx), j = Math.floor(fy), u = smooth(0, 1, fx - i), t = smooth(0, 1, fy - j), at = (a: number, b: number) => v[(b % n) * n + (a % n)], k = 1 / Math.sqrt(n / 8); s += k * lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), t); w += k; }
    const q = clamp((s / w - 0.5) * 2.4 + 0.5, 0, 1) * 255, o = (y * 256 + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = q; im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
});
const knit = () => tile('knit', 32, 28, (g) => { g.lineCap = 'round'; for (const [dy, c, w] of [[2, 'rgba(0,0,0,.42)', 9], [-2, 'rgba(255,255,255,.20)', 6]] as const) for (const y of [-28, 0, 28]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(1, y + 3 + dy); g.lineTo(16, y + 23 + dy); g.lineTo(31, y + 3 + dy); g.stroke(); } });
const rib = () => tile('rib', 16, 4, (g) => { const q = g.createLinearGradient(0, 0, 16, 0); q.addColorStop(0, 'rgba(0,0,0,.42)'); q.addColorStop(0.28, 'rgba(0,0,0,0)'); q.addColorStop(0.5, 'rgba(255,255,255,.13)'); q.addColorStop(0.74, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = q; g.fillRect(0, 0, 16, 4); });
const twill = () => tile('twill', 16, 16, (g) => { g.lineWidth = 2.2; for (let i = -16; i < 32; i += 5.333) { g.strokeStyle = 'rgba(255,255,255,.17)'; g.beginPath(); g.moveTo(i, 17); g.lineTo(i + 17, 0); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.20)'; g.beginPath(); g.moveTo(i + 2.6, 17); g.lineTo(i + 19.6, 0); g.stroke(); } });
const mesh = () => tile('mesh', 16, 16, (g) => { g.fillStyle = 'rgba(0,0,0,.40)'; for (const [x, y] of [[4, 4], [12, 12]]) { g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill(); } });

const line = (g: G, c: string, w: number, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const poly = (g: G, c: string, ...p: number[]) => { g.fillStyle = c; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
const disc = (g: G, c: string, x: number, y: number, rx: number, ry = rx, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); };
const cloth = (g: G, t: HTMLCanvasElement, W: number, H: number, scale: number, mode: GlobalCompositeOperation = 'source-over', a = 1) => { const p = g.createPattern(t, 'repeat')!; p.setTransform(new DOMMatrix().scale(scale)); g.save(); g.globalAlpha = a; g.globalCompositeOperation = mode; g.fillStyle = p; g.fillRect(-20, -20, W + 40, H + 40); g.restore(); };
const worn = (g: G, W: number, H: number, a: number, scale = 1.4) => cloth(g, cloud(), W, H, scale, 'soft-light', a);
/** A seam with its stitching. */
const seam = (g: G, c: number, thread: number, ...p: number[]) => { g.save(); line(g, css(dark(c, 0.55), 0.55), 2.6, ...p); g.setLineDash([5, 3.4]); g.translate(4.5, 0); line(g, css(thread, 0.85), 1.5, ...p); g.restore(); };
const gauze = (g: G, x: number, y: number, r: number, c: string, a = 1) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); g.save(); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); };

// ---------------------------------------------------------------------------------------------- the houses
/** The mark of a house, drawn in a circle of radius `s`. */
export function emblem(g: G, id: string, x: number, y: number, s: number, c1: string, c2: string, c3 = c1, a = 0) {
  g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.lineCap = g.lineJoin = 'round';
  if (id === 'nox') { // a thorned moon with one star in its mouth
    g.fillStyle = c1; g.beginPath(); g.arc(0, 0, 0.95, 0.93, TAU - 0.93); g.arc(0.4, 0, 0.78, -1.354, 1.354, true); g.closePath(); g.fill();
    for (const t of [2.15, 2.75, 3.53, 4.13]) { g.save(); g.rotate(t); poly(g, c1, 0.86, -0.15, 1.24, -0.02, 0.86, 0.11); g.restore(); }
    poly(g, c3, 0.45, -0.42, 0.53, -0.08, 0.87, 0, 0.53, 0.08, 0.45, 0.42, 0.37, 0.08, 0.03, 0, 0.37, -0.08);
  } else if (id === 'volt') { // a bolt breaking out of its ring
    g.strokeStyle = c1; g.lineWidth = 0.13; g.beginPath(); g.arc(0, 0, 0.86, -1.0, 1.85); g.stroke(); g.beginPath(); g.arc(0, 0, 0.86, 2.15, TAU - 1.3); g.stroke(); poly(g, c3, 0.20, -1.06, -0.52, 0.14, -0.06, 0.14, -0.24, 1.06, 0.54, -0.20, 0.08, -0.20);
  } else if (id === 'harrow') { // weathervane on a shield, over the teeth of a harrow
    g.fillStyle = c1; g.beginPath(); g.moveTo(-0.76, -0.9); g.quadraticCurveTo(0, -0.72, 0.76, -0.9); g.lineTo(0.76, 0.08); g.bezierCurveTo(0.74, 0.6, 0.3, 0.86, 0, 1.04); g.bezierCurveTo(-0.3, 0.86, -0.74, 0.6, -0.76, 0.08); g.closePath(); g.fill();
    line(g, c2, 0.09, 0, -0.58, 0, 0.62); line(g, c2, 0.09, -0.5, -0.28, 0.42, -0.28); poly(g, c3, 0.34, -0.48, 0.66, -0.28, 0.34, -0.08); poly(g, c2, -0.42, -0.28, -0.62, -0.46, -0.62, -0.10); line(g, c2, 0.08, -0.46, 0.16, 0.46, 0.16); for (const q of [-0.40, -0.2, 0.2, 0.40]) line(g, c2, 0.07, q, 0.16, q, 0.40);
  } else if (id === 'crev') { // two peaks and the gap you fall down
    poly(g, c1, 0, -1, 0.87, -0.5, 0.87, 0.5, 0, 1, -0.87, 0.5, -0.87, -0.5); poly(g, c2, -0.68, 0.42, -0.20, -0.52, -0.06, -0.22, -0.16, -0.02, -0.02, 0.16, -0.12, 0.42); poly(g, c2, 0.68, 0.42, 0.30, -0.36, 0.08, 0.02, 0.18, 0.16, 0.04, 0.42); poly(g, c3, -0.20, -0.52, -0.06, -0.22, -0.20, -0.16, -0.31, -0.29);
  } else if (id === 'cinder') { // a street-lamp flame
    g.fillStyle = c1; g.beginPath(); g.moveTo(0.05, -1.06); g.bezierCurveTo(0.14, -0.52, 0.78, -0.22, 0.66, 0.38); g.bezierCurveTo(0.58, 0.82, 0.28, 1, 0, 1); g.bezierCurveTo(-0.32, 1, -0.66, 0.76, -0.66, 0.34); g.bezierCurveTo(-0.66, 0, -0.40, -0.12, -0.36, -0.50); g.bezierCurveTo(-0.08, -0.34, 0.08, -0.62, 0.05, -1.06); g.fill();
    g.fillStyle = c2; g.beginPath(); g.moveTo(0.06, -0.12); g.bezierCurveTo(0.12, 0.16, 0.38, 0.24, 0.32, 0.55); g.bezierCurveTo(0.26, 0.82, -0.28, 0.84, -0.32, 0.52); g.bezierCurveTo(-0.34, 0.26, 0, 0.18, 0.06, -0.12); g.fill();
  } else if (id === 'drain') { // a grate that leaks
    disc(g, c1, 0, -0.12, 0.84); g.fillStyle = c1; g.beginPath(); g.moveTo(-0.22, 0.60); g.quadraticCurveTo(-0.10, 0.84, -0.16, 1.02); g.arc(0, 1.06, 0.165, Math.PI, 0, true); g.quadraticCurveTo(0.10, 0.84, 0.22, 0.60); g.fill();
    for (const [q, w] of [[-0.52, 0.44], [-0.12, 0.66], [0.28, 0.44]]) { g.fillStyle = c2; g.beginPath(); g.roundRect(-w, q - 0.10, w * 2, 0.20, 0.1); g.fill(); }
  } else if (id === 'kilo') { // hex nut with the current on
    const h = (r: number) => Array.from({ length: 12 }, (_, i) => (i % 2 ? Math.sin : Math.cos)((Math.floor(i / 2) / 6) * TAU) * r); poly(g, c1, ...h(1)); disc(g, c2, 0, 0, 0.62); poly(g, c3, 0.14, -0.56, -0.32, 0.08, -0.03, 0.08, -0.14, 0.56, 0.34, -0.12, 0.05, -0.12);
  } else if (id === 'carp') { // a carp chasing its tail
    g.fillStyle = c1; g.beginPath(); g.arc(0, 0, 0.98, -2.5, 1.55); g.arc(-0.08, 0.02, 0.47, 1.62, -2.35, true); g.closePath(); g.fill(); disc(g, c1, -0.56, -0.44, 0.34, 0.27, -0.85); poly(g, c1, -0.02, 0.98, -0.62, 1.04, -0.36, 0.72, -0.70, 0.42, 0, 0.47); poly(g, c3, 0.92, -0.42, 1.22, -0.30, 0.96, 0.10);
    g.strokeStyle = c2; g.lineWidth = 0.055; for (const t of [-1.7, -1.25, -0.8, -0.35, 0.1, 0.55, 1.0]) { g.beginPath(); g.arc(Math.cos(t) * 0.72, Math.sin(t) * 0.72, 0.17, t - 0.2, t + 2.3); g.stroke(); } disc(g, c2, -0.62, -0.50, 0.075);
  } else { // a wheel past the balance point
    g.strokeStyle = c1; g.lineWidth = 0.34; g.beginPath(); g.arc(0, 0, 0.78, 0, TAU); g.stroke(); disc(g, c1, 0, 0, 0.17); line(g, c3, 0.17, 0, 0, 0.92, -0.92);
  }
  g.restore();
}
/** The house's name, set `w` wide around x, y. */
export function word(g: G, id: string, x: number, y: number, w: number, c: string, o: { a?: number; text?: string; max?: number; stroke?: string } = {}) {
  g.save(); g.translate(x, y); g.rotate(o.a ?? 0); g.font = FONT[id]; g.textAlign = 'center'; g.textBaseline = 'middle'; const t = o.text ?? TEXT[id] ?? '', m = g.measureText(t), k = Math.min(w / m.width, (o.max ?? 1e9) / 100); g.scale(k, k); const off = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = 12; g.lineJoin = 'round'; g.strokeText(t, 0, off); } g.fillStyle = c; g.fillText(t, 0, off); g.restore();
}
/** Cloth check: bands of colour in both directions, see-through where they cross. */
function check(g: G, W: number, H: number, size: number, bands: [at: number, w: number, c: number, a: number][]) {
  const nx = Math.max(1, Math.round(W / size)), s = W / nx; g.save(); for (const [at, w, c, a] of bands) { g.fillStyle = css(c, a); for (let i = -1; i <= nx; i++) g.fillRect((i + at) * s, -10, w * s, H + 20); for (let j = -1; j * s < H + s; j++) g.fillRect(-10, (j + at) * s, W + 20, w * s); } g.restore(); cloth(g, twill(), W, H, 0.16, 'source-over', 0.7);
}
/** All-over print of a house. */
export function allover(g: G, id: string, W: number, H: number, base: number, unit = 62) {
  const L = LABELS[id] ?? LABELS['']; let [p, q, a] = L.pal; p = pop(p, base); a = pop(a, base); const n = Math.max(2, Math.round(W / unit / 2) * 2), s = W / n, m = Math.ceil(H / s) + 1; g.save();
  if (id === 'nox') {
    const ink = css(mix(base, p, 0.72)); for (let j = -1; j <= m; j++) for (let i = 0; i <= n; i++) { const x = (i + (j & 1) * 0.5) * s, y = j * s * 0.86; if ((i + j) % 3) emblem(g, 'nox', x, y, s * 0.27, ink, css(base), css(a), ((i + j) % 2 ? 0.4 : -0.5)); else { g.save(); g.translate(x, y); g.scale(s * 0.24, s * 0.24); poly(g, ink, 0, -1, 0.16, -0.16, 1, 0, 0.16, 0.16, 0, 1, -0.16, 0.16, -1, 0, -0.16, -0.16); g.restore(); } }
  } else if (id === 'volt') {
    // a wiring diagram, embroidered: traces that run, bend once and end in a solder pad
    const ink = css(mix(base, p, 0.85)), t = s / 4; g.lineCap = g.lineJoin = 'round';
    for (let i = 0; i < n * m * 0.9; i++) {
      const x = Math.round((hash(i) * W) / t) * t, y = Math.round((hash(i + 0.5) * H * 1.2) / t) * t - s, d = hash(i * 1.9) > 0.5 ? t : -t, u = (2 + Math.floor(hash(i * 2.7) * 4)) * t, v = 1 + Math.floor(hash(i * 3.3) * 2), w = (2 + Math.floor(hash(i * 4.1) * 5)) * t;
      for (const dx of [-W, 0, W]) { const x1 = x + dx, x2 = x1 + d * v, y1 = y + u, y2 = y1 + t * v; line(g, ink, 2.8, x1, y, x1, y1, x2, y2, x2, y2 + w); for (const [px, py] of [[x1, y], [x2, y2 + w]]) { disc(g, ink, px, py, 6.4); disc(g, css(base), px, py, 2.6); } }
    }
    for (let i = 0; i < n * m * 0.12; i++) { const x = ((i * 0.618 + 0.08) % 1) * W, y = ((i * 0.381 + 0.2) % 1) * H; for (const dx of [-W, 0, W]) { disc(g, css(base), x + dx, y, s * 0.36); emblem(g, 'volt', x + dx, y, s * 0.28, ink, css(base), css(a)); } }
  } else if (id === 'harrow') check(g, W, H, unit * 2.1, [[0, 0.40, q, 0.62], [0.07, 0.035, p, 0.85], [0.29, 0.035, p, 0.85], [0.16, 0.05, 0x101820, 0.7], [0.64, 0.045, a, 0.95], [0.72, 0.012, p, 0.8], [0.57, 0.012, p, 0.8]]);
  else if (id === 'crev') { // contour lines of somewhere steep
    const N = 72, M = Math.max(8, Math.round((N * H) / W)), f = (i: number, j: number) => { const u = (i / N) * TAU, v = (j / N) * TAU; return Math.sin(u * 2 + 1.3 * Math.sin(v * 2.1)) + 0.8 * Math.sin(v * 3.1 + Math.cos(u * 3)) + 0.55 * Math.cos(u * 5 - v * 2.3); };
    for (let l = -9; l <= 9; l++) { const z = l * 0.26; g.strokeStyle = l === 0 ? css(a) : css(mix(base, p, l % 3 ? 0.55 : 0.95)); g.lineWidth = l % 3 ? 1.5 : 2.8; g.beginPath(); for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const v = [f(i, j) - z, f(i + 1, j) - z, f(i + 1, j + 1) - z, f(i, j + 1) - z], P: number[] = []; for (let e = 0; e < 4; e++) { const A = v[e], B = v[(e + 1) % 4]; if (A * B < 0) { const t = A / (A - B), c = [[0, 0], [1, 0], [1, 1], [0, 1]], u = c[e], w = c[(e + 1) % 4]; P.push(((i + lerp(u[0], w[0], t)) / N) * W, ((j + lerp(u[1], w[1], t)) / M) * H); } } if (P.length >= 4) { g.moveTo(P[0], P[1]); g.lineTo(P[2], P[3]); } } g.stroke(); }
  } else if (id === 'cinder') {
    const t = g.createLinearGradient(0, H * 0.45, 0, H); t.addColorStop(0, css(a, 0)); t.addColorStop(0.75, css(a, 0.75)); t.addColorStop(1, css(p, 0.95)); g.fillStyle = t; g.fillRect(-20, 0, W + 40, H + 20); for (let i = 0; i < n * m * 1.3; i++) { const x = hash(i) * W, d = hash(i + 0.5) ** 0.62, y = d * H, z = s * lerp(0.07, 0.24, hash(i * 1.7)) * lerp(0.6, 1.25, d); emblem(g, 'cinder', x, y, z, css(hash(i * 2.3) > 0.45 ? p : a), css(base), undefined, (hash(i * 5) - 0.5) * 0.7); }
  } else if (id === 'drain') {
    g.fillStyle = css(mix(base, p, 0.55)); for (let j = 0; j <= m * 3; j++) for (let i = 0; i <= n * 3; i++) { g.beginPath(); g.arc((i + (j & 1) * 0.5) * (s / 3), j * (s / 3), s * 0.045, 0, TAU); g.fill(); } g.fillStyle = css(p); g.beginPath(); g.moveTo(-10, -10); const k = Math.round(W / 26); for (let i = 0; i < k; i++) { const x = (i / k) * W, w = W / k, d = 26 + hash(i * 3.1) ** 2.2 * H * 0.62; g.lineTo(x, 22); g.quadraticCurveTo(x + w * 0.2, 26, x + w * 0.22, d); g.arc(x + w * 0.5, d, w * 0.28, Math.PI, 0, true); g.quadraticCurveTo(x + w * 0.8, 26, x + w, 22); } g.lineTo(W + 10, -10); g.fill();
  } else if (id === 'kilo') {
    g.fillStyle = css(p, 0.95); for (let j = -1; j < m; j += 2) for (let i = 0; i < n; i++) { const x = i * s, y = j * s; g.beginPath(); g.moveTo(x, y + s * 0.5); g.lineTo(x + s / 2, y); g.lineTo(x + s, y + s * 0.5); g.lineTo(x + s, y + s); g.lineTo(x + s / 2, y + s * 0.5); g.lineTo(x, y + s); g.fill(); } g.fillStyle = css(0xd9dcd6); for (const y of [H * 0.36, H * 0.70]) { g.fillStyle = css(a); g.fillRect(-10, y - 15, W + 20, 40); g.fillStyle = css(0xdfe2dd); g.fillRect(-10, y - 5, W + 20, 20); }
  } else if (id === 'carp') { // river scallops, with the odd fish
    const r = s * 0.5; for (let j = -1; j * r * 0.5 < H + r; j++) for (let i = 0; i <= n; i++) { const x = (i + (j & 1) * 0.5) * s, y = j * r * 0.5 + r; for (const [k, c] of [[1, css(mix(base, p, 0.9))], [0.82, css(base)], [0.62, css(mix(base, p, 0.9))], [0.46, css(base)], [0.28, css(mix(base, p, 0.9))]] as const) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r * k, Math.PI, 0); g.fill(); } }
    const fish = near(L.pal[2], base) ? a : light(L.pal[2], 0.10); for (let i = 0; i < n * m * 0.075; i++) { const x = ((i * 0.7549 + 0.11) % 1) * W, y = ((i * 0.5698 + 0.16) % 1) * H, t = hash(i) * 6; for (const dx of [-W, 0, W]) { emblem(g, 'carp', x + dx, y, s * 0.74, css(base), css(base), css(base), t); emblem(g, 'carp', x + dx, y, s * 0.62, css(fish), css(p), css(p), t); } }
  } else if (id === 'loop') {
    for (let j = -1; j <= m; j++) for (let i = 0; i <= n; i++) if ((i + j) % 2) emblem(g, 'loop', (i + 0.5) * s, (j + 0.5) * s, s * 0.30, css(mix(base, p, 0.9)), css(base), css(a)); else word(g, 'loop', (i + 0.5) * s, (j + 0.5) * s, s * 0.92, css(mix(base, p, 0.9)), { a: -0.42 });
  }
  g.restore();
}
/** Leaves for resort shirts nobody signed. */
function leaves(g: G, W: number, H: number, base: number) {
  for (let i = 0; i < 46; i++) { const x = ((i * 0.618) % 1) * W, y = ((i * 0.417 + 0.1) % 1) * H, c = i % 4 ? pop(mix(base, 0xf0ead8, 0.75), base) : pop(0xe2622a, base); for (const dx of [0, -W, W]) { g.save(); g.translate(x + dx, y); g.rotate(hash(i) * 6.3); for (let k = -3; k <= 3; k++) { g.save(); g.rotate(k * 0.36); g.fillStyle = css(c, 0.95); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(9, -22, 0, -46 + Math.abs(k) * 6); g.quadraticCurveTo(-9, -22, 0, 0); g.fill(); g.restore(); } g.restore(); } }
}

// ---------------------------------------------------------------------------------------------- faces
const LIP = (skin: number) => mix(skin, 0x8a2a2c, lum(skin) > 0.35 ? 0.42 : 0.30);
function eye(g: G, side: number, o: { x?: number; y?: number; w?: number; h?: number; lid?: number; low?: number; iris: number; tilt?: number; look?: [number, number]; lash?: boolean; shade?: number; skin: number; shut?: boolean }) {
  const w = o.w ?? 30, h = o.h ?? 19; g.save(); g.translate(side * (o.x ?? 34), o.y ?? 3); g.scale(side, 1); g.rotate(o.tilt ?? -0.06); g.lineCap = g.lineJoin = 'round';
  if (o.shade !== undefined) { g.save(); g.filter = 'none'; disc(g, css(o.shade, 0.55), 1, -5, w * 0.66, h * 0.80); g.restore(); }
  if (o.shut) { g.strokeStyle = css(0x1a100c); g.lineWidth = 3.4; g.beginPath(); g.moveTo(-w / 2, 2); g.quadraticCurveTo(0, h * 0.5, w / 2, 0); g.stroke(); g.restore(); return; }
  const path = () => { g.beginPath(); g.moveTo(-w / 2, 3); g.bezierCurveTo(-w * 0.34, -h * 0.52, w * 0.18, -h * 0.72, w / 2, -1); g.bezierCurveTo(w * 0.26, h * 0.52, -w * 0.24, h * 0.58, -w / 2, 3); g.closePath(); };
  g.save(); path(); g.fillStyle = css(0xf6f2e8); g.fill(); g.clip(); const [lx, ly] = o.look ?? [0, 0], r = h * 0.46; g.save(); g.scale(1, 1); disc(g, css(dark(o.iris, 0.45)), lx * side + 0.5, ly - 0.5, r * 1.08); disc(g, css(o.iris), lx * side + 0.5, ly - 0.2, r * 0.90); disc(g, css(0x0a0708), lx * side + 0.5, ly - 0.2, r * 0.50); disc(g, 'rgba(255,255,255,.95)', lx * side + 0.5 - r * 0.32 * side, ly - r * 0.45, r * 0.24); g.restore();
  g.fillStyle = 'rgba(30,14,10,.30)'; g.fillRect(-w, -h, w * 2, h * 0.62); if (o.lid) { g.fillStyle = css(dark(o.skin, 0.12)); g.fillRect(-w, -h, w * 2, h * (0.36 + o.lid)); line(g, css(dark(o.skin, 0.6)), 2.4, -w, -h + h * (0.36 + o.lid), w, -h + h * (0.36 + o.lid)); } if (o.low) { g.fillStyle = css(dark(o.skin, 0.10)); g.fillRect(-w, h * (0.5 - o.low), w * 2, h); } g.restore();
  g.strokeStyle = css(0x17100e); g.lineWidth = o.lash ? 4.2 : 3.1; g.beginPath(); g.moveTo(-w / 2, 3); g.bezierCurveTo(-w * 0.34, -h * 0.52, w * 0.18, -h * 0.72, w / 2, -1); if (o.lash) g.lineTo(w / 2 + 7, -6); g.stroke(); g.lineWidth = 1.3; g.strokeStyle = css(dark(o.skin, 0.55), 0.8); g.beginPath(); g.moveTo(-w / 2, 3); g.bezierCurveTo(-w * 0.24, h * 0.58, w * 0.26, h * 0.52, w / 2, -1); g.stroke();
  if (o.lash) for (const [x, y, a] of [[w * 0.20, -h * 0.56, -1.1], [w * 0.36, -h * 0.42, -0.85]] as const) line(g, css(0x17100e), 2.4, x, y, x + Math.cos(a) * 7, y + Math.sin(a) * 7); g.restore();
}
const brow = (g: G, side: number, c: number, inn: number, out: number, w = 6.5) => { g.save(); g.scale(side, 1); g.fillStyle = css(c); g.beginPath(); g.moveTo(15, inn - w / 2); g.quadraticCurveTo(34, Math.min(inn, out) - 6 - w / 2, 54, out); g.quadraticCurveTo(34, Math.min(inn, out) - 3 + w / 2, 15, inn + w / 2); g.closePath(); g.fill(); g.restore(); };
const teeth = (g: G, x0: number, x1: number, y0: number, y1: number, c: number, n: number) => { g.fillStyle = css(c); g.fillRect(x0, y0, x1 - x0, y1 - y0); for (let i = 1; i < n; i++) line(g, css(dark(c, 0.45), 0.7), 1.1, lerp(x0, x1, i / n), y0, lerp(x0, x1, i / n), y1); };

function face(g: G, l: Look) {
  const skin = l.skin, id = l.face.id, hc = l.hair.id === 'bald' ? (l.beard.id === 'none' ? 0x2a1c14 : l.beard.c) : l.hair.c, iris = [0x4a2f1c, 0x6a4a22, 0x3f6a52, 0x4a78a0, 0x7a6a3a][Math.floor(hash(l.who.length * 7 + l.who.charCodeAt(0)) * 5)], bc = lum(hc) > 0.62 ? dark(hc, 0.35) : dark(hc, 0.15);
  // cheeks, shadow under the brow, nose and lip
  gauze(g, -50, 32, 34, css(mix(skin, 0xc2402e, 0.5), 0.42)); gauze(g, 50, 32, 34, css(mix(skin, 0xc2402e, 0.5), 0.42)); for (const s of [-1, 1]) gauze(g, s * 33, -2, 28, css(dark(skin, 0.5), 0.40)); gauze(g, 0, 58, 20, css(dark(skin, 0.5), 0.40)); gauze(g, 0, 98, 20, css(dark(skin, 0.5), 0.45)); gauze(g, 0, 132, 80, css(dark(skin, 0.6), 0.55));
  if (id === 'bones') { disc(g, css(0xe9e4d6), 0, 14, 78, 98); }
  if (id === 'stripe') for (const s of [-1, 1]) for (const y of [20, 34]) poly(g, css(l.face.c), s * 24, y, s * 70, y - 7, s * 68, y + 3, s * 24, y + 9);
  const E = (o: Partial<Parameters<typeof eye>[2]> = {}, only?: number) => { for (const s of [-1, 1]) if (!only || s === only) eye(g, s, { iris, skin, ...o }); };
  const my = 80, lip = LIP(skin);
  const smile = (w: number, d: number, open: number, fill?: () => void, skew = 0) => { g.beginPath(); g.moveTo(-w, my - d + skew); g.quadraticCurveTo(0, my + d * 0.9, w, my - d - skew); if (open) { g.quadraticCurveTo(w * 0.7, my + open, 0, my + open + d * 0.5); g.quadraticCurveTo(-w * 0.7, my + open, -w, my - d + skew); g.closePath(); g.save(); g.fillStyle = css(0x3a0d10); g.fill(); g.clip(); fill?.(); g.restore(); } g.strokeStyle = css(dark(lip, 0.45)); g.lineWidth = 3.4; g.lineCap = 'round'; g.stroke(); };
  const calmMouth = (w = 21) => { g.fillStyle = css(lip, 0.85); g.beginPath(); g.moveTo(-w, my); g.quadraticCurveTo(-w * 0.4, my - 8, 0, my - 4.5); g.quadraticCurveTo(w * 0.4, my - 8, w, my); g.quadraticCurveTo(0, my + 13, -w, my); g.fill(); line(g, css(dark(lip, 0.55)), 2.4, -w, my, -w * 0.4, my + 1.6, 0, my + 0.6, w * 0.4, my + 1.6, w, my); };
  if (id === 'smirk') { E({ lid: 0.16 }); brow(g, -1, bc, -20, -24); brow(g, 1, bc, -25, -33); smile(23, 3, 0, undefined, 5); line(g, css(dark(skin, 0.4), 0.7), 2, 27, my - 14, 31, my - 6); }
  else if (id === 'grin') { E({ low: 0.16, h: 18 }); brow(g, -1, bc, -23, -26); brow(g, 1, bc, -23, -26); smile(32, 8, 15, () => teeth(g, -34, 34, my - 14, my + 6, 0xf3eee0, 9)); }
  else if (id === 'grill') { E({ lid: 0.20 }); brow(g, -1, bc, -18, -23, 7.5); brow(g, 1, bc, -18, -23, 7.5); smile(31, 6, 15, () => { teeth(g, -34, 34, my - 12, my + 4.5, 0xe8b437, 8); teeth(g, -24, 24, my + 6.5, my + 18, 0xe8b437, 6); for (let i = 0; i < 7; i++) disc(g, 'rgba(255,250,225,.95)', -26 + i * 8.5, my - 5 + (i % 2) * 2, 1.4); }); }
  else if (id === 'mean') { E({ lid: 0.12, tilt: 0.10, h: 17 }); brow(g, -1, bc, -9, -25, 8.5); brow(g, 1, bc, -9, -25, 8.5); line(g, css(dark(skin, 0.45), 0.6), 2, -5, -16, -4, -6); line(g, css(dark(skin, 0.45), 0.6), 2, 5, -16, 4, -6); g.save(); g.beginPath(); g.roundRect(-22, my - 7, 44, 14, 6); g.fillStyle = css(0x2a0a0c); g.fill(); g.clip(); teeth(g, -24, 24, my - 6, my, 0xeee8d8, 8); teeth(g, -20, 20, my + 1, my + 7, 0xe2dac6, 7); g.restore(); g.strokeStyle = css(dark(lip, 0.4)); g.lineWidth = 2.6; g.beginPath(); g.roundRect(-22, my - 7, 44, 14, 6); g.stroke(); }
  else if (id === 'sleepy') { E({ lid: 0.34, h: 18, tilt: 0.02 }); brow(g, -1, bc, -25, -23, 5.5); brow(g, 1, bc, -25, -23, 5.5); gauze(g, -34, 20, 15, css(0x5a3050, 0.4)); gauze(g, 34, 20, 15, css(0x5a3050, 0.4)); calmMouth(17); }
  else if (id === 'shock') { E({ w: 31, h: 29, iris }); brow(g, -1, bc, -33, -33); brow(g, 1, bc, -33, -33); disc(g, css(lip), 0, my + 4, 14, 18); disc(g, css(0x2a0a0c), 0, my + 4, 10.5, 14.5); teeth(g, -8, 8, my - 9, my - 4.5, 0xf3eee0, 4); }
  else if (id === 'tongue') { eye(g, -1, { iris, skin, h: 20 }); eye(g, 1, { iris, skin, shut: true }); brow(g, -1, bc, -26, -30); brow(g, 1, bc, -18, -20); smile(27, 6, 14, () => teeth(g, -30, 30, my - 10, my - 1, 0xf3eee0, 8)); g.fillStyle = css(0xd9566a); g.beginPath(); g.moveTo(-3, my + 6); g.lineTo(17, my + 4); g.quadraticCurveTo(21, my + 28, 8, my + 28); g.quadraticCurveTo(-5, my + 27, -3, my + 6); g.fill(); line(g, css(0xa83a4c), 1.8, 7, my + 8, 8, my + 22); }
  else if (id === 'glam') { E({ lash: true, shade: mix(l.face.c === 0x15151a ? 0x6b2f7a : l.face.c, skin, 0.25), h: 21, tilt: -0.14 }); brow(g, -1, bc, -23, -31, 4.6); brow(g, 1, bc, -23, -31, 4.6); g.save(); g.fillStyle = css(0xa31f35); g.beginPath(); g.moveTo(-20, my); g.quadraticCurveTo(-8, my - 11, 0, my - 6.5); g.quadraticCurveTo(8, my - 11, 20, my); g.quadraticCurveTo(0, my + 17, -20, my); g.fill(); line(g, css(0x5a0e1c), 2.2, -20, my, 0, my + 1.5, 20, my); disc(g, 'rgba(255,255,255,.45)', 5, my + 6, 4, 1.6); g.restore(); disc(g, css(0x2a1512), 27, my - 12, 1.7); }
  else if (id === 'bones') { for (const s of [-1, 1]) disc(g, css(0x15131a), s * 34, 2, 22, 20, s * 0.2); E({ h: 15, w: 26 }); poly(g, css(0x15131a), 0, 30, 9, 54, 0, 50, -9, 54); line(g, css(0x15131a), 3, -42, my, 42, my); for (let i = -4; i <= 4; i++) line(g, css(0x15131a), 2.6, i * 9, my - 11, i * 9.4, my + 11); disc(g, css(0x15131a, 0.75), -62, 48, 13, 20, 0.35); disc(g, css(0x15131a, 0.75), 62, 48, 13, 20, -0.35); }
  else if (id === 'ski' || id === 'bandana') { E(id === 'ski' ? { lid: 0.08 } : { lid: 0.12, tilt: 0.06 }); brow(g, -1, bc, -18, -25); brow(g, 1, bc, -18, -25); calmMouth(18); }
  else { E(); brow(g, -1, bc, -22, -25); brow(g, 1, bc, -22, -25); if (id === 'stripe') smile(20, -2, 0); else calmMouth(); }
}
const beardPath = (g: G, f: 'full' | 'chin' | 'goat') => { // jaw from ear to ear, leaving the mouth free
  g.beginPath(); if (f === 'goat') { g.moveTo(-27, 62); g.quadraticCurveTo(0, 54, 27, 62); g.quadraticCurveTo(34, 98, 18, 126); g.lineTo(-18, 126); g.quadraticCurveTo(-34, 98, -27, 62); g.ellipse(0, 80, 21, 9, 0, 0, TAU, true); }
  else { g.moveTo(-116, -14); g.quadraticCurveTo(-92, 40, -58, f === 'chin' ? 96 : 60); if (f === 'chin') g.quadraticCurveTo(0, 124, 58, 96); else { g.quadraticCurveTo(-34, 52, 0, 60); g.quadraticCurveTo(34, 52, 58, 60); } g.quadraticCurveTo(92, 40, 116, -14); g.lineTo(150, 30); g.lineTo(130, 140); g.lineTo(-130, 140); g.lineTo(-150, 30); g.closePath(); if (f === 'full') g.ellipse(0, 81, 25, 10, 0, 0, TAU, true); } g.fill('evenodd');
};

export class Print {
  readonly cv = document.createElement('canvas'); readonly tex: CanvasTexture; private g: G; private k: number;
  constructor(size = ATLAS) {
    this.cv.width = this.cv.height = size; this.k = size / ATLAS; this.g = this.cv.getContext('2d')!; this.g.save();
    this.tex = new CanvasTexture(this.cv); this.tex.flipY = false; this.tex.colorSpace = SRGBColorSpace; this.tex.anisotropy = 4; this.tex.minFilter = LinearMipmapLinearFilter; this.tex.magFilter = LinearFilter; this.tex.premultiplyAlpha = true;
  }
  /** Work inside one region, W by H units, starting from a solid colour. */
  private area(r: Rect, W: number, H: number, c: number) {
    const g = this.g, k = this.k; g.restore(); g.save(); g.setTransform(k, 0, 0, k, 0, 0); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.fillStyle = css(c); g.fillRect(r.x, r.y, r.w, r.h); g.translate(r.x + PAD, r.y + PAD); g.scale((r.w - 2 * PAD) / W, (r.h - 2 * PAD) / H); return g;
  }
  draw(l: Look) {
    const g = this.g; g.restore(); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height);
    this.top(l); this.coat(l); this.sleeve(l); this.leg(l, 0); this.leg(l, 1); this.hat(l.hat); this.shoe(l.feet); this.badge(l); this.head(l); this.cape(l); this.tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- top: 1000 round, 600 down; chest at x 250, back at x 750
  private top(l: Look) {
    const p = l.top, id = p.id, L = LABELS[p.l], ink = pop(L.pal[0], p.c), hot = pop(L.pal[2], p.c), F = 250, K = 750, g = this.area(R.top, 1000, 600, id === 'bare' ? l.skin : p.c);
    if (id === 'bare') { // a bit of chest, back and belly
      const s = l.skin, d = css(dark(s, 0.55), 0.42); for (const q of [-1, 1]) { gauze(g, F + q * 48, 205, 46, d); gauze(g, F + q * 30, 330, 22, d, 0.6); disc(g, css(mix(s, 0x6a2a20, 0.5), 0.75), F + q * 56, 188, 7); } g.lineCap = 'round'; line(g, d, 5, F, 130, F, 420); disc(g, css(dark(s, 0.6), 0.6), F, 440, 4, 6); line(g, d, 6, K, 90, K, 540); return;
    }
    if (id === 'sweater' || id === 'roll') {
      if (p.l) { if (p.all) allover(g, p.l, 1000, 600, p.c, 74); else { const y = 118; g.fillStyle = css(L.pal[1]); g.fillRect(-9, y, 1020, 150); g.save(); g.beginPath(); g.rect(-9, y, 1020, 150); g.clip(); for (let i = 0; i < 12; i++) emblem(g, p.l, 41.7 + i * 83.4, y + 75, 30, css(pop(L.pal[0], L.pal[1])), css(L.pal[1]), css(pop(L.pal[2], L.pal[1]))); g.restore(); g.fillStyle = css(hot); g.fillRect(-9, y - 14, 1020, 8); g.fillRect(-9, y + 156, 1020, 8); } }
      cloth(g, knit(), 1000, 600, id === 'roll' ? 0.17 : 0.27); if (id === 'sweater') { cloth(g, rib(), 1000, 40, 0.9, 'source-over', 0.8); g.save(); g.translate(0, 545); cloth(g, rib(), 1000, 80, 0.9); g.restore(); } worn(g, 1000, 600, 0.25); return;
    }
    if (id === 'shirt') { if (p.l) allover(g, p.l, 1000, 600, p.c, p.l === 'harrow' ? 60 : 56); else { const q = lum(p.c) > 0.7 ? mix(p.c, 0x9aa4b4, 0.35) : 0x101014; check(g, 1000, 600, 64, [[0, 0.5, q, lum(p.c) > 0.7 ? 0.10 : 0.50]]); } seam(g, p.c, pop(0xd8cfb8, p.c), F - 14, 0, F - 14, 600); seam(g, p.c, pop(0xd8cfb8, p.c), F + 9, 0, F + 9, 600); for (let i = 0; i < 6; i++) { disc(g, css(0xe9e2d0), F, 62 + i * 88, 5.4); disc(g, css(0x8c8474), F, 62 + i * 88, 1.6); } line(g, css(dark(p.c, 0.6), 0.6), 2.5, F + 62, 150, F + 62, 222, F + 100, 236, F + 138, 222, F + 138, 150, F + 62, 150); cloth(g, twill(), 1000, 600, 0.15, 'source-over', 0.5); worn(g, 1000, 600, 0.35); return; }
    if (id === 'resort') { if (p.l) allover(g, p.l, 1000, 600, p.c, 84); else leaves(g, 1000, 600, p.c); line(g, css(dark(p.c, 0.5), 0.55), 2.5, F + 12, 0, F + 12, 600); for (let i = 0; i < 5; i++) disc(g, css(0xf1ead8), F, 96 + i * 100, 5.6); worn(g, 1000, 600, 0.25); return; }
    if (p.all && p.l) allover(g, p.l, 1000, 600, p.c, id === 'jersey' ? 78 : 70);
    if (id === 'jersey') { for (const x of [0, 500, 1000]) { g.fillStyle = css(hot); g.fillRect(x - 40, -10, 80, 620); g.fillStyle = css(ink); g.fillRect(x - 16, -10, 32, 620); } cloth(g, mesh(), 1000, 600, 0.42, 'source-over', 0.75); if (p.l) word(g, p.l, F, 150, 190, css(ink), { max: 44 }); const n = NUM[p.l]; for (const [x, y, h] of [[F, 262, 150], [K, 268, 210]]) word(g, '', x, y, 190, css(ink), { text: n, max: h, stroke: css(hot) }); if (p.l) word(g, p.l, K, 122, 200, css(ink), { max: 40 }); return; }
    if (p.l && !p.all) {
      const o: [string, string, string] = [css(ink), css(p.c), css(hot)];
      if (id === 'hoodie') { word(g, p.l, F, 172, 230, o[0], { max: 74 }); emblem(g, p.l, K, 250, 92, ...o); word(g, p.l, K, 384, 200, o[0], { max: 50 }); }
      else if (id === 'long') { emblem(g, p.l, F + 78, 156, 21, ...o); word(g, p.l, K, 128, 210, o[0], { max: 52 }); for (let i = 0; i < 3; i++) emblem(g, p.l, K - 78 + i * 78, 240, 30, ...o); }
      else if (['nox', 'drain', 'cinder', 'carp'].includes(p.l)) { emblem(g, p.l, F, 226, 78, ...o); word(g, p.l, F, 122, 190, o[2], { max: 46 }); word(g, p.l, K, 120, 250, o[0], { max: 60 }); emblem(g, p.l, K, 290, 108, ...o); }
      else { word(g, p.l, F, 176, 206, o[0], { max: 58 }); line(g, o[2], 5, F - 60, 220, F + 60, 220); emblem(g, p.l, K, 218, 96, ...o); }
    }
    if (id === 'hoodie') worn(g, 1000, 600, 0.4, 0.9);
    g.fillStyle = css(dark(p.c, 0.35), 0.5); g.fillRect(-9, 0, 1020, 3); seam(g, p.c, dark(p.c, 0.3), -9, 582, 1010, 582); worn(g, 1000, 600, 0.32);
  }

  // ---------------------------------------------------------------- coat: 1000 round, 640 down; back at x 500, front edges at 0 and 1000
  private coat(l: Look) {
    const p = l.coat, id = p.id; if (id === 'none') return; const L = LABELS[p.l], ink = pop(L.pal[0], p.c), hot = pop(L.pal[2], p.c), g = this.area(R.coat, 1000, 640, p.c), K = 500, o: [string, string, string] = [css(ink), css(p.c), css(hot)];
    if (p.l && p.all) allover(g, p.l, 1000, 640, p.c, 76);
    const back = (y = 236, s = 92) => { if (!p.l || p.all) return; emblem(g, p.l, K, y, s, ...o); word(g, p.l, K, y + s + 42, 230, o[0], { max: 52 }); };
    if (id === 'puffer' || id === 'gilet') { if (p.l && !p.all) { word(g, p.l, K, 150, 270, o[0], { max: 66 }); emblem(g, p.l, 118, 176, 25, ...o); if (p.l === 'kilo') { for (const y of [300, 470]) { g.fillStyle = css(0xe8f04a); g.fillRect(-9, y, 1020, 44); g.fillStyle = css(0xdfe2dd); g.fillRect(-9, y + 12, 1020, 20); } } } }
    else if (id === 'varsity') { back(250, 96); if (p.l && !p.all) word(g, p.l, K, 118, 280, o[0], { max: 60, stroke: o[2] }); worn(g, 1000, 640, 0.6, 0.6); if (p.l) emblem(g, p.l, 122, 200, 38, ...o); else word(g, '', 122, 204, 80, css(pop(0xe8e2d2, p.c)), { text: 'L', max: 110, stroke: css(hot) }); for (let i = 0; i < 6; i++) disc(g, css(0xe8e2d2), 992, 90 + i * 84, 6); }
    else if (id === 'denim') { back(300, 84); cloth(g, twill(), 1000, 640, 0.18); worn(g, 1000, 640, 0.9, 1.1); const T = 0xd08a3a, S = (...q: number[]) => seam(g, p.c, T, ...q); S(-9, 148, 1010, 148); for (const x of [92, 200, 800, 908]) S(x, 150, x + (x < 500 ? 22 : -22), 560); S(K - 150, 150, K - 110, 560); S(K + 150, 150, K + 110, 560); S(-9, 566, 1010, 566); for (const x of [128, 872]) { g.fillStyle = css(dark(p.c, 0.12)); g.fillRect(x - 46, 150, 92, 34); S(x - 46, 184, x, 200, x + 46, 184); disc(g, css(0xb8794a), x, 178, 5); } for (let i = 0; i < 6; i++) disc(g, css(0xb8794a), 984, 74 + i * 96, 6); for (const x of [40, 500, 960]) gauze(g, x, 90, 120, css(0xffffff, 0.16)); }
    else if (id === 'moto') { back(260, 96); worn(g, 1000, 640, 0.65, 0.5); for (const q of [[60, 260, 150, 330], [70, 420, 160, 400]]) { line(g, css(0xc4c8cc), 5, ...q); line(g, css(0x3a3c40), 1.4, ...q); } line(g, css(dark(p.c, 0.6)), 3, K - 170, 120, K, 150, K + 170, 120); }
    else if (id === 'track') { const c2 = p.l ? L.pal[0] : lum(p.c) > 0.5 ? 0x15151a : 0xe8e2d2; for (const dx of [0, 1000]) { poly(g, css(pop(c2, p.c)), dx - 330, 90, dx, 250, dx + 330, 90, dx + 330, 150, dx, 310, dx - 330, 150); poly(g, css(hot), dx - 330, 168, dx, 328, dx + 330, 168, dx + 330, 186, dx, 346, dx - 330, 186); } if (p.l) { word(g, p.l, K, 236, 270, o[0], { max: 66 }); emblem(g, p.l, 118, 130, 22, ...o); } }
    else if (id === 'bomber') { back(250, 100); emblem(g, p.l || 'loop', 886, 180, 24, ...o); worn(g, 1000, 640, 0.4, 1.6); }
    else if (id === 'trench') { if (p.l && !p.all) emblem(g, p.l, K, 150, 30, ...o); cloth(g, twill(), 1000, 640, 0.13, 'source-over', 0.6); worn(g, 1000, 640, 0.35); seam(g, p.c, dark(p.c, 0.4), K - 210, 210, K, 250, K + 210, 210); line(g, css(dark(p.c, 0.5), 0.6), 2.5, K, 250, K, 640); }
    else if (id === 'suit') { cloth(g, twill(), 1000, 640, 0.10, 'source-over', 0.5); line(g, css(dark(p.c, 0.6), 0.7), 2, K, 90, K, 640); if (p.l) emblem(g, p.l, 128, 190, 14, ...o); }
    else if (id === 'robe') { worn(g, 1000, 640, 0.9, 0.8); for (let i = 0; i < 26; i++) { const x = (i / 26) * 1000, w = 14 + hash(i) * 26; g.fillStyle = css(dark(p.c, 0.5), 0.35); g.fillRect(x, 60 + hash(i + 2) * 120, w * 0.4, 620); } }
    else if (id === 'shag') worn(g, 1000, 640, 1, 0.7);
  }

  // ---------------------------------------------------------------- sleeve: 500 round, 640 down, the outside of the arm at x 250
  private sleeve(l: Look) {
    const over = l.coat.id !== 'none' && l.coat.id !== 'gilet', p: Piece = over ? l.coat : l.top, id = p.id, L = LABELS[p.l], base = id === 'varsity' ? pop(0xe8e2d2, p.c) : id === 'bare' ? l.skin : p.c, g = this.area(R.sleeve, 500, 640, base), ink = pop(L.pal[0], base), hot = pop(L.pal[2], base), o: [string, string, string] = [css(ink), css(base), css(hot)];
    const knitted = !over && (id === 'sweater' || id === 'roll'); if (id === 'bare' || id === 'jersey') return;
    if (p.l && (p.all || (!over && (id === 'shirt' || id === 'resort')))) allover(g, p.l, 500, 640, base, 72);
    else if (!over && id === 'resort') leaves(g, 500, 640, base); else if (!over && id === 'shirt') { const q = lum(p.c) > 0.7 ? mix(p.c, 0x9aa4b4, 0.35) : 0x101014; check(g, 500, 640, 64, [[0, 0.5, q, lum(p.c) > 0.7 ? 0.10 : 0.50]]); }
    else if (p.l) {
      if (id === 'puffer') { g.save(); g.beginPath(); g.roundRect(206, 176, 88, 88, 14); g.fillStyle = css(L.pal[1]); g.fill(); g.restore(); emblem(g, p.l, 250, 220, 32, css(pop(L.pal[0], L.pal[1])), css(L.pal[1]), css(pop(L.pal[2], L.pal[1]))); }
      else if (id === 'hoodie' || id === 'long' || id === 'track' || id === 'bomber') word(g, p.l, 250, 330, 330, o[0], { a: Math.PI / 2, max: 74 }); else if (id === 'tee') emblem(g, p.l, 250, 200, 20, ...o); else if (id === 'varsity') emblem(g, p.l, 250, 190, 38, css(p.c), css(base), css(hot)); else if (!over && id === 'sweater') { g.fillStyle = css(hot); g.fillRect(-9, 300, 520, 14); g.fillRect(-9, 330, 520, 14); }
    }
    if (over && id === 'track') { const c2 = p.l ? ink : pop(lum(p.c) > 0.5 ? 0x15151a : 0xe8e2d2, p.c); g.globalCompositeOperation = 'destination-over'; g.globalCompositeOperation = 'source-over'; for (const x of [186, 306]) { g.fillStyle = css(c2); g.fillRect(x, -9, 10, 660); } }
    if (knitted) cloth(g, knit(), 500, 640, id === 'roll' ? 0.17 : 0.27); if (over && id === 'denim') { cloth(g, twill(), 500, 640, 0.18); worn(g, 500, 640, 0.9, 1.1); seam(g, p.c, 0xd08a3a, 8, 0, 8, 640); gauze(g, 0, 400, 80, css(0xffffff, 0.2)); gauze(g, 500, 400, 80, css(0xffffff, 0.2)); seam(g, p.c, 0xd08a3a, -9, 575, 510, 575); }
    else if (over && (id === 'moto' || id === 'varsity')) { worn(g, 500, 640, 0.65, 0.5); for (let i = 0; i < 5; i++) line(g, css(dark(base, 0.4), 0.5), 2.5, 0, 350 + i * 18, 120, 358 + i * 16); for (let i = 0; i < 5; i++) line(g, css(dark(base, 0.4), 0.5), 2.5, 500, 350 + i * 18, 380, 358 + i * 16); } else worn(g, 500, 640, id === 'robe' ? 0.9 : 0.35);
  }

  // ---------------------------------------------------------------- legs: 500 round, 930 down; outside at x 250, front at 125 on the left leg and 375 on the right
  private leg(l: Look, right: number) {
    const p = l.legs, id = p.id, L = LABELS[p.l], ink = pop(L.pal[0], p.c), hot = pop(L.pal[2], p.c), g = this.area(right ? R.legR : R.legL, 500, 930, id === 'bare' ? l.skin : p.c), F = right ? 375 : 125, K = 500 - F, o: [string, string, string] = [css(ink), css(p.c), css(hot)]; if (id === 'bare') return;
    if (p.l && p.all) allover(g, p.l, 500, 930, p.c, 78);
    if (id === 'baggy' || id === 'rips') {
      cloth(g, twill(), 500, 930, 0.18); worn(g, 500, 930, 0.95, 1.2); const pale = css(light(p.c, 0.6), 0.55), T = 0xc98436; g.save(); g.translate(F, 300); g.scale(0.5, 1); gauze(g, 0, 0, 230, pale); g.restore(); gauze(g, F, 540, 90, pale, 0.8); g.save(); g.translate(K, 200); g.scale(0.8, 0.7); gauze(g, 0, 0, 110, pale, 0.7); g.restore();
      for (let i = 0; i < 5; i++) line(g, css(light(p.c, 0.65), 0.30), 5, F - 70 + i * 6, 130 + i * 26, F, 146 + i * 24, F + 66 - i * 6, 126 + i * 26); seam(g, p.c, T, 250, -9, 250, 930); seam(g, p.c, T, 2, -9, 2, 930);
      g.fillStyle = css(dark(p.c, 0.10), 0.6); g.beginPath(); g.moveTo(K - 52, 118); g.lineTo(K + 52, 118); g.lineTo(K + 50, 214); g.lineTo(K, 236); g.lineTo(K - 50, 214); g.fill(); seam(g, p.c, T, K - 52, 118, K + 47, 118, K + 45, 212, K - 4, 234, K - 50, 212, K - 52, 118); if (p.l) emblem(g, p.l, K, 170, 26, ...o); gauze(g, F, 925, 130, css(0x3a3024, 0.35));
      if (id === 'rips') for (const [dx, y, w, h] of [[0, 520, 62, 44], [-26, 330, 34, 20], [22, 690, 30, 18], [18, 420, 24, 12]]) { // torn open, with somebody else's cloth behind
        const x = F + dx * (right ? -1 : 1); g.save(); g.beginPath(); for (let i = 0; i <= 28; i++) { const a = (i / 28) * TAU, r = 1 + (hash(i * 3 + y) - 0.5) * 0.34; g.lineTo(x + Math.cos(a) * w * r, y + Math.sin(a) * h * r); } g.closePath(); g.fillStyle = css(p.l ? L.pal[1] : l.skin); g.fill(); g.clip(); if (p.l) { for (let i = 0; i < 26; i++) { const ex = x - w + ((i * 0.618) % 1) * w * 2, ey = y - h + ((i * 0.37) % 1) * h * 2; if (i % 3) disc(g, css(pop(L.pal[0], L.pal[1])), ex, ey, 2.2); else emblem(g, p.l, ex, ey, 8, css(pop(L.pal[2], L.pal[1])), css(L.pal[1])); } } for (let i = 0; i < h / 3; i++) line(g, css(0xe9e4d6, 0.9), 1.5, x - w - 9, y - h + i * 6 + hash(i) * 3, x, y - h + i * 6 + 3, x + w + 9, y - h + i * 6 + hash(i + 9) * 3); g.restore(); g.save(); g.strokeStyle = css(0xe4ded0, 0.8); g.lineWidth = 3; g.setLineDash([2, 3]); g.beginPath(); g.ellipse(x, y, w * 1.02, h * 1.02, 0, 0, TAU); g.stroke(); g.restore();
      }
    } else if (id === 'cargo') { cloth(g, twill(), 500, 930, 0.13, 'source-over', 0.6); worn(g, 500, 930, 0.6); for (const x of [250, 2]) seam(g, p.c, dark(p.c, 0.35), x, -9, x, 930); seam(g, p.c, dark(p.c, 0.35), F - 80, 470, F + 80, 470); seam(g, p.c, dark(p.c, 0.35), F - 80, 610, F + 80, 610); if (p.l === 'kilo') for (const y of [660, 760]) { g.fillStyle = css(0xe8f04a); g.fillRect(-9, y, 520, 40); g.fillStyle = css(0xdfe2dd); g.fillRect(-9, y + 10, 520, 20); } else if (p.l) word(g, p.l, 250, 640, 170, o[0], { a: Math.PI / 2, max: 50 }); }
    else if (id === 'track') { const c2 = css(p.l ? ink : lum(p.c) > 0.5 ? 0x15151a : 0xe8e2d2); g.fillStyle = c2; g.fillRect(212, -9, 76, 950); g.fillStyle = css(p.l ? hot : p.c); g.fillRect(200, -9, 6, 950); g.fillRect(294, -9, 6, 950); if (p.l) word(g, p.l, 250, 400, 560, css(p.c), { a: Math.PI / 2, max: 62 }); worn(g, 500, 930, 0.3); }
    else if (id === 'sweats') { cloth(g, cloud(), 500, 930, 0.22, 'soft-light', 0.8); if (p.l) { emblem(g, p.l, F + (right ? -26 : 26), 150, 20, ...o); word(g, p.l, 250, 520, 330, o[0], { a: Math.PI / 2, max: 60 }); } g.save(); g.translate(0, 850); cloth(g, rib(), 500, 90, 0.9); g.restore(); }
    else if (id === 'plaid') { if (!p.l || !p.all) { if (p.l === 'harrow') allover(g, 'harrow', 500, 930, p.c, 54); else if (lum(p.c) < 0.7 || p.l) check(g, 500, 930, 66, [[0, 0.34, dark(p.c, 0.45), 0.6], [0.52, 0.03, pop(0xe8e2d2, p.c), 0.55], [0.70, 0.03, hot, 0.7]]); } line(g, css(dark(p.c, 0.55), 0.6), 3, F, 40, F, 920); line(g, css(light(p.c, 0.4), 0.35), 2, F + 3, 40, F + 3, 920); worn(g, 500, 930, 0.3); }
    else if (id === 'leather') { worn(g, 500, 930, 0.6, 0.5); for (let i = 0; i < 7; i++) line(g, css(dark(p.c, 0.55), 0.7), 4, F - 66, 455 + i * 24, F, 463 + i * 24, F + 66, 455 + i * 24); for (let i = 0; i < 24; i++) { const y = 90 + i * 34; line(g, css(pop(0xc9b890, p.c), 0.9), 2.4, 240, y, 262, y + 22); line(g, css(pop(0xc9b890, p.c), 0.9), 2.4, 262, y, 240, y + 22); } if (p.l) emblem(g, p.l, F, 330, 34, ...o); }
    else if (id === 'moto') { const c2 = p.l ? ink : 0xe8e2d2; g.fillStyle = css(c2); g.fillRect(222, -9, 56, 950); if (p.l) word(g, p.l, 250, 300, 300, css(pop(p.c, c2)), { a: Math.PI / 2, max: 46 }); worn(g, 500, 930, 0.5, 0.8); for (let i = 0; i < 9; i++) line(g, css(dark(p.c, 0.5), 0.6), 3, F - 80, 610 + i * 14, F + 80, 610 + i * 14); }
    else if (id === 'shorts') { if (!p.all) { g.fillStyle = css(hot); g.fillRect(206, -9, 88, 700); g.fillStyle = css(ink); g.fillRect(232, -9, 36, 700); } cloth(g, mesh(), 500, 930, 0.40, 'source-over', 0.75); if (p.l) emblem(g, p.l, F, 480, 26, ...o); }
    else { cloth(g, twill(), 500, 930, 0.13, 'source-over', 0.5); worn(g, 500, 930, 0.6, 0.9); if (p.l) word(g, p.l, 250, 380, 300, o[0], { a: Math.PI / 2, max: 56 }); seam(g, p.c, dark(p.c, 0.35), 2, -9, 2, 930); }
  }

  /** Crown of a hat: 800 round with the front at 400, 400 down. */
  private hat(p: Piece) {
    const L = LABELS[p.l], ink = pop(L.pal[0], p.c), hot = pop(L.pal[2], p.c), g = this.area(R.hat, 800, 400, p.c); if (p.l && p.all) allover(g, p.l, 800, 400, p.c, 70); const o: [string, string, string] = [css(ink), css(p.c), css(hot)];
    if (p.id === 'beanie') { if (p.l && !p.all) { emblem(g, p.l, 400, 318, 32, ...o); } cloth(g, knit(), 800, 400, 0.30); worn(g, 800, 400, 0.3); return; }
    if (p.id === 'cap' || p.id === 'capback' || p.id === 'bucket') { for (let i = 0; i < 6; i++) seam(g, p.c, dark(p.c, 0.3), 67 + i * 133, 0, 67 + i * 133, 400); if (p.l && !p.all) emblem(g, p.l, 400, 250, 74, ...o); if (p.l && !p.all && p.id !== 'bucket') word(g, p.l, 0, 330, 150, o[0], { max: 40 }); worn(g, 800, 400, 0.3); return; }
    if (p.id === 'skid' || p.id === 'mx') { if (p.l && !p.all) { word(g, p.l, 200, 210, 230, o[0], { max: 70 }); word(g, p.l, 600, 210, 230, o[0], { max: 70 }); emblem(g, p.l, 400, 120, 60, ...o); } else if (!p.l) { g.fillStyle = css(hot); g.fillRect(368, -9, 24, 420); g.fillRect(408, -9, 24, 420); } return; }
    if (p.id === 'band') { for (let i = 0; i < 2; i++) { g.fillStyle = css(p.l ? ink : hot); g.fillRect(-9, 90 + i * 200, 820, 24); } if (p.l) emblem(g, p.l, 400, 200, 70, ...o); cloth(g, rib(), 800, 400, 1.0, 'source-over', 0.5); }
  }
  /** Outside of a shoe: 300 long, 250 high, toe to the right. */
  private shoe(p: Piece) { const L = LABELS[p.l], g = this.area(R.shoe, 300, 250, p.c), ink = pop(L.pal[0], p.c), hot = pop(L.pal[2], p.c); if (p.l && p.all) allover(g, p.l, 300, 250, p.c, 60); else if (p.l) emblem(g, p.l, 150, 125, 88, css(ink), css(p.c), css(hot)); else { poly(g, css(hot), 40, 200, 150, 60, 262, 200, 206, 200, 150, 126, 96, 200); } worn(g, 300, 250, 0.3); }
  /** A sewn-on patch, 300 by 250: coat first, then top, then trousers, whichever has a name on it. */
  private badge(l: Look) { const p = [l.back, l.coat, l.top, l.legs].find((q) => q.l) ?? { ...l.back, l: 'loop' }, L = LABELS[p.l], g = this.area(R.badge, 300, 250, L.pal[1]), c = pop(L.pal[0], L.pal[1]); g.strokeStyle = css(c); g.lineWidth = 9; g.strokeRect(12, 12, 276, 226); emblem(g, p.l, 150, 98, 58, css(c), css(L.pal[1]), css(pop(L.pal[2], L.pal[1]))); word(g, p.l, 150, 200, 230, css(c), { max: 44 }); cloth(g, twill(), 300, 250, 0.3, 'source-over', 0.5); }
  private cape(l: Look) {
    const p = l.back, L = LABELS[p.l], g = this.area(R.cape, 500, 500, p.c); if (p.l && p.all) allover(g, p.l, 500, 500, p.c, 80); else if (p.l) { emblem(g, p.l, 250, 250, 120, css(pop(L.pal[0], p.c)), css(p.c), css(pop(L.pal[2], p.c))); word(g, p.l, 250, 425, 330, css(pop(L.pal[0], p.c)), { max: 62 }); } worn(g, 500, 500, 0.12);
    const c = l.coat, q = this.area(R.line, 300, 640, c.c); if (c.l && c.all) allover(q, c.l, 300, 640, c.c, 76); cloth(q, twill(), 300, 640, 0.13, 'source-over', c.id === 'trench' ? 0.6 : 0.3); worn(q, 300, 640, c.id === 'robe' ? 0.9 : 0.35); if (c.id === 'suit' || c.id === 'trench') line(q, css(dark(c.c, 0.55), 0.7), 3, 150, 0, 150, 640);
  }

  // ---------------------------------------------------------------- head: millimetres, middle of the face at 0, 0
  private head(l: Look) {
    const w = WHO[l.who]; if (!w.human) { HEADS[l.who]?.(this.area(R.head, 628, 270, l.skin), l); return; }
    const g = this.area(R.head, 628, 270, l.skin); g.translate(314, 135); face(g, l);
    // ---- hair painted on the scalp, so nothing shines through
    const top = (f: (x: number) => number) => { g.beginPath(); g.moveTo(-330, -150); for (let x = -330; x <= 330; x += 6) g.lineTo(x, f(x)); g.lineTo(330, -150); g.closePath(); }, hl = (x: number) => -hairline(Math.min(Math.PI, Math.abs(x) / 100)) * 1000, H = l.hair;
    if (H.id !== 'bald') { g.save(); g.fillStyle = css(H.c, H.id === 'buzz' ? 0.80 : H.id === 'fade' ? 0.34 : 0.97); top(hl); g.fill(); if (H.id === 'fade') for (const [d, a] of [[14, 0.4], [30, 0.6], [46, 0.9]]) { g.fillStyle = css(H.c, a); top((x) => hl(x) - d * smooth(60, 110, Math.abs(x))); g.fill(); } g.clip(); if (H.id === 'buzz' || H.id === 'fade') for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? css(dark(l.skin, 0.2), 0.20) : css(dark(H.c, 0.5), 0.35); g.fillRect(hash(i) * 640 - 320, hash(i + 0.3) * 230 - 140, 1.3, 2.6); } g.restore(); }
    // ---- beards: painted first, the longer ones get a shape on top
    const b = l.beard; if (b.id !== 'none' && b.id !== 'tache') { g.save(); if (b.id === 'stubble') { g.fillStyle = css(b.c, 0.26); beardPath(g, 'full'); g.beginPath(); for (let i = 0; i < 2600; i++) { const x = (hash(i) - 0.5) * 230, y = 52 + hash(i + 0.7) * 84; if (Math.hypot(x / 25, (y - 81) / 9) < 1 || y < 52 + Math.max(0, 14 - Math.abs(x) * 0.12)) continue; g.rect(x, y, 1.2, 2.2); } g.fillStyle = css(b.c, 0.5); g.fill(); } else { g.fillStyle = css(b.c, 0.95); beardPath(g, b.id === 'goatee' ? 'goat' : b.id === 'chin' ? 'chin' : 'full'); } g.restore(); }
    // ---- cloth over the face
    const f = l.face; if (f.id === 'ski') { g.save(); g.beginPath(); g.rect(-330, -150, 660, 300); for (const s of [-1, 1]) g.ellipse(s * 34, 3, 25, 18, s * 0.08, 0, TAU, true); g.ellipse(0, 82, 27, 14, 0, 0, TAU, true); g.fillStyle = css(f.c); g.fill('evenodd'); g.clip('evenodd'); g.translate(-330, -150); cloth(g, knit(), 660, 300, 0.20); g.restore(); g.strokeStyle = css(pop(0xb91d17, f.c)); g.lineWidth = 5; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 34, 3, 26, 19, s * 0.08, 0, TAU); g.stroke(); } g.beginPath(); g.ellipse(0, 82, 28, 15, 0, 0, TAU); g.stroke(); }
    if (f.id === 'bandana') { g.save(); g.beginPath(); g.moveTo(-330, 60); g.lineTo(-130, 30); g.quadraticCurveTo(-60, 34, 0, 20); g.quadraticCurveTo(60, 34, 130, 30); g.lineTo(330, 60); g.lineTo(330, 150); g.lineTo(-330, 150); g.closePath(); g.fillStyle = css(f.c); g.fill(); g.clip(); const k = css(pop(0xf0ead8, f.c)); for (let i = -9; i <= 9; i++) for (let j = 0; j < 5; j++) { const x = (i + (j & 1) * 0.5) * 24, y = 42 + j * 21; if ((i + j) % 2) disc(g, k, x, y, 2.2); else { g.save(); g.translate(x, y); g.rotate((i + j) * 0.7); g.strokeStyle = k; g.lineWidth = 1.7; g.beginPath(); g.moveTo(0, -8); g.quadraticCurveTo(8, 0, 1, 6); g.quadraticCurveTo(-7, 6, -4, 0); g.quadraticCurveTo(-3, -5, 0, -8); g.stroke(); disc(g, k, 0, 2, 1.4); g.restore(); } } line(g, k, 2.4, -130, 37, -60, 41, 0, 27, 60, 41, 130, 37); g.restore(); }
  }
}

/** Painted heads for riders who aren't people. The rest are coloured where they are built. */
const HEADS: Record<string, (g: G, l: Look) => void> = {
  medusa(g, l) { g.fillStyle = css(dark(l.skin, 0.3), 0.35); for (let j = 0; j < 22; j++) for (let i = 0; i < 48; i++) { const x = (i + (j & 1) * 0.5) * 13.1, y = j * 12.6, d = Math.abs(x - 314); if (d < 62 && y > 74 && y < 252) continue; g.beginPath(); g.arc(x, y, 6.2, 0, Math.PI); g.lineTo(x, y + 3); g.fill(); } g.translate(314, 135); const no = { id: 'none', c: 0x1c2a1c, l: '', all: false }; face(g, { ...l, who: 'medusa', face: { id: 'glam', c: 0xc9a227, l: '', all: false }, hair: { ...no, id: 'bald' }, beard: no }); },
  // carved pumpkin: just the ribs and the dirt, the face itself is cut out and lit
  hollow(g, l) { for (let i = 0; i < 12; i++) { const x = (i / 12) * 628; const q = g.createLinearGradient(x - 26, 0, x + 26, 0); q.addColorStop(0, css(dark(l.skin, 0.6), 0)); q.addColorStop(0.5, css(dark(l.skin, 0.6), 0.55)); q.addColorStop(1, css(dark(l.skin, 0.6), 0)); g.fillStyle = q; g.fillRect(x - 26, 0, 52, 270); } worn(g, 628, 270, 0.8, 0.7); },
  hay(g, l) { cloth(g, twill(), 628, 270, 0.34); worn(g, 628, 270, 0.45, 0.9); g.translate(314, 135); g.lineCap = 'round'; const k = css(0x2a1c12); g.strokeStyle = k; g.lineWidth = 3.4; g.beginPath(); g.moveTo(-46, 62); g.quadraticCurveTo(0, 96, 46, 56); g.stroke(); for (let i = -4; i <= 4; i++) line(g, k, 2.6, i * 10.4, 72 - Math.abs(i) * 3.2 + (i > 0 ? -2 : 0), i * 10.8, 92 - Math.abs(i) * 4); poly(g, css(0x9a3a22), 0, 18, 12, 40, -12, 40); g.fillStyle = css(0xb5472a, 0.35); g.beginPath(); g.arc(-58, 44, 17, 0, TAU); g.arc(58, 44, 17, 0, TAU); g.fill(); for (const [x, y] of [[-34, 2], [-34, 2]]) { line(g, k, 5, x - 11, y - 11, x + 11, y + 11); line(g, k, 5, x + 11, y - 11, x - 11, y + 11); } const T = css(0x5a3a22); for (let i = 0; i < 9; i++) line(g, T, 2.4, 70 + i * 2, -70 + i * 13, 82 + i * 2, -64 + i * 13); line(g, T, 2, 76, -74, 94, 48); },
  mummy(g, l) { const c = l.skin; worn(g, 628, 270, 0.8, 0.5); for (let i = 0; i < 13; i++) { const y = i * 22 + hash(i) * 6, t = (hash(i + 3) - 0.5) * 26; g.save(); g.translate(314, y); g.rotate(t / 628); g.fillStyle = css(i % 2 ? light(c, 0.12) : dark(c, 0.06)); g.fillRect(-360, 0, 720, 19); g.fillStyle = css(dark(c, 0.55), 0.5); g.fillRect(-360, 18, 720, 3.4); g.restore(); } g.translate(314, 135); g.fillStyle = css(0x14100e); g.beginPath(); g.roundRect(-58, -14, 116, 30, 12); g.fill(); for (let i = 0; i < 90; i++) { g.fillStyle = css(dark(c, 0.4), 0.35); g.fillRect(hash(i) * 600 - 300, hash(i + 0.4) * 260 - 130, 9 * hash(i + 2), 1.2); } },
  tube(g, l) { // what's on: colour bars that have seen things
    g.fillStyle = css(0x0c1416); g.fillRect(-10, -10, 660, 300); const c = [0x39e0c8, 0xe8d23a, 0xe2482a, 0x3a7ae8]; for (let i = 0; i < 42; i++) { g.fillStyle = css(c[i % 4], 0.10); g.fillRect(-10, hash(i) * 280, 660, 1 + hash(i + 1) * 5); } g.save(); g.translate(314, 135); g.scale(2.2, 1); const k = css(0x7dfbe6), eye2 = (x: number) => { g.fillStyle = k; g.beginPath(); g.roundRect(x - 17, -52, 34, 52, 8); g.fill(); g.fillStyle = css(0x0c1416); g.beginPath(); g.roundRect(x - 5, -34, 14, 24, 5); g.fill(); }; eye2(-52); eye2(52); g.strokeStyle = k; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(-54, 40); g.lineTo(-30, 62); g.lineTo(-8, 42); g.lineTo(14, 64); g.lineTo(36, 42); g.lineTo(56, 58); g.stroke(); g.restore(); g.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < 280; y += 5) g.fillRect(-10, y, 660, 2); void l;
  },
  pylon(g, l) { g.fillStyle = css(0xf1eee4); g.fillRect(-10, 92, 660, 52); g.fillRect(-10, 170, 660, 30); worn(g, 628, 270, 0.6, 0.6); g.translate(314, 135); for (const s of [-1, 1]) { disc(g, css(0x18140f), s * 30, -14, 13, 19); disc(g, css(0xffffff), s * 30 - 4, -21, 4.4); } g.strokeStyle = css(0x18140f); g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(-26, 32); g.quadraticCurveTo(0, 50, 26, 30); g.stroke(); void l; },
  dart(g, l) { worn(g, 628, 270, 0.4); for (let i = 0; i < 46; i++) { const x = ((i * 0.618) % 1) * 628, y = ((i * 0.383 + 0.05) % 1) * 200, r = 8 + hash(i) * 16; for (const dx of [-628, 0, 628]) disc(g, css(0x101018), x + dx, y, r * 1.2, r, hash(i + 4) * 3); } g.fillStyle = css(light(l.skin, 0.35), 0.45); g.fillRect(-10, 205, 660, 80); },
  sal(g, l) { for (let i = 0; i < 28; i++) { const x = (i / 28) * 628, q = g.createLinearGradient(x, 0, x + 22.4, 0); q.addColorStop(0, css(dark(l.skin, 0.55), 0.8)); q.addColorStop(0.5, css(light(l.skin, 0.25), 0.5)); q.addColorStop(1, css(dark(l.skin, 0.55), 0.8)); g.fillStyle = q; g.fillRect(x, -10, 22.6, 300); } g.translate(314, 135); g.lineCap = 'round'; for (const s of [-1, 1]) { disc(g, css(0x14180f), s * 30, 0, 11, 15); disc(g, css(0xffffff), s * 30 - 3, -6, 3.6); line(g, css(0x14180f), 6, s * 18, -26, s * 44, -31); } g.strokeStyle = css(0x14180f); g.lineWidth = 6; g.beginPath(); g.moveTo(-20, 44); g.quadraticCurveTo(4, 56, 24, 38); g.stroke(); },
  gill(g, l) { gauze(g, 250, 170, 60, css(0xe2506a, 0.45)); gauze(g, 378, 170, 60, css(0xe2506a, 0.45)); for (let i = 0; i < 60; i++) disc(g, css(dark(l.skin, 0.25), 0.35), hash(i) * 628, hash(i + 0.2) * 130, 2 + hash(i + 2) * 3); },
  kiln(g) { worn(g, 628, 270, 1, 0.45); },
  morel(g) { worn(g, 628, 270, 0.7, 0.7); g.translate(314, 135); for (const s of [-1, 1]) { disc(g, css(0x1c1410), s * 25, 34, 8.5, 12); disc(g, css(0xffffff), s * 25 - 2.6, 29, 3); } g.strokeStyle = css(0x1c1410); g.lineWidth = 4.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(-14, 64); g.quadraticCurveTo(0, 74, 14, 64); g.stroke(); gauze(g, -46, 54, 22, css(0xd06a5a, 0.5)); gauze(g, 46, 54, 22, css(0xd06a5a, 0.5)); },
};
