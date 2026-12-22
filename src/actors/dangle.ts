/** Hair, scarves, tails and ears: short chains of points that trail behind the body and pull extra bones along. */
import { Matrix4, Quaternion, Vector3, type Bone } from 'three';
import { V, noise3 } from '../core/math';
import { TORSO } from './cape';
import type { Chain } from './kit';

const H = 1 / 120, _a = V(), _d = V(), _t = V(), _l = V(), _w = V(), _q = new Quaternion(), _p = new Quaternion(), _s = V(), _m = new Matrix4();

export class Dangle {
  private pts: Vector3[][] = []; private old: Vector3[][] = []; private last = V(); private wind = V(); private acc = 0; private fresh = true; private inv = TORSO.map(() => new Matrix4());
  chains: Chain[] = [];
  set(chains: Chain[]) { this.chains = chains; this.pts = chains.map((c) => Array.from({ length: c.n + 1 }, () => V())); this.old = chains.map((c) => Array.from({ length: c.n + 1 }, () => V())); this.fresh = true; }
  reset() { this.fresh = true; }

  /** `bind` holds the rest position of every body bone. */
  step(bones: Bone[], joint: Vector3[], bind: Vector3[], dt: number, breeze: Vector3, t: number) {
    if (!this.chains.length) return; const now = joint[2], far = now.distanceToSquared(this.last) > 9;
    if (this.fresh || far) { this.fresh = false; this.last.copy(now); this.chains.forEach((c, k) => { const m = bones[c.par].matrixWorld; for (let i = 0; i <= c.n; i++) { this.pts[k][i].copy(c.p).addScaledVector(c.d, i * c.len).sub(bind[c.par]).applyMatrix4(m); this.old[k][i].copy(this.pts[k][i]); } }); }
    // Everything rides along with the body; what is left of the motion is wind.
    _d.subVectors(now, this.last); this.last.copy(now); for (const s of [this.pts, this.old]) for (const c of s) for (const p of c) p.add(_d);
    _d.multiplyScalar(-1 / Math.max(dt, 1 / 240)).add(breeze); if (_d.length() > 24) _d.setLength(24); this.wind.lerp(_d, 1 - Math.exp(-12 * dt)); TORSO.forEach((e, i) => this.inv[i].copy(bones[e[0]].matrixWorld).invert());
    this.acc = Math.min(this.acc + dt, 0.05); const W = this.wind, wv = W.length();
    while (this.acc >= H) {
      this.acc -= H;
      this.chains.forEach((c, k) => {
        const P = this.pts[k], O = this.old[k], m = bones[c.par].matrixWorld; P[0].copy(c.p).sub(bind[c.par]).applyMatrix4(m); O[0].copy(P[0]); _t.copy(c.d).transformDirection(m);
        for (let i = 1; i <= c.n; i++) {
          const p = P[i], o = O[i], g = (noise3(k * 3.1 + t * 2.1, i * 0.7 - t * 6, 2.2) - 0.5) * wv * 1.6; _w.subVectors(p, o); o.copy(p); const dr = 1.5;
          p.addScaledVector(_w, 0.985); p.x += ((W.x - _w.x / H) * dr + g) * H * H; p.y += ((W.y - _w.y / H) * dr - 9.8 * (1 - c.stiff * 0.7) + g * 0.5) * H * H; p.z += ((W.z - _w.z / H) * dr - g * 0.6) * H * H;
          _a.copy(P[i - 1]).addScaledVector(_t, c.len); p.lerp(_a, c.stiff * 0.12); // back towards the way it was cut
        }
        for (let it = 0; it < 3; it++) for (let i = 1; i <= c.n; i++) { _d.subVectors(P[i], P[i - 1]); const l = _d.length() || 1e-6, f = (l - c.len) / l; if (i > 1) { P[i - 1].addScaledVector(_d, f * 0.35); P[i].addScaledVector(_d, -f * 0.65); } else P[i].addScaledVector(_d, -f); }
        if (c.par === 4 || c.par === 3 || c.par === 2) for (let i = 1; i <= c.n; i++) for (let j = 0; j < TORSO.length; j++) { // stay outside the shoulders and back
          const [bn, y0, y1, rx, rz] = TORSO[j]; _l.copy(P[i]).applyMatrix4(this.inv[j]); if (_l.y < y0 || _l.y > y1) continue; const X = rx + c.r * 0.6, Z = rz + c.r * 0.6, q = Math.hypot(_l.x / X, _l.z / Z); if (q >= 1 || q < 1e-3) continue; _l.x /= q; _l.z /= q; P[i].copy(_l).applyMatrix4(bones[bn].matrixWorld);
        }
      });
    }
    this.chains.forEach((c, k) => { // bones start at a point and look down to the next one, twisting with the body
      const P = this.pts[k]; _q.setFromRotationMatrix(_m.extractRotation(bones[c.par].matrixWorld));
      for (let i = 0; i < c.n; i++) { _t.copy(c.d).applyQuaternion(_q); _d.subVectors(P[i + 1], P[i]).normalize(); _p.setFromUnitVectors(_t, _d); _q.premultiply(_p); bones[c.first + i].matrixWorld.compose(P[i], _q, _s.set(1, 1, 1)); }
    });
  }
}
