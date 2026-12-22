import { Vector3 } from 'three';
import { TAU, V, clamp, fbm3, noise3, rng } from '../../core/math';
import { M, S, type RGB } from '../geo';
import { Kit, YARD } from './kit';

/** Foot of the canyon walls, counter-clockwise from the far end of the reservoir. The lake bends away behind the dam. */
const FOOT: [number, number][] = [
  [96, -398], [20, -372], [-58, -322], [-104, -258], [-128, -190], [-140, -130], [-128, -78], [-114, -34], [-118.5, -10], [-120, 18], [-119.5, 42], [-115, 58],
  [-101, 67], [-84, 72], [-73, 86], [-63, 107], [-45, 121], [-20, 126], [6, 123], [25, 112], [34, 93], [46, 77], [66, 69], [90, 65],
  [107, 53], [119, 36], [125.5, 12], [125, -8], [117, -24], [116, -40], [124, -70], [138, -112], [142, -160], [122, -206], [108, -250], [132, -302], [190, -352],
];
/** Stepped strata as [distance back, height]: hard ledges with soft slopes between them. */
const STRATA: [number, number][] = [
  [-1.5, 0], [0.4, 3.5], [0.9, 8], [1.5, 11.5], [3.8, 12.6], [4.4, 17], [5, 21.5], [7.6, 22.8], [8.3, 28], [9.2, 33.5],
  [13.5, 35], [15, 40], [16.4, 46], [24, 48], [40, 50], [90, 53], [220, 60],
];

export function buildCanyon(k: Kit, snake: Vector3[]) {
  const { g } = k, foot: Vector3[] = [];
  for (let i = 0; i < FOOT.length - 1; i++) {
    const [a, b, c, d] = [FOOT[Math.max(0, i - 1)], FOOT[i], FOOT[i + 1], FOOT[Math.min(FOOT.length - 1, i + 2)]];
    const n = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / (i < 5 || i > FOOT.length - 8 ? 9 : 3.4)));
    const cr = (p: number, q: number, r: number, s: number, t: number) =>
      0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
    for (let j = 0; j < n; j++) foot.push(V(cr(a[0], b[0], c[0], d[0], j / n), 0, cr(a[1], b[1], c[1], d[1], j / n)));
  }
  const right = (i: number, p = foot) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], t = V(b.x - a.x, 0, b.z - a.z).normalize();
    return V(-t.z, 0, t.x);
  };
  // Split the tall faces once so they can break up.
  const prof = STRATA.flatMap(([u, v], i) => {
    const n = STRATA[i + 1];
    return n && n[1] - v > 3 ? [[u, v], [(u + n[0]) / 2, (v + n[1]) / 2]] : [[u, v]];
  });
  const pos = foot.map((p, i) => {
    const r = right(i), y0 = p.z < -40 ? 6 : 2, tall = 0.8 + 0.45 * fbm3(p.x * 0.018 + 7, 0, p.z * 0.018, 3);
    return prof.map(([u, v], j) => {
      const n = fbm3(p.x * 0.09, v * 0.16, p.z * 0.09, 4) - 0.5, m = noise3(p.x * 0.35 + 3, v * 0.5, p.z * 0.35) - 0.5;
      const amp = j === 0 ? 0 : clamp(u * 0.5 + 1, 0.6, 9), far = u > 30;
      const back = u + 2.2 + (n * 5.2 + m * 1.3) * Math.min(1.5, amp * 0.55) + (far ? n * 26 : 0);
      return V(p.x + r.x * back, y0 + v * tall + (j ? n * 1.6 : 0) + (far ? n * 16 : 0), p.z + r.z * back);
    });
  });
  const rock: RGB = [1, 1, 1];
  g.loft(pos, () => ({}), { mat: M.ROCK, tint: rock, solid: false });

  // Smooth, invisible wall in front of the rock so nobody snags on it.
  const near = foot.filter((p) => p.z > -56);
  g.sweep(near, () => [{ u: 0.6, v: -1 }, { u: 0.6, v: 70 }], { mat: M.ROCK, vis: false, surf: S.WALL });

  const rnd = rng(77);
  /** Random spot on the ground, `d` metres out from the wall. */
  const spot = (d: number) => {
    const i = Math.floor(rnd() * (near.length - 8)) + 4, r = right(i, near), p = near[i];
    return V(p.x - r.x * d, YARD, p.z - r.z * d);
  };
  const clear = (p: Vector3) =>
    !(p.x < -78 && p.z < 63) && !(p.x > 34 && p.z < 58 && p.x < 92) && !(p.x > 92 && p.z < 42 && p.z > -34) &&
    snake.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 9.6);
  // Talus and boulders at the foot of the walls.
  for (let i = 0; i < 190; i++) {
    const d = 0.4 + rnd() * rnd() * 5, s = 0.35 + rnd() * rnd() * 1.9, c = spot(d), seed = rnd() * 50;
    if (!clear(c)) continue;
    c.y += s * 0.2;
    g.grid((u, v) => {
      const th = (u === 1 ? 0 : u) * TAU, ph = (v - 0.5) * Math.PI, e = V(Math.cos(ph) * Math.cos(th), Math.sin(ph), -Math.cos(ph) * Math.sin(th));
      return c.clone().addScaledVector(e, s * (0.62 + 0.75 * noise3(e.x * 1.4 + seed, e.y * 1.4, e.z * 1.4)));
    }, 8, 5, { mat: M.ROCK, tint: [0.95, 0.95, 0.95], solid: d < 3.4 && s > 0.8, surf: S.WALL });
  }
  for (let i = 0; i < 420; i++) {
    const p = spot(0.6 + rnd() * 9), s = 0.35 + rnd() * 0.75, r = rnd() * TAU;
    if (clear(p)) k.shrubs.push({ p, s, r });
  }
  for (const row of pos) for (const j of [6, 11, 16]) if (j < row.length && rnd() < 0.45) k.shrubs.push({ p: row[j].clone(), s: 0.5 + rnd() * 1.1, r: rnd() * TAU });

  // Headland closing the far end of the lake.
  g.loft([[400, -290], [330, -352], [280, -396], [230, -420], [150, -440], [70, -452], [-10, -440], [-90, -420]].map(([x, z]) => [[0, 2], [6, 22], [14, 30], [22, 52], [60, 60]].map(([d, y], j) => V(x, y + 6 * noise3(x * 0.05, j, 2), z - d))), () => ({}), { mat: M.ROCK, tint: rock, solid: false });

  // Closes the world far below everything.
  k.quadTo(V(-460, -3, -560), V(460, -3, -560), V(460, -3, 360), V(-460, -3, 360), V(0, 1, 0), { mat: M.DIRT, tint: [0.8, 0.8, 0.8], solid: false, cell: 200 });
}
