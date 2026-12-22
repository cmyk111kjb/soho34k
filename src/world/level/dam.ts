import { Vector3 } from 'three';
import { DEG, V, lerp, smooth } from '../../core/math';
import { M, S, offsetPath, type PP, type RGB } from '../geo';
import {
  BATTER, BONE, DECO, GREEN, GREY, INK, Kit, RED, R_FACE, R_IN, TOP, T_CAP, T_DAM, T_NEW, T_OLD, WALL, YARD, YELLOW,
  arc, chuteAt, conc, paint, steel, zAt,
} from './kit';

/** Crest road, downstream face, spillway, gates and the two buttress slides. */
export function buildDam(k: Kit) {
  const { g } = k;

  /**
   * One stretch of downstream face: a big transition that blends into the battered wall and carries on
   * up to the parapet. Built along lines of constant x so it meets the side walls cleanly.
   */
  const face = (x0: number, x1: number, base: number, rho: number, name: string) => {
    const hA = rho * (1 - Math.cos(WALL)), uA = rho * Math.sin(WALL), y1 = base + hA;
    const rb = R_FACE - (TOP - y1) * BATTER - uA;
    const prof: { r: number; y: number; h?: boolean; tint?: RGB }[] = [];
    for (let i = 0; i <= 14; i++) { const a = (WALL * i) / 14; prof.push({ r: rb + rho * Math.sin(a), y: base + rho * (1 - Math.cos(a)) }); }
    const n = Math.ceil((TOP - y1) / 1.7);
    for (let i = 1; i <= n; i++) { const y = lerp(y1, TOP, i / n); prof.push({ r: rb + uA + (y - y1) * BATTER, y }); }
    Object.assign(prof[prof.length - 1], { h: true, tint: T_CAP });
    prof.push(
      { r: R_FACE, y: TOP + 0.94, h: true, tint: T_CAP }, { r: R_FACE + 0.06, y: TOP + 1, h: true, tint: T_CAP },
      { r: R_FACE + 0.44, y: TOP + 1, h: true, tint: T_CAP }, { r: R_FACE + 0.5, y: TOP + 0.94, h: true, tint: T_CAP },
      { r: R_FACE + 0.5, y: TOP - 0.02, h: true });
    const nx = Math.ceil(Math.abs(x0 - x1) / 2.4), pos: Vector3[][] = [], top: Vector3[] = [];
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx);
      pos.push(prof.map((p) => V(x, p.y, zAt(p.r, x))));
      top.push(V(x, TOP + 1.0, zAt(R_FACE + 0.25, x)));
    }
    g.loft(pos, (_, j) => prof[j], conc(T_DAM));
    k.rail(name, top);
    /** Surface lookup so paint can follow the wall. */
    return (x: number, y: number) => {
      const r = y < y1 ? rb + rho * Math.sin(Math.acos(1 - (y - base) / rho)) : rb + uA + (y - y1) * BATTER;
      return V(x, y, zAt(r, x));
    };
  };
  const bayE = face(34, 15.6, 0, 10.7, 'Dam Parapet East');
  const bayW = face(-15.6, -34, 0, 10.7, 'Dam Parapet West');
  face(90, 40, YARD, 8, 'East Wing Parapet');
  const wingW = face(-40, -90, YARD, 8, 'West Wing Parapet');

  // ---- crest road
  const crest = (a: number, b: number) => {
    const n = Math.ceil(Math.abs(a - b) / 0.85), o: Vector3[] = [];
    for (let i = 0; i <= n; i++) o.push(arc(150, lerp(a, b, i / n) * DEG, TOP));
    return o;
  };
  const roadway: PP[] = [{ u: -5.5, v: 0, mat: M.ASPHALT }, { u: -2, v: 0, mat: M.ASPHALT }, { u: 2, v: 0, mat: M.ASPHALT }];
  const upstream: PP[] = [
    { u: 5.5, v: 0, h: true, tint: T_CAP }, { u: 5.5, v: 0.94, h: true, tint: T_CAP }, { u: 5.56, v: 1, h: true, tint: T_CAP }, { u: 5.94, v: 1, h: true, tint: T_CAP },
    { u: 6, v: 0.94, h: true }, { u: 6, v: -3 }, { u: 6, v: -6 }, { u: 6, v: -14 }];
  g.sweep(crest(38, -38), () => [...roadway, ...upstream], conc(T_DAM, { surf: S.ASPHALT }));
  k.rail('Reservoir Wall', offsetPath(crest(42, -44), 5.75, 1));
  const inner: PP[] = [
    { u: -6, v: -18, h: true }, { u: -6, v: 0.94, h: true, tint: T_CAP }, { u: -5.94, v: 1, h: true, tint: T_CAP },
    { u: -5.56, v: 1, h: true, tint: T_CAP }, { u: -5.5, v: 0.94, h: true, tint: T_CAP }];
  for (const [a, b] of [[42, 38], [-38, -44]]) {
    const p = crest(a, b);
    g.sweep(p, () => [...inner, ...roadway, ...upstream], conc(T_DAM, { surf: S.ASPHALT }));
    k.rail('Abutment Wall', offsetPath(p, -5.75, 1));
  }
  k.paintLine(crest(41, -43), 0.16, YELLOW, [3.2, 2.6]);
  for (const s of [-4.9, 4.9]) k.paintLine(offsetPath(crest(42, -44), s), 0.12, BONE);

  // ---- spillway: rounded crest, 45 degree chute, flip bucket. The bucket is the launch ramp.
  const Z0 = zAt(R_IN, 0), D45 = 45 * DEG;
  const spill: { y: number; z: number }[] = [];
  for (let i = 0; i <= 8; i++) { const a = (D45 * i) / 8; spill.push({ z: Z0 + 9 * Math.sin(a), y: TOP - 9 * (1 - Math.cos(a)) }); }
  const BR = 11, YB = 2, ys = YB + BR * (1 - Math.cos(D45)), drop = spill[8].y - ys, s8 = spill[8];
  for (let i = 1; i <= 8; i++) spill.push({ z: s8.z + (drop * i) / 8, y: s8.y - (drop * i) / 8 });
  const zb = s8.z + drop + BR * Math.sin(D45);
  for (let i = 1; i <= 12; i++) { const a = lerp(-45, 32, i / 12) * DEG; spill.push({ z: zb + BR * Math.sin(a), y: YB + BR * (1 - Math.cos(a)) }); }
  const LIP = spill[spill.length - 1];
  const spillPt = chuteAt(spill, Z0);
  g.loft(spill.map((_, i) => Array.from({ length: 13 }, (_, j) => spillPt(lerp(15, -15, j / 12), i))), () => ({}), conc([1.08, 1.06, 1.02]));
  for (let j = 0; j < 12; j++) {
    const x = -15 + j * 2.5;
    k.quadTo(V(x, LIP.y, LIP.z), V(x + 2.5, LIP.y, LIP.z), V(x + 2.5, 0, LIP.z - 0.5), V(x, 0, LIP.z - 0.5), V(0, 0, 1), conc(T_OLD));
  }
  for (let j = 0; j < 20; j++) { // hazard teeth painted on the lip
    const x = -15 + j * 1.5;
    k.quadTo(V(x, LIP.y + 0.02, LIP.z), V(x + 1.5, LIP.y + 0.02, LIP.z), V(x + 1.5, LIP.y - 0.36, LIP.z - 0.62), V(x, LIP.y - 0.36, LIP.z - 0.62), V(0, 1, 0), paint(j % 2 ? YELLOW : INK, DECO));
  }
  for (const s of [1, -1]) { // training walls: one long downhill grind each
    const path = spill.map((_, i) => spillPt(s * 15.4, i));
    path.push(V(s * 15.4, LIP.y + 0.35, LIP.z + 0.7));
    const e = path.map((p) => lerp(1.0, 1.7, smooth(0, 5, p.z - Z0)));
    g.sweep(path, (i) => [
      { u: -0.4, v: -path[i].y - 0.2 }, { u: -0.4, v: -path[i].y * 0.5 }, { u: -0.4, v: e[i] - 0.05, h: true }, { u: -0.35, v: e[i], h: true },
      { u: 0.35, v: e[i], h: true }, { u: 0.4, v: e[i] - 0.05, h: true }, { u: 0.4, v: -path[i].y * 0.5 }, { u: 0.4, v: -path[i].y - 0.2 }], conc(T_DAM));
    const L = path[path.length - 1], ey = L.y + e[e.length - 1];
    k.quadTo(V(L.x - 0.4, 0, L.z), V(L.x + 0.4, 0, L.z), V(L.x + 0.4, ey, L.z), V(L.x - 0.4, ey, L.z), V(0, 0, 1), conc(T_DAM));
    k.rail(s > 0 ? 'East Training Wall' : 'West Training Wall', path.map((p, i) => V(p.x, p.y + e[i], p.z)));
  }

  // ---- gate piers, raised gates and the hoist deck
  for (const x of [-5, 5]) {
    g.box(x, 24, -51.6, 1, 13, 4.6, conc(T_DAM));
    g.cyl(V(x, 17.5, -53.9), V(x, 30.4, -53.9), 0.5, 0.5, 12, conc(T_DAM));
  }
  for (const x of [-16, 16]) g.box(x, 25.2, -51.2, 1.6, 10.6, 4.4, conc(T_DAM));
  g.box(0, 31, -51.7, 36, 1.2, 5.4, conc(T_CAP));
  g.box(0, 31.85, -49.15, 36, 0.5, 0.3, conc(T_CAP));
  g.box(0, 31.85, -54.25, 36, 0.5, 0.3, conc(T_CAP));
  for (const x of [-10, 0, 10]) {
    const gate = paint(RED), bow = (v: number) => Math.cos((v - 0.35) * 1.3) * 0.9;
    g.grid((u, v) => V(x + 4.3 - u * 8.6, 26.3 + v * 3.8, -51.5 - bow(v)), 4, 6, gate);
    g.grid((u, v) => V(x - 4.3 + u * 8.6, 26.3 + v * 3.8, -51.2 - bow(v)), 4, 6, gate);
    for (let i = 0; i < 4; i++) k.beam(V(x - 4.3, 26.6 + i * 1.05, -51.95), V(x + 4.3, 26.6 + i * 1.05, -51.95), 0.24, paint([0.7, 0.13, 0.05], DECO));
    k.quadTo(V(x - 4.3, 26.3, -52.4), V(x + 4.3, 26.3, -52.4), V(x + 4.3, 26.3, -51.9), V(x - 4.3, 26.3, -51.9), V(0, -1, 0), gate);
    g.box(x, 32.3, -51.7, 2.6, 1.4, 1.9, paint(GREEN, DECO));
    g.cyl(V(x - 2.4, 32.25, -51.7), V(x + 2.4, 32.25, -51.7), 0.42, 0.42, 12, steel(GREY, DECO));
    for (const s of [-3.4, 3.4]) g.cyl(V(x + s, 30, -51.7), V(x + s, 32.3, -51.7), 0.04, 0.04, 5, steel(INK, DECO));
  }
  // Clock tower, stuck at twelve.
  g.box(0, 35.2, -51.7, 5.4, 6.4, 4.2, conc(T_CAP));
  g.box(0, 38.7, -51.7, 4.4, 0.8, 3.4, conc(T_CAP));
  g.box(0, 39.4, -51.7, 3.2, 0.7, 2.4, conc(T_CAP));
  for (const x of [-2.45, 2.45]) g.box(x, 35.1, -49.5, 0.5, 6.4, 0.35, conc(T_NEW, DECO));
  k.wallDecal('clock', 0, 35.6, -49.6, 3.9, 3.9, V(0, 0, 1));
  k.wallDecal('clock', 0, 35.6, -53.8, 3.9, 3.9, V(0, 0, -1));

  // ---- buttress slides: two narrow roll-ins from the crest down to deck height
  const ZB = zAt(R_IN, 34), butt: { y: number; z: number }[] = [];
  {
    const A = 42 * DEG, r1 = 7, r2 = 8;
    for (let i = 0; i <= 7; i++) { const a = (A * i) / 7; butt.push({ z: ZB + r1 * Math.sin(a), y: TOP - r1 * (1 - Math.cos(a)) }); }
    const yb = YARD + r2 * (1 - Math.cos(A)), s = butt[7], d = s.y - yb;
    for (let i = 1; i <= 7; i++) butt.push({ y: s.y - (d * i) / 7, z: s.z + (d * i) / 7 / Math.tan(A) });
    const ze = butt[butt.length - 1].z + r2 * Math.sin(A);
    for (let i = 1; i <= 7; i++) { const a = -A * (1 - i / 7); butt.push({ z: ze + r2 * Math.sin(a), y: YARD + r2 * (1 - Math.cos(a)) + 0.012 }); }
    butt.push({ z: ze + 1.6, y: YARD + 0.012 });
  }
  const buttPt = chuteAt(butt, ZB);
  for (const s of [1, -1]) {
    const xe = s > 0 ? 39.8 : -34.2, xw = s > 0 ? 34.2 : -39.8;
    g.loft(butt.map((_, i) => Array.from({ length: 4 }, (_, j) => buttPt(lerp(xe, xw, j / 3), i))), () => ({}), conc(T_NEW));
    for (const x of [xe, xw]) {
      const path = butt.map((_, i) => buttPt(x, i));
      const e = path.map((p, i) => (i > path.length - 3 ? 0.02 : lerp(1, 0.42, smooth(0, 4, p.z - ZB)) * smooth(YARD, YARD + 0.6, p.y + 0.35)));
      g.sweep(path, (i) => [
        { u: -0.2, v: 4.9 - path[i].y }, { u: -0.2, v: (4.9 - path[i].y) * 0.5 }, { u: -0.2, v: e[i], h: true },
        { u: 0.2, v: e[i], h: true }, { u: 0.2, v: (4.9 - path[i].y) * 0.5 }, { u: 0.2, v: 4.9 - path[i].y }], conc(T_DAM));
      k.rail('Buttress Edge', path.slice(0, -3).map((p, i) => V(p.x, p.y + e[i], p.z)));
    }
  }

  // ---- crest furniture
  const lampTint: RGB = [0.3, 0.42, 0.38];
  for (let d = -36; d <= 36; d += 9) {
    if (Math.abs(d) < 5) continue;
    const p = arc(155.75, d * DEG, TOP + 1), i = arc(153.6, d * DEG, TOP + 6.2), q = arc(155.75, d * DEG, TOP + 5.4);
    g.cyl(p, q, 0.13, 0.08, 8, steel(lampTint, DECO));
    g.tube([q, arc(155.5, d * DEG, TOP + 6), arc(154.7, d * DEG, TOP + 6.4), i], 0.06, 6, steel(lampTint, DECO));
    g.cyl(i.clone().setY(i.y - 0.42), i.clone().setY(i.y - 0.02), 0.42, 0.12, 12, paint(lampTint, DECO));
    g.cyl(i.clone().setY(i.y - 0.5), i.clone().setY(i.y - 0.36), 0.16, 0.22, 10, paint(BONE, DECO));
  }
  for (const [th, r] of [[-38, 143.6], [-38, 156.4], [38, 143.6], [38, 156.4]]) { // abutment pylons
    const p = arc(r, th * DEG, 0), yaw = -th * DEG;
    g.box(p.x, TOP + 0.6, p.z, 1.9, 5.2, 1.9, { ...conc(T_CAP), yaw });
    g.box(p.x, TOP + 3.5, p.z, 1.4, 0.8, 1.4, { ...conc(T_CAP), yaw });
    g.box(p.x, TOP + 4.15, p.z, 0.8, 0.6, 0.8, { ...conc(T_CAP), yaw });
  }

  // ---- paint. The name of the game is on the spillway, and you ride down it.
  k.decal('title', (u, v) => spillPt(lerp(-14.3, 14.3, u), lerp(16.3, 9.1, v)), 14, 12, 0.03);
  for (const [x, f] of [[-24.6, bayW], [24.6, bayE]] as const) k.decal('gauge', (u, v) => f(x + (u - 0.5) * 1.5, lerp(0.8, 21.6, v)), 1, 26, 0.03);
  k.decal('gauge', (u, v) => wingW(-62 + (u - 0.5) * 1.5, lerp(5.8, 21.6, v)), 1, 20, 0.03);
  k.decal('mural', (u, v) => bayE(lerp(17, 23.4, u), lerp(10.5, 18.2, v)), 4, 4, 0.025);
  k.decal('fangs', (u, v) => bayW(lerp(-23.4, -17, u), lerp(10.5, 18.2, v)), 4, 4, 0.025);
  k.decal('stayup', (u, v) => wingW(lerp(-59, -43, u), lerp(12.4, 18.6, v)), 7, 4, 0.025);
  for (const [d, key] of [[-31.55, 'm0'], [-22, 'm25'], [-12.5, 'm50'], [6.6, 'm100'], [25.7, 'm150']] as const) {
    const p = arc(150, d * DEG, TOP);
    k.floorDecal(key, p.x, TOP, p.z, 3.4, 2.2, -Math.PI / 2 - d * DEG, 0.02);
  }

  const over = { x0: -15, x1: 15, y0: 3, y1: 14, z0: -24, z1: -17 };
  k.gaps.push(
    { name: 'Flip Bucket', pts: 3000, from: over, to: { x0: -20, x1: 20, y0: -1, y1: 6, z0: 0.5, z1: 27 } },
    { name: 'Over the Sill', pts: 7000, from: over, to: { x0: -24, x1: 24, y0: -1, y1: 6, z0: 27, z1: 54 } },
    { name: 'Ten Storeys Down', pts: 3500, from: { x0: -92, x1: 92, y0: 21.5, y1: 40, z0: -64, z1: -8 }, to: { x0: -100, x1: 100, y0: -1, y1: 13, z0: -50, z1: 60 } },
  );
}
