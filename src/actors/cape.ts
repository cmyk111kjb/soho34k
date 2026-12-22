/**
 * The cape: one verlet cloth hung from a yoke across the shoulders, with a scalloped bat-wing hem and a stiff stand-up
 * collar. It is simulated in a frame that travels with the rider, so speed only shows up as wind and the frame rate does
 * not change how it hangs.
 */
import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, Vector3, type ShaderMaterial } from 'three';
import { V, clamp, lerp, noise3, sat } from '../core/math';
import { ATLAS, B, PAD, R } from './kit';
import type { Rider } from './rider';

const COLS = 13, ROWS = 11, N = COLS * ROWS, H = 1 / 120;
/** Long at the points of the hem, short in the scallops between. */
const LEN = Array.from({ length: COLS }, (_, c) => 0.74 * (1 - 0.17 * Math.sin(((c % 3) / 3) * Math.PI) - 0.05 * Math.abs(c - 6) / 6));
const CS = 37, CR = 6;
const width = (r: number) => lerp(0.0335, 0.066, r / (ROWS - 1));

const _p = V(), _d = V(), _w = V(), _l = V();
/** Torso collision: elliptical cylinders in bone space. bone, y range, radii. */
export const TORSO: [number, number, number, number, number][] = [[B.chest, -0.03, 0.235, 0.226, 0.182], [B.spine, -0.08, 0.17, 0.212, 0.176], [B.pelvis, -0.16, 0.13, 0.190, 0.162]];

export interface Pill { a: Vector3; b: Vector3; r: number }

export class Cape {
  readonly mesh: Mesh;
  private p = new Float32Array(N * 3); private o = new Float32Array(N * 3); private links: [number, number, number, number][] = []; private geo = new BufferGeometry();
  private acc = 0; private fresh = true; private last = V(); private wind = V(); private inv = TORSO.map(() => new Matrix4());
  /** 0..1: pulled out into wings by the hands. */
  wing = 0;
  /** Air movement on top of the rider's own. */
  readonly breeze = V(0.5, 0, 0.3);
  constructor(private mat: ShaderMaterial) {
    const idx: number[] = [], id = (r: number, c: number) => r * COLS + c, link = (a: number, b: number, l: number, k = 1) => this.links.push([a * 3, b * 3, l, k]);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const seg = LEN[c] / (ROWS - 1), w = width(r);
      if (r) link(id(r - 1, c), id(r, c), seg); if (c && r) link(id(r, c - 1), id(r, c), w);
      if (r && c) { const l = Math.hypot(seg, w); link(id(r - 1, c - 1), id(r, c), l, 0.35); link(id(r - 1, c), id(r, c - 1), l, 0.35); }
      if (r > 1) link(id(r - 2, c), id(r, c), seg * 2, 0.25); if (c > 1 && r) link(id(r, c - 2), id(r, c), w * 2, 0.12);
      if (r && c) { const a = id(r - 1, c - 1), b = id(r - 1, c), d = id(r, c - 1), e = id(r, c); idx.push(a, b, d, b, e, d); } // outside faces away from the back
    }
    for (let r = 0; r < CR - 1; r++) for (let c = 0; c < CS - 1; c++) { const a = N + r * CS + c, b = a + 1, d = a + CS, e = d + 1; idx.push(a, d, b, b, d, e); }
    const total = N + CS * CR, col = new Float32Array(total * 3), rme = new Float32Array(total * 3), tex = new Float32Array(total * 4), q = R.cape;
    for (let i = 0; i < total; i++) { rme[i * 3] = 0.92; tex[i * 4 + 2] = 1; if (i < N) { tex[i * 4] = (q.x + PAD + (1 - (i % COLS) / (COLS - 1)) * (q.w - 2 * PAD)) / ATLAS; tex[i * 4 + 1] = (q.y + PAD + (Math.floor(i / COLS) / (ROWS - 1)) * (q.h - 2 * PAD)) / ATLAS; } }
    const A = (n: string, a: Float32Array, k = 3) => this.geo.setAttribute(n, new BufferAttribute(a, k));
    A('position', new Float32Array(total * 3)); A('normal', new Float32Array(total * 3)); A('aCol', col); A('aRme', rme); A('aTex', tex, 4); this.geo.setIndex(idx); this.dye(0x15151a, 0xb01218);
    this.mesh = new Mesh(this.geo, mat); this.mesh.frustumCulled = false;
  }
  reset() { this.fresh = true; }
  dye(c: number, lining: number) { const k = new Color(c), a = this.geo.getAttribute('aCol') as BufferAttribute; for (let i = 0; i < a.count; i++) a.setXYZ(i, k.r, k.g, k.b); a.needsUpdate = true; this.mat.uniforms.uLining.value.set(lining); }

  /** Where column c is sewn on, relative to the chest joint. Column 0 is the rider's right. */
  private anchor(c: number, m: Matrix4, out: Vector3) { const u = (c / (COLS - 1)) * 2 - 1, k = u * u; return out.set(u * 0.196, 0.236 - 0.020 * k, -0.150 + 0.074 * k * Math.abs(u)).applyMatrix4(m); }

  step(r: Rider, dt: number, pills: Pill[], floorP: Vector3, floorN: Vector3, onGround: boolean, t: number) {
    const chest = r.bones[B.chest].matrixWorld, P = this.p, O = this.o, j = r.joint, now = _w.setFromMatrixPosition(chest);
    if (this.fresh || now.distanceToSquared(this.last) > 9) {
      this.fresh = false; const back = V(0, 0, -1).transformDirection(chest); this.last.copy(now);
      for (let i = 0; i < ROWS; i++) for (let c = 0; c < COLS; c++) { this.anchor(c, chest, _p); const u = (c / (COLS - 1)) * 2 - 1; _d.set(1, 0, 0).transformDirection(chest); _p.addScaledVector(back, 0.03 + i * 0.03).addScaledVector(_d, u * (width(i) * 6 - 0.196)); _p.y -= (i * LEN[c]) / (ROWS - 1) * 0.94; const k = (i * COLS + c) * 3; _p.toArray(P, k); _p.toArray(O, k); }
    }
    // Carry the whole cloth along with the rider; what is left of the motion is wind.
    _d.subVectors(now, this.last); this.last.copy(now);
    for (let i = 0; i < N * 3; i += 3) { P[i] += _d.x; P[i + 1] += _d.y; P[i + 2] += _d.z; O[i] += _d.x; O[i + 1] += _d.y; O[i + 2] += _d.z; }
    _d.multiplyScalar(-1 / Math.max(dt, 1 / 240)).add(this.breeze); if (_d.length() > 26) _d.setLength(26); this.wind.lerp(_d, 1 - Math.exp(-14 * dt));
    TORSO.forEach((e, i) => this.inv[i].copy(r.bones[e[0]].matrixWorld).invert());
    const caps: Pill[] = [...pills, { a: j[B.armL], b: j[B.foreL], r: 0.100 }, { a: j[B.armR], b: j[B.foreR], r: 0.100 }, { a: j[B.thighL], b: j[B.shinL], r: 0.112 }, { a: j[B.thighR], b: j[B.shinR], r: 0.112 }];
    this.acc = Math.min(this.acc + dt, 0.05); const wv = this.wind.length(), W = this.wind;
    while (this.acc >= H) {
      this.acc -= H;
      for (let i = 0; i < ROWS; i++) for (let c = 0; c < COLS; c++) {
        const k = (i * COLS + c) * 3; if (!i) { this.anchor(c, chest, _p); _p.toArray(P, k); _p.toArray(O, k); continue; }
        // Two layers of moving noise: slow billows across the cloth and quick ripples that run down it.
        const g = noise3(c * 0.42 + t * 1.3, i * 0.30 - t * 3.2, t * 0.9) - 0.5, h = noise3(c * 0.8 - t * 2, i * 0.55 - t * 8.5, 7.3) - 0.5, f = (g * 1.5 + h * 0.8) * wv * (0.35 + 0.65 * i / ROWS);
        const vx = P[k] - O[k], vy = P[k + 1] - O[k + 1], vz = P[k + 2] - O[k + 2], dr = 1.05;
        O[k] = P[k]; O[k + 1] = P[k + 1]; O[k + 2] = P[k + 2];
        P[k] += vx * 0.99 + ((W.x - vx / H) * dr + f * 0.55) * H * H; P[k + 1] += vy * 0.99 + ((W.y - vy / H) * dr - 9.8 + f) * H * H; P[k + 2] += vz * 0.99 + ((W.z - vz / H) * dr - f * 0.3) * H * H;
      }
      for (let it = 0; it < 5; it++) for (const [i, k, l, s] of this.links) {
        const dx = P[k] - P[i], dy = P[k + 1] - P[i + 1], dz = P[k + 2] - P[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, pin = i < COLS * 3, f = ((d - l) / d) * s * (pin ? 1 : 0.5);
        if (!pin) { P[i] += dx * f; P[i + 1] += dy * f; P[i + 2] += dz * f; } P[k] -= dx * f; P[k + 1] -= dy * f; P[k + 2] -= dz * f;
      }
      for (let q = COLS; q < N; q++) this.collide(q * 3, r, caps, floorP, floorN, onGround);
    }
    this.write(r, chest, t);
  }

  private collide(k: number, r: Rider, caps: Pill[], fp: Vector3, fn: Vector3, onGround: boolean) {
    const P = this.p; _p.fromArray(P, k); let moved = false;
    for (let i = 0; i < TORSO.length; i++) {
      const [b, y0, y1, rx, rz] = TORSO[i]; _l.copy(_p).applyMatrix4(this.inv[i]); if (_l.y < y0 || _l.y > y1) continue;
      const q = Math.hypot(_l.x / rx, _l.z / rz); if (q >= 1) continue;
      // Always out through the back, so a hard landing can't leave cloth hanging out of the chest.
      if (_l.z > -0.05) _l.z = -Math.sqrt(Math.max(0.05, 1 - (_l.x / rx) ** 2)) * rz; else { _l.x /= q || 1; _l.z /= q || 1; } _p.copy(_l).applyMatrix4(r.bones[b].matrixWorld); moved = true;
    }
    for (const c of caps) {
      _d.subVectors(c.b, c.a); const t = clamp(_l.subVectors(_p, c.a).dot(_d) / Math.max(1e-6, _d.lengthSq()), 0, 1); _l.addScaledVector(_d, -t); const d = _l.length();
      if (d < c.r) { _p.addScaledVector(_l, (c.r - d) / (d || 1e-6)); moved = true; }
    }
    if (onGround) { const h = _l.subVectors(_p, fp).dot(fn); if (h < 0.03) { _p.addScaledVector(fn, 0.03 - h); moved = true; } }
    if (moved) { _p.toArray(P, k); const O = this.o; for (let i = 0; i < 3; i++) O[k + i] += (P[k + i] - O[k + i]) * 0.25; }
  }

  /** Bat wings: the cloth runs from the arms down to the hips. Drawn over the simulation rather than fighting it. */
  private spread(r: Rider, chest: Matrix4, A: Float32Array, t: number) {
    const w = this.wing * this.wing * (3 - 2 * this.wing), j = r.joint, back = V(0, 0, -1).transformDirection(chest), hem = V(0, 0.02, -0.21).applyMatrix4(r.bones[B.pelvis].matrixWorld), top = V(0, 0.22, -0.16).applyMatrix4(chest), a = V(), b = V();
    for (let c = 0; c < COLS; c++) {
      const u = (c / (COLS - 1)) * 2 - 1, e = Math.abs(u), L = u > 0, sh = j[L ? B.armL : B.armR], el = j[L ? B.foreL : B.foreR], ha = j[L ? B.handL : B.handR];
      if (e < 0.33) a.copy(top).lerp(sh, e / 0.33); else if (e < 0.66) a.copy(sh).lerp(el, (e - 0.33) / 0.33); else a.copy(el).lerp(ha, (e - 0.66) / 0.34); a.addScaledVector(back, 0.085 - 0.045 * e);
      b.copy(ha).addScaledVector(V(0, -1, 0).transformDirection(chest), 0.50); b.lerpVectors(hem, b, e ** 0.85); // tips hang straight below the hands
      const scallop = 0.16 * Math.sin(((c % 3) / 3) * Math.PI);
      for (let i = 0; i < ROWS; i++) { const q = (i / (ROWS - 1)) * (1 - scallop), k = (i * COLS + c) * 3, g = (noise3(c * 0.5 + t * 2, i * 0.4 - t * 5, 3.1) - 0.5) * 0.10 * q; _p.lerpVectors(a, b, q).addScaledVector(back, Math.sin(Math.PI * q) * 0.11 + g); A[k] += (_p.x - A[k]) * w; A[k + 1] += (_p.y - A[k + 1]) * w; A[k + 2] += (_p.z - A[k + 2]) * w; }
    }
  }
  private write(r: Rider, chest: Matrix4, t: number) {
    const pos = this.geo.getAttribute('position') as BufferAttribute, A = pos.array as Float32Array; A.set(this.p); if (this.wing > 0.01) this.spread(r, chest, A, t);
    for (let v = 0; v < CR; v++) for (let c = 0; c < CS; c++) { // collar
      const u = (c / (CS - 1)) * 2 - 1, a = u * 1.98, k = v / (CR - 1), au = Math.abs(u), tip = Math.exp(-(((au - 0.80) / 0.20) ** 2)), end = 1 - 0.80 * sat((au - 0.84) / 0.16) ** 1.5;
      const r0 = lerp(0.108, 0.196 + 0.022 * tip, k ** 0.75), h = 0.232 + k * (0.120 + 0.075 * tip) * end - 0.035 * (1 - k) * sat((au - 0.6) / 0.4);
      _d.set(Math.sin(a) * r0 * 1.02, h, -Math.cos(a) * r0 * 0.96 - 0.012).applyMatrix4(chest); _d.toArray(A, (N + v * CS + c) * 3);
    }
    pos.needsUpdate = true; this.geo.computeVertexNormals();
  }
}
