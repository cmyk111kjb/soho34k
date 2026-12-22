import { Vector2, Vector3 } from 'three';
import { DEG, TAU, V, clamp, lerp, sat, smooth } from '../../core/math';
import { M, S, Turtle, offsetPath, pathLen, type Opts, type PP, type RGB } from '../geo';
import {
  BONE, DECO, INK, Kit, TOP, T_CAP, T_NEW, T_OLD, YARD, YELLOW,
  arc, conc, join, paint, steel, straight, v2,
} from './kit';
import type { BasinLips } from './basin';

/** Curving half-pipe from the basin round to the yard. Ends in a kicker. */
export function buildSnakeRun(k: Kit) {
  const { g } = k;
  const path = new Turtle(0, 54, 0, 1.7).line(6).arc(20, 40 * DEG).arc(18, -100 * DEG).line(14).arc(22, -120 * DEG).arc(20, 40 * DEG).line(4).arc(20, -40 * DEG).line(14).pts;
  const cum = pathLen(path), total = cum[cum.length - 1];
  // Exit kicker: a circular arc that lands flush with the yard.
  const KR = 25.2, KA = 31 * DEG, KL = KR * Math.sin(KA), KH = KR * (1 - Math.cos(KA));
  path.forEach((p, i) => {
    const s = cum[i], q = s - (total - KL);
    p.setY(q <= 0 ? smooth(8, total - KL - 6, s) * (YARD - KH) : YARD - KH + KR - Math.sqrt(KR * KR - q * q));
  });
  g.sweep(path, (i): PP[] => {
    const m = Math.max(0.02, Math.acos(clamp(1 - (YARD - path[i].y) / 5, -1, 1))), w = 7 - 5 * Math.sin(m), o: PP[] = [];
    for (let j = 8; j >= 0; j--) { const a = (m * j) / 8; o.push({ u: -w - 5 * Math.sin(a), v: 5 * (1 - Math.cos(a)) }); }
    o[o.length - 1].mat = M.FLOOR;
    o.push({ u: -w / 3, v: 0, mat: M.FLOOR }, { u: w / 3, v: 0, mat: M.FLOOR });
    for (let j = 0; j <= 8; j++) { const a = (m * j) / 8; o.push({ u: w + 5 * Math.sin(a), v: 5 * (1 - Math.cos(a)) }); }
    return o;
  }, conc(T_NEW));

  const flat = path.map((p) => p.clone().setY(YARD)), lipL = offsetPath(flat, -7), lipR = offsetPath(flat, 7);
  const end = cum.findIndex((s) => s > total - KL * 0.72);
  // Copings are listed with the wall on their right, so the left bank runs backwards.
  k.coping('Snake Run Coping', lipL.slice(0, end).reverse());
  k.coping('Snake Run Coping', lipR.slice(0, end));
  k.paintLine(offsetPath(lipL, -0.42), 0.36, BONE, undefined, 0.012);
  k.paintLine(offsetPath(lipR, 0.42), 0.36, BONE, undefined, 0.012);
  const e = path[path.length - 1];
  for (let j = 0; j < 14; j++) {
    const x = e.x - 7 + j;
    k.quadTo(V(x, YARD + 0.014, e.z), V(x + 1, YARD + 0.014, e.z), V(x + 1, YARD - 0.31, e.z + 0.56), V(x, YARD - 0.31, e.z + 0.56), V(0, 1, 0), paint(j % 2 ? YELLOW : INK, DECO));
  }
  k.gaps.push({ name: 'Snake Bite', pts: 1500, from: { x0: e.x - 8, x1: e.x + 8, y0: 4, y1: 8, z0: 43, z1: 48 }, to: { x0: -100, x1: -36, y0: 4, y1: 12, z0: -40, z1: 33 } });
  return { path, lipL, lipR };
}

/** Full pipe from the powerhouse up to the crest, with copper coils that fire you along it. */
export function buildPenstock(k: Kit) {
  const { g } = k, R = 4.2;
  const path = new Turtle(84, 25.4, 90 * DEG, 1.3).line(6).arc(24, 138 * DEG).line(7.7).pts;
  const cum = pathLen(path), total = cum[cum.length - 1];
  path.forEach((p, i) => {
    const t = sat((cum[i] - 3) / (total - 9)), e = 0.16; // eased ends, constant grade between
    const q = t < e ? (t * t) / (2 * e) : t > 1 - e ? 1 - e - ((1 - t) * (1 - t)) / (2 * e) : t - e / 2;
    p.setY((TOP * q) / (1 - e));
  });
  // Lead-in and run-out let the pipe grow out of the floor instead of starting with a step.
  const E = path[path.length - 1], out = V(-0.7431, 0, -0.6691);
  const all = join(
    straight(V(76.5, 0.006, 25.4), V(84, 0.006, 25.4), 1.2), path.map((p) => p.clone().setY(Math.max(p.y, 0.006))),
    straight(E.clone().setY(TOP + 0.006), E.clone().addScaledVector(out, 7.5).setY(TOP + 0.006), 1.2));
  const aL = pathLen(all), aT = aL[aL.length - 1];
  const open = all.map((_, i) => lerp(6, 128, Math.min(smooth(0, 7.5, aL[i]), smooth(0, 7.5, aT - aL[i]))) * DEG);
  const inner: RGB = [0.92, 0.9, 0.88], outer: RGB = [1, 1, 1];
  g.sweep(all, (i) => {
    const o: PP[] = [], m = open[i], n = 26, r = R + 0.16;
    for (let j = 0; j <= n; j++) { const a = lerp(-m, m, j / n); o.push({ u: R * Math.sin(a), v: R * (1 - Math.cos(a)), mat: M.STEEL, tint: inner, h: j === n }); }
    for (let j = 0; j <= 14; j++) { const a = lerp(m, -m, j / 14); o.push({ u: r * Math.sin(a), v: R - r * Math.cos(a), h: j === 0 || j === 14, tint: outer }); }
    o.push({ u: -R * Math.sin(m), v: R * (1 - Math.cos(m)) });
    return o;
  }, { mat: M.RUST, tint: outer, surf: S.METAL });
  for (const s of [-1, 1]) { // the cut edges of the pipe are grindable all the way up
    const e: Vector3[] = [];
    const side = offsetPath(all, (i) => s * (R + 0.08) * Math.sin(open[i]));
    all.forEach((p, i) => { if (open[i] > 120 * DEG) e.push(V(side[i].x, p.y + R * (1 - Math.cos(open[i])), side[i].z)); });
    g.tube(e, 0.09, 6, steel([0.6, 0.45, 0.36], DECO));
    k.rail('Penstock Seam', e.map((p) => p.clone().setY(p.y + 0.09)), { metal: true });
  }
  // Ring girders, coil stations and concrete saddles.
  let n = 0;
  for (let s = 5; s < total - 2; s += 5.4, n++) {
    let i = 0; while (cum[i + 1] < s) i++;
    const p = path[i], t = V().subVectors(path[i + 1], p).normalize(), r = V(-t.z, 0, t.x).normalize(), u = V().crossVectors(r, t), c = V(p.x, p.y + R, p.z);
    const ring = (rad: number, off: number) => Array.from({ length: 36 }, (_, a) =>
      c.clone().addScaledVector(t, off).addScaledVector(r, Math.cos((a / 36) * TAU) * rad).addScaledVector(u, Math.sin((a / 36) * TAU) * rad));
    if (n % 3 === 1) {
      for (const off of [-0.72, -0.24, 0.24, 0.72]) g.tube(ring(R + 0.42, off), 0.2, 8, { mat: M.COPPER, tint: [1, 1, 1], closed: true, ref: t, solid: false });
      for (const off of [-1.05, 1.05]) g.tube(ring(R + 0.4, off), 0.16, 6, { ...paint(INK, DECO), closed: true, ref: t });
      k.coils.push({ p: c, dir: t.clone(), r: R });
    } else g.tube(ring(R + 0.26, 0), 0.13, 6, { mat: M.RUST, tint: [0.8, 0.8, 0.8], closed: true, ref: t, solid: false });
    if (p.y > YARD + 1.2) {
      // Cradle with the pipe's shape cut out of its top, so nothing pokes through into the riding surface.
      const W = 3.3, N = 12, rc = R + 0.34, f = V(t.x, 0, t.z).normalize(), slope = t.y / Math.hypot(t.x, t.z), o = conc(T_OLD);
      const at = (x: number, z: number, low = false) => p.clone().addScaledVector(r, x).addScaledVector(f, z).setY(low ? YARD - 0.2 : c.y + slope * z - Math.sqrt(rc * rc - x * x));
      for (let j = 0; j < N; j++) {
        const a = lerp(-W, W, j / N), b = lerp(-W, W, (j + 1) / N);
        for (const z of [-0.5, 0.5]) k.quadTo(at(a, z, true), at(b, z, true), at(b, z), at(a, z), f.clone().multiplyScalar(z), o);
        k.quadTo(at(a, -0.5), at(b, -0.5), at(b, 0.5), at(a, 0.5), V(0, 1, 0), o);
      }
      for (const x of [-W, W]) k.quadTo(at(x, -0.5, true), at(x, 0.5, true), at(x, 0.5), at(x, -0.5), r.clone().multiplyScalar(x), o);
    }
  }
  // Where the pipe dives under yard level the dirt closes up against it, so there's nothing to fall into beside it.
  let m = 0; while (path[m].y < YARD + 0.7) m++;
  const tr = path.slice(0, m + 1).map((p) => p.clone().setY(0)), notchL = offsetPath(tr, -4.9), notchR = offsetPath(tr, 4.9);
  const gap = (i: number) => { const d = YARD - path[i].y - R, r = R + 0.13; return Math.sqrt(Math.max(0, r * r - d * d)); }, dirt: Opts = { mat: M.DIRT, tint: [1, 1, 1], surf: S.DIRT };
  g.sweep(tr, (i) => [{ u: -4.9, v: YARD }, { u: -gap(i), v: YARD }], dirt);
  g.sweep(tr, (i) => [{ u: gap(i), v: YARD }, { u: 4.9, v: YARD }], dirt);
  k.floorDecal('w-penstock', 71, 0.002, 31.8, 7.5, 1.9, 0);
  // The bend throws you up the outer wall. This battery cell is for whoever holds the low line.
  const low = path[cum.findIndex((s) => s > total * 0.61)]; k.cells.push(low.clone().setY(low.y + 1.25));
  return { notchL, notchR };
}

/** Two-lane road with a banked outer wall, yard to crest. */
export function buildServiceRoad(k: Kit) {
  const { g } = k, a0 = arc(150, -44 * DEG, 0);
  const road = new Turtle(a0.x, a0.z, -46 * DEG, 1.7).arc(20, 46 * DEG).line(40).arc(13, 180 * DEG).line(5).pts;
  const cum = pathLen(road), total = cum[cum.length - 1];
  road.forEach((p, i) => p.setY(TOP - (TOP - YARD) * smooth(2, total - 5, cum[i]) + 0.014));
  const guardH = (i: number) => smooth(0.05, 1.6, road[i].y - YARD) * 0.75;
  g.sweep(road, (i) => {
    const d = road[i].y - 4.2, h = guardH(i), o: PP[] = [];
    const bank = 58 * DEG * Math.min(1, smooth(0, 5, cum[i]) + 0.05) * Math.max(0.03, 1 - smooth(total - 11, total - 2, cum[i]));
    o.push({ u: -5.4, v: -d, h: true }, { u: -5.4, v: -d * 0.5 }, { u: -5.4, v: h, h: true, tint: T_CAP }, { u: -5, v: h, h: true, tint: T_CAP },
      { u: -5, v: 0, h: true, mat: M.ASPHALT }, { u: -1.5, v: 0, mat: M.ASPHALT });
    for (let j = 0; j <= 7; j++) { const a = (bank * j) / 7; o.push({ u: 2.6 + 4.4 * Math.sin(a), v: 4.4 * (1 - Math.cos(a)), tint: T_NEW, h: j === 0 || j === 7 }); }
    const e = o[o.length - 1];
    o.push({ u: e.u + 3.5, v: e.v + 0.05, h: true }, { u: e.u + 3.6, v: -d });
    return o;
  }, conc(T_OLD, { surf: S.ASPHALT }));
  const guard: Vector3[] = [];
  offsetPath(road, -5.2).forEach((p, i) => { if (road[i].y > YARD + 1.1) guard.push(V(p.x, p.y + guardH(i), p.z)); });
  k.rail('Service Road Guard', guard);
  k.paintLine(offsetPath(road, -1.2), 0.14, YELLOW, [2.6, 2.4], 0.02);
  k.floorDecal('w-crest', -92, YARD + 0.02, 40.6, 6.4, 1.7, Math.PI / 2);
  k.gaps.push({ name: 'Guard Hop', pts: 2600, from: { x0: -118, x1: -100, y0: 9, y1: 30, z0: -20, z1: 42 }, to: { x0: -104.6, x1: -40, y0: 4, y1: 7.4, z0: -30, z1: 46 } });
}

/** Everything at yard height, cut out around the basin, the snake run, the powerhouse and the penstock trench. */
export function buildGround(k: Kit, lips: BasinLips, snake: ReturnType<typeof buildSnakeRun>, pen: ReturnType<typeof buildPenstock>) {
  const { g } = k;
  const hole = [
    ...lips.lipA1, ...lips.lipA2, ...snake.lipL.slice(1), ...snake.lipR.slice(1).reverse(), ...lips.lipB,
    V(84, 0, 36), ...pen.notchR, ...pen.notchL.slice().reverse(), V(84, 0, -22), V(46, 0, -22), V(46, 0, 36.001), ...lips.lipC.slice(1),
  ].map(v2);
  const outer = [[-126, -47.6], [-126, 132], [134, 132], [134, -47.6]].map(([x, z]) => new Vector2(x, z));
  g.fill(outer, [hole], YARD, 3.4, { mat: M.DIRT, tint: [1, 1, 1], surf: S.DIRT });
  const pave = (pts: [number, number][]) => g.fill(pts.map(([x, z]) => new Vector2(x, z)), [], YARD + 0.006, 3, { mat: M.FLOOR, tint: [0.94, 0.93, 0.9], solid: false } as Opts);
  pave([[-34.9, -25], [-34.9, 17.2], [-34.9, 24.8], [-34.9, 41], [-40, 47], [-46, 44.8], [-104, 44.8], [-104, 0], [-88, -8], [-72, -22], [-56, -32], [-41, -36]]);
  pave([[34.9, 33], [34.9, -26], [46, -26], [46, 33]]);
}
