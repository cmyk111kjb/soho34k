/** What is printed on the bikes: names, start numbers, and the few that are painted all over. */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { css, dark, light, mix, pop } from '../core/color';
import { TAU, rng } from '../core/math';
import { PRINT } from './bike';
import { MODELS, onto, type Ride } from './garage';
import { word } from './print';

type G = CanvasRenderingContext2D;
type Draw = (g: G, r: Ride, W: number, H: number) => void;
const path = (g: G, c: string, p: number[], w = 0) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 6) g.bezierCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]); if (w) { g.lineWidth = w; g.strokeStyle = c; g.stroke(); } else { g.fillStyle = c; g.fill(); } };
const dot = (g: G, c: string, x: number, y: number, a: number, b = a, t = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, t, 0, TAU); g.fill(); };

/** Painted over a whole body, front of the bike on the left. */
const WRAPS: Record<string, Draw> = {
  sunday(g, r, W, H) { // flames that lick back from the nose
    const lick = (c: string, k: number, d: number) => { g.fillStyle = c; g.beginPath(); g.moveTo(-9, -9); g.lineTo(W * 0.20 * k, -9); const tips: [number, number, number][] = [[0.62, 0.20, 0.13], [0.86, 0.42, 0.30], [0.70, 0.64, 0.52], [0.52, 0.86, 0.76]]; let y0 = -9; tips.forEach(([x, y], i) => { const X = W * (0.16 + (x - 0.16) * k) - d, Y = H * y; g.bezierCurveTo(W * 0.34 * k, y0 + 6, W * 0.50 * k, Y - 34, X, Y); const y2 = H * (tips[i + 1]?.[2] ?? 1.05) + 12; g.bezierCurveTo(W * 0.46 * k, Y - 6, W * 0.24 * k, Y + 8, W * 0.22 * k, (Y + y2) / 2); y0 = y2; }); g.lineTo(-9, H + 9); g.closePath(); g.fill(); };
    lick(css(mix(r.c, 0x8a1408, 0.45)), 1.04, -5); lick(css(r.c), 1, 0); lick(css(mix(r.c, 0xfff2b0, 0.62)), 0.70, 0);
  },
  china(g, r, W, H) { // branches and blossoms, one brush, one colour
    const q = rng(19), ink = css(r.b), wash = css(mix(r.b, r.a, 0.62)), mid = css(mix(r.b, r.a, 0.35)); g.lineCap = 'round';
    const bloom = (x: number, y: number, s: number) => { for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + x; dot(g, wash, x + Math.cos(a) * s * 0.60, y + Math.sin(a) * s * 0.60, s * 0.46, s * 0.36, a); g.strokeStyle = ink; g.lineWidth = s * 0.07; g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.60, y + Math.sin(a) * s * 0.60, s * 0.46, s * 0.36, a, -1.7, 1.7); g.stroke(); } dot(g, ink, x, y, s * 0.24); dot(g, css(r.c), x, y, s * 0.12); };
    const twig = (x: number, y: number, dx: number, dy: number, n: number) => { path(g, ink, [x, y, x + dx * 0.3, y + dy * 0.1 - 26, x + dx * 0.7, y + dy + 22, x + dx, y + dy], 4.2); for (let i = 1; i < n; i++) { const t = i / n, X = x + dx * t, Y = y + dy * t ** 1.4 - Math.sin(t * Math.PI) * 8, a = Math.atan2(dy, dx) + (i % 2 ? 0.9 : -0.9), l = 18 + q() * 9; dot(g, i % 3 ? mid : ink, X + Math.cos(a) * l, Y + Math.sin(a) * l, l * 0.72, l * 0.26, a); } };
    twig(40, H * 0.72, 210, -110, 9); twig(330, H * 0.34, 220, 96, 9); twig(250, H * 0.90, 190, -60, 8); twig(20, H * 0.24, 150, -20, 6); twig(520, H * 0.66, 120, -90, 6);
    bloom(152, 124, 34); bloom(330, 98, 40); bloom(470, 176, 32); bloom(78, 226, 28); bloom(400, 250, 30); bloom(596, 96, 30); bloom(238, 226, 22); bloom(546, 262, 24); bloom(30, 70, 24);
    for (let i = 0; i < 46; i++) dot(g, i % 2 ? wash : mid, q() * W, q() * H, 2.4 + q() * 2.4); for (const y of [10, H - 10]) { g.fillStyle = ink; g.fillRect(-9, y - 3.5, W + 18, 7); g.fillStyle = mid; for (let x = 0; x < W; x += 21) dot(g, mid, x, y + (y < 40 ? 13 : -13), 6.5, 5); }
  },
  dorsal(g, r, W, H) { // dark above, pale below, with a wavy edge between them
    const y = (x: number) => H * (0.55 + 0.05 * Math.sin(x * 0.021) + 0.03 * Math.sin(x * 0.053) - 0.10 * (x / W)); g.fillStyle = css(r.b); g.beginPath(); g.moveTo(-9, H + 9); for (let x = -9; x <= W + 9; x += 8) g.lineTo(x, y(x)); g.lineTo(W + 9, H + 9); g.closePath(); g.fill();
    g.fillStyle = css(dark(r.a, 0.28), 0.55); g.beginPath(); g.moveTo(-9, -9); for (let x = -9; x <= W + 9; x += 8) g.lineTo(x, H * (0.24 + 0.03 * Math.sin(x * 0.03 + 1))); g.lineTo(W + 9, -9); g.closePath(); g.fill();
    g.lineCap = 'round'; for (let i = 0; i < 5; i++) path(g, css(dark(r.a, 0.72)), [150 + i * 25, H * 0.36, 134 + i * 25, H * 0.46, 134 + i * 25, H * 0.58, 146 + i * 25, H * 0.68], 7); for (const [x, q, a, l] of [[330, 84, 0.5, 44], [352, 78, 0.5, 34], [470, 120, -0.4, 40]]) path(g, css(light(r.a, 0.35), 0.8), [x, q, x + 6, q + l * 0.3, x + Math.sin(a) * l, q + l * 0.7, x + Math.sin(a) * l * 1.2, q + l], 4);
  },
  rocket(g, r, W, H) { // stripes, a checkered collar and a star
    g.fillStyle = css(r.b); g.fillRect(-9, H * 0.60, W + 18, H * 0.11); g.fillStyle = css(r.c); g.fillRect(-9, H * 0.735, W + 18, H * 0.05); g.fillStyle = css(r.b); g.fillRect(-9, -9, 62, H + 18);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 16; j++) { g.fillStyle = css((i + j) & 1 ? 0x17171b : 0xf4efe2); g.fillRect(66 + i * 19, j * (H / 16), 19, H / 16); }
    g.save(); g.translate(500, H * 0.40); g.fillStyle = css(r.c); g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2, k = i % 2 ? 15 : 38; g.lineTo(Math.cos(a) * k, Math.sin(a) * k); } g.closePath(); g.fill(); g.restore(); g.fillStyle = css(0x17171b, 0.55); for (const x of [562, 578, 594]) g.fillRect(x, H * 0.12, 7, H * 0.40);
  },
};

/** One texture for whichever bike is out. The first pixels stay clear for everything without a print. */
export class BikePrint {
  readonly tex: CanvasTexture; private g: G;
  constructor() {
    const cv = document.createElement('canvas'); cv.width = PRINT.w; cv.height = PRINT.h; this.g = cv.getContext('2d')!;
    this.tex = new CanvasTexture(cv); this.tex.flipY = false; this.tex.colorSpace = SRGBColorSpace; this.tex.anisotropy = 4; this.tex.minFilter = LinearMipmapLinearFilter; this.tex.magFilter = LinearFilter; this.tex.premultiplyAlpha = true;
  }
  draw(r: Ride) {
    const g = this.g, m = MODELS[r.id], P = PRINT, area = (k: 'name' | 'num' | 'wrap', f: (W: number, H: number) => void) => { const a = P[k]; g.save(); g.beginPath(); g.rect(a.x, a.y, a.w, a.h); g.clip(); g.translate(a.x, a.y); f(a.w, a.h); g.restore(); };
    g.clearRect(0, 0, P.w, P.h); const under = r.id === 'route' ? 0xe8dcc0 : r.id === 'loud' ? r.b : r.a, ink = pop(r.id === 'stray' || r.id === 'route' || r.id === 'rocket' ? r.b : r.c, under);
    area('name', (W, H) => word(g, m.font, W / 2, H / 2, W * 0.94, css(r.id === 'route' ? r.c : ink), { text: m.font === 'carp' || m.font === 'cinder' || m.font === 'nox' ? m.name : m.name.toUpperCase(), max: H * 1.02 }));
    // the plate a number sits on is the second colour, or the body itself
    const on = r.id === 'hack' || r.id === 'slab' ? r.a : r.id === 'route' ? 0xffffff : r.id === 'china' ? r.a : r.b; area('num', (W, H) => word(g, r.id === 'china' ? 'volt' : r.id === 'furrow' ? 'harrow' : '', W / 2, H / 2, W * 0.86, css(onto(on)), { text: m.num, max: H * 0.92 }));
    const w = WRAPS[r.id]; if (w) area('wrap', (W, H) => { g.fillStyle = css(r.a); g.fillRect(0, 0, W, H); w(g, r, W, H); }); this.tex.needsUpdate = true;
  }
}
