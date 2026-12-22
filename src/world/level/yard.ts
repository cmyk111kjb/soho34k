import { TAU, V, lerp, rng } from '../../core/math';
import { M, S, type Opts, type RGB } from '../geo';
import {
  DECO, GREEN, GREY, INK, Kit, RED, TOP, T_CAP, T_NEW, T_OLD, YARD, YELLOW,
  conc, paint, steel, straight, zAt,
} from './kit';
import type { Vector3 } from 'three';

const PORCELAIN: RGB = [0.36, 0.17, 0.1], LATTICE: RGB = [0.55, 0.56, 0.55], PLATE: RGB = [0.72, 0.68, 0.62];

/** Switchyard: transformers, a bus bar to grind, kickers over cable drums, a hut you can ride onto. */
export function buildYard(k: Kit) {
  const { g } = k, Y = YARD;

  // Bank against the service road's retaining wall.
  k.quarterRun('Retaining Wall Coping', straight(V(-101.4, Y, 2), V(-101.4, Y, 31)), 3.2, 4, { start: true, end: true });
  k.quadTo(V(-101.4, Y + 3.2, 2), V(-101.4, Y + 3.2, 31), V(-105.6, Y + 3.2, 31), V(-105.6, Y + 3.2, 2), V(0, 1, 0), conc(T_NEW));
  for (const [z, d] of [[2, -1], [31, 1]]) k.quadTo(V(-101.4, Y, z), V(-105.6, Y, z), V(-105.6, Y + 3.2, z), V(-101.4, Y + 3.2, z), V(0, 0, d), conc(T_OLD));

  // Transformers on banked pads.
  for (const z of [-2, 14]) {
    const x = -74, h = 0.55, w = 3.4, l = 2.8, b = 1.5, o = conc(T_NEW), y = Y + h;
    const ring = (dx: number, dz: number, yy: number) => [V(x - dx, yy, z - dz), V(x + dx, yy, z - dz), V(x + dx, yy, z + dz), V(x - dx, yy, z + dz)];
    const a = ring(w + b, l + b, Y), t = ring(w, l, y);
    for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; k.quadTo(a[i], a[n], t[n], t[i], V((a[i].x + a[n].x) / 2 - x, 3, (a[i].z + a[n].z) / 2 - z), o); }
    k.quadTo(t[0], t[1], t[2], t[3], V(0, 1, 0), o);
    g.box(x, y + 1.35, z, 3.4, 2.7, 2.1, paint(GREEN));
    g.box(x, y + 1.35, z, 3.3, 2.1, 3.5, { ...paint(GREEN), vis: false });
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) g.box(x - 1.45 + i * 0.36, y + 1.35, z + s * 1.42, 0.07, 2.1, 0.7, paint([0.27, 0.36, 0.31], { ...DECO, cell: 9 }));
    for (const dx of [-1, 0, 1]) {
      const at = (dy: number) => V(x + dx, y + 2.7 + dy, z);
      for (let i = 0; i < 6; i++) g.cyl(at(i * 0.2), at(i * 0.2 + 0.12), 0.2 - i * 0.012, 0.12, 10, paint(PORCELAIN, DECO));
      g.cyl(at(1.2), at(1.5), 0.06, 0.06, 6, { mat: M.COPPER, tint: [1, 1, 1], ...DECO });
    }
    g.cyl(V(x - 1.2, y + 3.2, z - 0.6), V(x + 1.2, y + 3.2, z - 0.6), 0.34, 0.34, 12, paint(GREEN, DECO));
    k.wallDecal(z < 0 ? 'volt' : 'bat', x + 1.7, y + 1.5, z, 1.3, 1.3, V(1, 0, 0), 0.02);
  }

  k.handrail([V(-46.5, Y + 0.85, -14), V(-46.5, Y + 0.85, 12)], 'Bus Bar', { r: 0.07, tint: [0.75, 0.42, 0.24], drop: 0.85, post: 3.2 });

  // Kicker, a stack of cable drums, landing.
  const kick = (x: number, z0: number, z1: number, h: number, w: number) => {
    const o: Opts = { mat: M.STEEL, tint: PLATE, surf: S.METAL }, d = Math.sign(z1 - z0), n = 6, L = Math.abs(z1 - z0), R = (L * L + h * h) / (2 * h);
    const pts = Array.from({ length: n + 1 }, (_, i) => { const u = (L * i) / n; return { z: z0 + d * u, y: Y + R - Math.sqrt(R * R - u * u) }; });
    g.loft(pts.map((p) => (d < 0 ? [V(x - w, p.y, p.z), V(x + w, p.y, p.z)] : [V(x + w, p.y, p.z), V(x - w, p.y, p.z)])), () => ({}), o);
    k.quadTo(V(x - w, Y, z1), V(x + w, Y, z1), V(x + w, Y + h, z1), V(x - w, Y + h, z1), V(0, 0, d), o);
    for (const s of [-1, 1]) {
      const q = [V(x + s * w, Y, z1), ...pts.map((p) => V(x + s * w, p.y, p.z))];
      g.cap(s > 0 === d < 0 ? q.reverse() : q, o);
    }
  };
  kick(-57.1, 29, 23.6, 1.5, 2.4);
  kick(-57.1, 7.5, 13, 1.35, 2.6);
  for (const [x, z, yaw] of [[-58.4, 19.6, 0], [-55.6, 20.2, 0.6], [-57.1, 16.6, 1.2]]) {
    const ax = V(Math.sin(yaw), 0, Math.cos(yaw)), at = (d: number) => V(x, Y + 0.82, z).addScaledVector(ax, d);
    for (const s of [-0.48, 0.48]) g.cyl(at(s - 0.05), at(s + 0.05), 0.82, 0.82, 20, { mat: M.WOOD, tint: [1, 1, 1], surf: S.WOOD });
    g.cyl(at(-0.45), at(0.45), 0.5, 0.5, 16, paint(INK, { surf: S.WOOD }));
  }
  k.gaps.push({ name: 'Drum Roll', pts: 1200, from: { x0: -60, x1: -54, y0: 5.6, y1: 9, z0: 21, z1: 26 }, to: { x0: -61, x1: -53, y0: 4.5, y1: 7, z0: -20, z1: 13.5 } });

  // One drum on its side: a round manual pad.
  g.revolve(V(-64, Y, 34), [{ r: 0, y: 0.7 }, { r: 2, y: 0.7, h: true }, { r: 2, y: 0.55, h: true }, { r: 1.3, y: 0.5, h: true }, { r: 1.3, y: 0.15, h: true }, { r: 2, y: 0.12, h: true }, { r: 2, y: 0, h: true }], 24, { mat: M.WOOD, tint: [1, 1, 1], surf: S.WOOD });

  // Hut with a ramp onto its roof.
  {
    const x = -90, z = 22, ramp = steel(PLATE);
    g.box(x, Y + 1.4, z, 5.5, 2.8, 4.6, conc(T_CAP));
    g.box(x, Y + 2.9, z, 6.1, 0.22, 5.2, conc(T_NEW));
    k.quadTo(V(x - 1.9, Y + 3.01, z - 2.6), V(x + 1.9, Y + 3.01, z - 2.6), V(x + 1.9, Y, z - 10.8), V(x - 1.9, Y, z - 10.8), V(0, 1, -0.3), ramp);
    for (const s of [-1, 1]) {
      const q = [V(x + s * 1.9, Y, z - 2.6), V(x + s * 1.9, Y + 3.01, z - 2.6), V(x + s * 1.9, Y, z - 10.8)];
      g.cap(s > 0 ? q.reverse() : q, steel([0.6, 0.56, 0.5]));
      k.rail('Hut Roof', [V(x + s * 3.05, Y + 3.02, z - 2.6), V(x + s * 3.05, Y + 3.02, z + 2.6)]);
    }
    g.box(x + 2.78, Y + 1.1, z + 0.6, 0.06, 2.1, 1, paint(RED, DECO));
    k.wallDecal('danger', x + 2.75, Y + 1.7, z - 1.2, 1, 1, V(1, 0, 0), 0.03);
    k.gaps.push({ name: 'Off the Hut', pts: 1400, from: { x0: x - 4, x1: x + 4, y0: 7.6, y1: 13, z0: z - 1, z1: z + 6 }, to: { x0: -105, x1: -36, y0: 4.5, y1: 6.5, z0: z + 5, z1: 48 } });
  }

  // Lattice gantry, insulator strings, and lines up to the crest.
  const tz = -16;
  const tower = (x: number, h: number) => {
    const w = (y: number) => lerp(1.1, 0.45, y / h), o = steel(LATTICE, DECO), n = 6;
    const c = (i: number, y: number) => V(x + (i === 0 || i === 3 ? -1 : 1) * w(y), Y + y, tz + (i < 2 ? -1 : 1) * w(y));
    for (let i = 0; i < 4; i++) k.beam(c(i, 0), c(i, h), 0.13, o);
    for (let j = 0; j < n; j++) for (let i = 0; i < 4; i++) {
      const y0 = (h * j) / n, y1 = (h * (j + 1)) / n;
      k.beam(c(i, y0), c((i + 1) % 4, y1), 0.07, o);
      k.beam(c(i, y1), c((i + 1) % 4, y1), 0.07, o);
    }
    g.box(x, Y + 2, tz, 2, 4, 2, { ...steel(), vis: false });
  };
  tower(-52, 13); tower(-84, 13);
  k.beam(V(-86, Y + 12.4, tz), V(-50, Y + 12.4, tz), 0.5, steel(LATTICE, DECO));
  const cable = (a: Vector3, b: Vector3, sag: number) =>
    g.tube(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return a.clone().lerp(b, t).add(V(0, -4 * sag * t * (1 - t), 0)); }), 0.035, 4, paint(INK, DECO));
  for (const x of [-60, -68, -76]) {
    for (let i = 0; i < 7; i++) g.cyl(V(x, Y + 11.86 - i * 0.22, tz), V(x, Y + 12 - i * 0.22, tz), 0.2, 0.09, 8, paint(PORCELAIN, DECO));
    cable(V(x, Y + 10.4, tz), V(x + 4, TOP + 7.8, zAt(156.4, x + 4)), 1.6);
    cable(V(x, Y + 10.4, tz), V(-74 + (x + 68) * 0.12, Y + 4.8, x < -64 ? -2 : 14), 0.6);
    const mz = zAt(156.6, x + 4);
    k.beam(V(x + 4, TOP + 1, mz), V(x + 4, TOP + 8, mz), 0.22, steel(GREY, DECO));
  }

  const rnd = rng(9);
  for (const [x, z, s] of [[-52, 34, 8], [-66, 22, 7], [-84, 2, 8], [-50, -22, 7]]) k.floorDecal(rnd() < 0.5 ? 'donut' : 'skid', x, Y + 0.006, z, s, s, rnd() * TAU, 0.01);
  // Traffic cones around the drum stack.
  for (const [x, z] of [[-60.6, 23], [-53.6, 23.4], [-60.8, 13.6], [-53.4, 13.8]]) {
    g.box(x, Y + 0.03, z, 0.42, 0.05, 0.42, paint(INK, DECO));
    g.cyl(V(x, Y + 0.05, z), V(x, Y + 0.7, z), 0.16, 0.03, 10, paint(RED, DECO));
    g.cyl(V(x, Y + 0.3, z), V(x, Y + 0.44, z), 0.115, 0.082, 10, paint([0.86, 0.84, 0.78], DECO));
  }
}
