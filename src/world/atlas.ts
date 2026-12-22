/** Every painted sign and mural on the dam, drawn to one canvas so all decals render in a single draw call. */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { TAU, rng } from '../core/math';

type Ctx = CanvasRenderingContext2D;
export const RED = '#c8351b', BONE = '#ece6d6', INK = '#15140f', YEL = '#f0b429', TEAL = '#17757a', BLUE = '#7fa9c0';
export const STENCIL = '"Big Shoulders Stencil Variable", "Big Shoulders Stencil", Impact, sans-serif';
export const TEXT = '"Barlow Condensed", "Arial Narrow", sans-serif';

/** Stretch a line of text to exactly fill a box. */
export function fitText(c: Ctx, s: string, x: number, y: number, w: number, h: number, fill: string, weight = 900, fam = STENCIL) {
  c.save();
  c.font = `${weight} 200px ${fam}`; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  const m = c.measureText(s), l = m.actualBoundingBoxLeft, tw = l + m.actualBoundingBoxRight, th = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  c.translate(x, y + h); c.scale(w / tw, h / th);
  c.fillStyle = fill; c.fillText(s, l, -m.actualBoundingBoxDescent);
  c.restore();
}
const poly = (c: Ctx, p: number[][], fill: string) => {
  c.fillStyle = fill; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill();
};

/** Side view of the bike with a caped rider on the back wheel, in bike metres. Shared by the mural and the loading screen. */
export function wheelieSilhouette(c: Ctx, x: number, y: number, s: number, ang: number, col: string, hole: string) {
  c.save(); c.translate(x, y); c.scale(s, -s); c.rotate(ang); c.fillStyle = c.strokeStyle = col; c.lineJoin = c.lineCap = 'round';
  // origin: rear axle
  for (const wx of [0, 1.264]) {
    c.beginPath(); c.arc(wx, 0, 0.33, 0, TAU); c.fill();
    for (let i = 0; i < 30; i++) { const a = (i / 30) * TAU; c.beginPath(); c.arc(wx + Math.cos(a) * 0.325, Math.sin(a) * 0.325, 0.017, 0, TAU); c.fill(); }
    c.fillStyle = hole; c.beginPath(); c.arc(wx, 0, 0.235, 0, TAU); c.fill(); c.fillStyle = col;
    c.beginPath(); c.arc(wx, 0, 0.065, 0, TAU); c.fill();
    c.lineWidth = 0.009; for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; c.beginPath(); c.moveTo(wx, 0); c.lineTo(wx + Math.cos(a) * 0.24, Math.sin(a) * 0.24); c.stroke(); }
  }
  const stroke = (p: number[][], w: number) => { c.lineWidth = w; c.beginPath(); p.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.stroke(); };
  stroke([[0, 0], [0.3, 0.18], [0.47, 0.10]], 0.05); stroke([[0, 0], [0.47, 0.09]], 0.04);
  poly(c, [[0.95, 0.6], [0.985, 0.5], [0.72, 0.32], [0.6, 0.18], [0.6, 0.06], [0.48, 0.03], [0.41, 0.26], [0.62, 0.42]], col);
  stroke([[0.84, 0.4], [0.7, 0.015], [0.49, 0.02]], 0.03); poly(c, [[0.82, 0.38], [0.74, 0.1], [0.6, 0.18]], col);
  poly(c, [[0.18, 0.525], [0.55, 0.515], [0.87, 0.555], [0.76, 0.46], [0.55, 0.405], [0.38, 0.45]], col);
  stroke([[0.955, 0.64], [1.13, 0.27], [1.264, 0]], 0.06); stroke([[0.96, 0.63], [0.915, 0.75]], 0.04);
  // rider: hips back, arms long, cape flying
  stroke([[0.36, 0.86], [0.78, 0.62], [0.55, 0.1]], 0.15); stroke([[0.55, 0.1], [0.68, 0.08]], 0.09);
  stroke([[0.36, 0.86], [0.33, 1.22]], 0.25); stroke([[0.36, 1.3], [0.64, 1.02], [0.9, 0.76]], 0.09);
  c.beginPath(); c.arc(0.4, 1.53, 0.15, 0, TAU); c.fill(); poly(c, [[0.42, 1.62], [0.62, 1.5], [0.6, 1.4], [0.44, 1.4]], col);
  c.beginPath(); c.moveTo(0.42, 1.42); c.quadraticCurveTo(0.0, 1.5, -0.36, 1.2);
  for (const [px, py] of [[-0.29, 1.12], [-0.42, 1.0], [-0.26, 0.96], [-0.36, 0.8], [-0.16, 0.82], [-0.18, 0.64]]) c.lineTo(px, py);
  c.quadraticCurveTo(0.12, 0.8, 0.28, 0.86); c.closePath(); c.fill();
  c.restore();
}

export function bat(c: Ctx, x: number, y: number, s: number, col: string) {
  c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = col; c.beginPath(); c.moveTo(0, -0.18);
  const half: number[][] = [[0.05, -0.3], [0.09, -0.17], [0.22, -0.2], [0.42, -0.34], [0.98, -0.3], [0.9, -0.05], [0.94, 0.14], [0.72, 0.03], [0.6, 0.2], [0.42, 0.08], [0.26, 0.26], [0.13, 0.17], [0, 0.42]];
  for (const [a, b] of half) c.lineTo(a, b);
  for (const [a, b] of half.slice().reverse()) c.lineTo(-a, b);
  c.closePath(); c.fill(); c.restore();
}

const bolt = (c: Ctx, x: number, y: number, s: number, col: string) =>
  poly(c, [[0.12, -0.5], [-0.24, 0.07], [-0.03, 0.07], [-0.14, 0.5], [0.26, -0.1], [0.04, -0.1], [0.2, -0.5]].map(([a, b]) => [x + a * s, y + b * s]), col);

const tri = (c: Ctx, w: number, h: number) => {
  c.lineJoin = 'round'; c.lineWidth = w * 0.09; c.strokeStyle = INK; c.fillStyle = YEL;
  c.beginPath(); c.moveTo(w / 2, h * 0.1); c.lineTo(w * 0.93, h * 0.88); c.lineTo(w * 0.07, h * 0.88); c.closePath(); c.stroke(); c.fill();
};

const distance = (n: string) => (c: Ctx, w: number, h: number) => {
  c.fillStyle = BONE; c.fillRect(0, h * 0.03, w, h * 0.055); c.fillRect(0, h * 0.915, w, h * 0.055);
  fitText(c, n, w * 0.06, h * 0.17, w * 0.88, h * 0.66, BONE);
};
const board = (a: string, b: string, arrow: number) => (c: Ctx, w: number, h: number) => {
  c.fillStyle = YEL; c.fillRect(0, 0, w, h); c.fillStyle = INK; c.fillRect(h * 0.07, h * 0.07, w - h * 0.14, h * 0.86);
  const ax = arrow ? h * 1.0 : 0;
  fitText(c, a, h * 0.22 + ax, h * 0.2, w - h * 0.44 - ax, h * 0.36, YEL);
  fitText(c, b, h * 0.22 + ax, h * 0.655, w - h * 0.44 - ax, h * 0.15, BONE, 600, TEXT);
  if (arrow) {
    c.save(); c.translate(h * 0.62, h * 0.5); c.rotate(arrow);
    poly(c, [[-0.06, 0.3], [0.06, 0.3], [0.06, -0.02], [0.2, -0.02], [0, -0.32], [-0.2, -0.02], [-0.06, -0.02]].map(([p, q]) => [p * h, q * h]), YEL); c.restore();
  }
};

/** Rubber: many thin, broken strokes along a path. */
const rubber = (c: Ctx, seed: number, path: (t: number, o: number) => [number, number], w: number) => {
  const r = rng(seed);
  for (let i = 0; i < 46; i++) {
    const o = (r() - 0.5) * w; let a = r() * 0.9;
    c.strokeStyle = `rgba(16,15,14,${0.07 + r() * 0.16})`; c.lineWidth = 1 + r() * 4;
    while (a < 1) {
      const b = Math.min(1, a + 0.05 + r() * 0.35); c.beginPath();
      for (let t = a; t <= b; t += 0.01) { const [x, y] = path(t, o); if (t === a) c.moveTo(x, y); else c.lineTo(x, y); }
      c.stroke(); a = b + r() * 0.12;
    }
  }
};

const ART: Record<string, { w: number; h: number; draw: (c: Ctx, w: number, h: number) => void }> = {
  title: { w: 2048, h: 1290, draw(c, w) {
    fitText(c, 'LOOP', 14, 14, w - 28, 612, RED);
    fitText(c, 'OUT', 14, 668, 1440, 608, RED);
    // An arrow that does what the name says.
    c.strokeStyle = RED; c.lineWidth = 88; c.lineCap = 'butt'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(1510, 1090); c.bezierCurveTo(1700, 1090, 2010, 1080, 1984, 860); c.bezierCurveTo(1960, 660, 1660, 670, 1640, 880); c.bezierCurveTo(1625, 1040, 1740, 1130, 1800, 1150); c.stroke();
    poly(c, [[1770, 1032], [1990, 1230], [1700, 1276]], RED);
  } },
  mural: { w: 800, h: 880, draw(c, w, h) {
    c.fillStyle = YEL; c.beginPath(); c.arc(w / 2, h * 0.47, w * 0.47, 0, TAU); c.fill();
    c.fillStyle = 'rgba(150,84,10,.28)'; for (const [x, y, r] of [[250, 250, 60], [560, 300, 38], [610, 520, 70], [330, 620, 34], [180, 470, 26], [480, 170, 24]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    wheelieSilhouette(c, w * 0.44, h * 0.77, 300, 0.92, INK, YEL);
    c.fillStyle = INK; c.fillRect(w * 0.05, h * 0.885, w * 0.9, h * 0.014);
    fitText(c, 'NIGHT SHIFT', w * 0.05, h * 0.915, w * 0.9, h * 0.08, INK);
  } },
  fangs: { w: 800, h: 880, draw(c, w, h) {
    c.save(); c.translate(w / 2, h / 2); c.scale(w / 2, w / 2);
    const mouth = () => { c.beginPath(); c.moveTo(-0.97, -0.22); c.quadraticCurveTo(-0.52, -0.62, -0.17, -0.56); c.quadraticCurveTo(0, -0.46, 0.17, -0.56); c.quadraticCurveTo(0.52, -0.62, 0.97, -0.22); c.quadraticCurveTo(0.56, 0.74, 0, 0.78); c.quadraticCurveTo(-0.56, 0.74, -0.97, -0.22); c.closePath(); };
    mouth(); c.fillStyle = RED; c.fill();
    c.fillStyle = INK; c.beginPath(); c.moveTo(-0.74, -0.18); c.quadraticCurveTo(0, -0.42, 0.74, -0.18); c.quadraticCurveTo(0.42, 0.46, 0, 0.5); c.quadraticCurveTo(-0.42, 0.46, -0.74, -0.18); c.closePath(); c.fill(); c.save(); c.clip();
    c.fillStyle = BONE;
    const tooth = (x: number, tw: number, l: number, pt: boolean) => { c.beginPath(); c.moveTo(x - tw, -0.5); c.lineTo(x + tw, -0.5); if (pt) { c.quadraticCurveTo(x + tw, 0, x, l); c.quadraticCurveTo(x - tw, 0, x - tw, -0.5); } else { c.lineTo(x + tw * 0.92, l); c.quadraticCurveTo(x, l + 0.05, x - tw * 0.92, l); } c.fill(); };
    for (const x of [-0.105, 0.105]) tooth(x, 0.096, -0.1, false);
    for (const s of [-1, 1]) { tooth(s * 0.32, 0.105, 0.36, true); tooth(s * 0.52, 0.086, -0.04, false); }
    c.restore(); c.fillStyle = RED; for (const [x, y, r] of [[0.33, 0.47, 0.03], [0.34, 0.9, 0.045]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } c.fillRect(0.325, 0.45, 0.026, 0.45);
    c.restore();
  } },
  stayup: { w: 1024, h: 400, draw(c, w, h) {
    fitText(c, 'STAY UP', 6, 6, w - 12, h * 0.70, INK);
    c.fillStyle = RED; c.fillRect(6, h * 0.76, w - 12, h * 0.235);
    fitText(c, 'BOTH WHEELS DOWN IS A WASTE OF ONE', 28, h * 0.815, w - 56, h * 0.125, BONE, 700, TEXT);
  } },
  gauge: { w: 128, h: 1536, draw(c, w, h) {
    c.fillStyle = BONE; c.fillRect(0, 0, w, h); c.fillStyle = INK; const n = 21, s = h / n;
    for (let i = 0; i < n; i++) {
      const y = h - (i + 1) * s; for (let j = 0; j < 5; j += 2) c.fillRect(0, y + (j * s) / 5, w * (j ? 0.3 : 0.42), s / 5);
      fitText(c, String(i + 1), w * 0.5, y + s * 0.1, w * (i > 8 ? 0.42 : 0.22), s * 0.6, i % 5 === 4 ? RED : INK, 800);
    }
  } },
  m0: { w: 512, h: 331, draw: distance('START') }, m25: { w: 512, h: 331, draw: distance('25 M') }, m50: { w: 512, h: 331, draw: distance('50 M') },
  m100: { w: 512, h: 331, draw: distance('100 M') }, m150: { w: 512, h: 331, draw: distance('150 M') },
  arrow: { w: 256, h: 452, draw(c, w, h) { poly(c, [[0.36, 1], [0.64, 1], [0.64, 0.44], [0.98, 0.44], [0.5, 0.01], [0.02, 0.44], [0.36, 0.44]].map(([a, b]) => [a * w, b * h]), BONE); } },
  'w-snake': { w: 900, h: 228, draw: board('SNAKE RUN', 'KEEP YOUR SPEED. KEEP YOUR TEETH.', 0) },
  'w-penstock': { w: 900, h: 228, draw: board('PENSTOCK', 'COILS ARE LIVE. HOLD THE THROTTLE OPEN.', Math.PI / 2) },
  'w-crest': { w: 900, h: 239, draw: board('CREST ROAD', '22 METRES UP. NO SERVICES.', 0.0001) },
  clock: { w: 512, h: 512, draw(c, w) {
    const r = w / 2; c.translate(r, r); c.fillStyle = INK; c.beginPath(); c.arc(0, 0, r * 0.99, 0, TAU); c.fill(); c.fillStyle = BONE; c.beginPath(); c.arc(0, 0, r * 0.9, 0, TAU); c.fill();
    c.fillStyle = INK; for (let i = 0; i < 60; i++) { c.save(); c.rotate((i / 60) * TAU); const b = i % 5 === 0; c.fillRect(-(b ? 9 : 2.5), -r * 0.86, b ? 18 : 5, b ? r * 0.2 : r * 0.07); c.restore(); }
    c.fillStyle = RED; poly(c, [[-13, 34], [13, 34], [5, -r * 0.78], [-5, -r * 0.78]], RED); poly(c, [[-22, 26], [22, 26], [11, -r * 0.5], [-11, -r * 0.5]], INK); c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 24, 0, TAU); c.fill();
  } },
  volt: { w: 256, h: 256, draw(c, w, h) { tri(c, w, h); bolt(c, w / 2, h * 0.6, h * 0.5, INK); } },
  bat: { w: 256, h: 256, draw(c, w, h) { tri(c, w, h); bat(c, w / 2, h * 0.64, w * 0.25, INK); } },
  danger: { w: 256, h: 256, draw(c, w, h) { c.fillStyle = BONE; c.fillRect(8, 8, w - 16, h - 16); c.fillStyle = RED; c.fillRect(18, 18, w - 36, h * 0.36); fitText(c, 'DANGER', 32, 36, w - 64, h * 0.23, BONE); bolt(c, w * 0.26, h * 0.7, h * 0.4, RED); for (const [i, t] of ['HIGH VOLTAGE', 'LOW MARGIN', 'FOR ERROR'].entries()) fitText(c, t, w * 0.44, h * (0.52 + i * 0.14), w * 0.45, h * 0.085, INK, 700, TEXT); } },
  slack: { w: 1280, h: 180, draw(c, w, h) { fitText(c, 'SLACKWATER POWER HOUSE', 0, h * 0.08, w, h * 0.84, '#3d362d', 800); } },
  slogan: { w: 1024, h: 256, draw(c, w, h) { c.fillStyle = TEAL; c.fillRect(0, 0, w, h); c.strokeStyle = BONE; c.lineWidth = 8; c.strokeRect(16, 16, w - 32, h - 32); fitText(c, 'THIS SITE HAS WORKED', 60, h * 0.17, w - 120, h * 0.2, BONE, 700, TEXT); fitText(c, '0 DAYS WITHOUT A LOOPOUT', 60, h * 0.45, w - 120, h * 0.38, YEL); } },
  donut: { w: 512, h: 512, draw(c, w) { for (const [s, r, x, y] of [[3, 0.36, 0.5, 0.5], [8, 0.29, 0.56, 0.46], [15, 0.4, 0.47, 0.53]]) rubber(c, s, (t, o) => [w * (x + Math.cos(t * 6 + s) * (r + o)), w * (y + Math.sin(t * 6 + s) * (r + o))], 0.032); } },
  skid: { w: 512, h: 512, draw(c, w) { for (const [s, x] of [[4, 0.42], [11, 0.58]]) rubber(c, s, (t, o) => [w * (x + o + 0.16 * Math.sin(t * 3.4 + s)), w * t], 0.03); } },
};

export interface Atlas { tex: CanvasTexture; rect: Record<string, [number, number, number, number]> }

export async function buildAtlas(maxAniso: number): Promise<Atlas> {
  await Promise.all([`900 100px ${STENCIL}`, `800 100px ${STENCIL}`, `600 100px ${TEXT}`, `700 100px ${TEXT}`].map((f) => document.fonts.load(f, 'LOOPOUT 0123').catch(() => null)));
  const W = 4096, pad = 12, keys = Object.keys(ART).sort((a, b) => ART[b].h - ART[a].h);
  const at: Record<string, [number, number]> = {};
  let x = pad, y = pad, row = 0;
  for (const k of keys) {
    const { w, h } = ART[k];
    if (x + w + pad > W) { x = pad; y += row + pad; row = 0; }
    at[k] = [x, y]; x += w + pad; row = Math.max(row, h);
  }
  const H = Math.ceil((y + row + pad) / 256) * 256;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, rect: Atlas['rect'] = {};
  for (const k of keys) {
    const { w, h, draw } = ART[k], [px, py] = at[k];
    c.save(); c.beginPath(); c.rect(px, py, w, h); c.clip(); c.translate(px, py); draw(c, w, h); c.restore();
    rect[k] = [px / W, 1 - (py + h) / H, w / W, h / H];
  }
  bleed(c, W, H);
  const tex = new CanvasTexture(cv);
  Object.assign(tex, { colorSpace: SRGBColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: maxAniso });
  return { tex, rect };
}

/** Transparent texels are black by default, which rings every letter with a dark halo once mipmapped. Spread paint colour outward first. */
function bleed(c: Ctx, W: number, H: number) {
  const s = 8, w = W / s, h = H / s, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const q = cv.getContext('2d')!; q.drawImage(c.canvas, 0, 0, w, h);
  const small = q.getImageData(0, 0, w, h), d = small.data;
  for (let pass = 0; pass < 3; pass++) {
    const src = d.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4; if (src[i + 3] > 40) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (const o of [-4, 4, -w * 4, w * 4, -w * 4 - 4, -w * 4 + 4, w * 4 - 4, w * 4 + 4]) if (src[i + o + 3] > 40) { r += src[i + o]; g += src[i + o + 1]; b += src[i + o + 2]; n++; }
      if (n) { d[i] = r / n; d[i + 1] = g / n; d[i + 2] = b / n; d[i + 3] = 60; }
    }
  }
  const full = c.getImageData(0, 0, W, H), f = full.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4; if (f[i + 3] > 0) continue;
    const j = (((y / s) | 0) * w + ((x / s) | 0)) * 4;
    if (d[j + 3] > 0) { f[i] = d[j]; f[i + 1] = d[j + 1]; f[i + 2] = d[j + 2]; f[i + 3] = 1; }
  }
  c.putImageData(full, 0, 0);
}
