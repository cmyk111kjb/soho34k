import { Vector3 } from 'three';
import { V, clamp } from '../core/math';
import { pathLen } from './geo';

export interface RailOpts {
  /** Ramp lip. Vert air follows these. */
  coping?: boolean;
  closed?: boolean;
  metal?: boolean;
  /** Horizontal unit vectors pointing into the ramp, one per point (copings only). */
  inward?: Vector3[];
}

const _d = V(), _e = V();

/** A grindable polyline. */
export class Rail {
  readonly cum: number[];
  readonly total: number;
  readonly min = V(Infinity, Infinity, Infinity);
  readonly max = V(-Infinity, -Infinity, -Infinity);
  readonly name: string;
  readonly pts: Vector3[];
  readonly o: RailOpts;
  constructor(name: string, pts: Vector3[], o: RailOpts = {}) {
    this.name = name; this.pts = pts; this.o = o;
    if (o.closed && pts[0].distanceTo(pts[pts.length - 1]) > 1e-3) {
      pts.push(pts[0].clone());
      o.inward?.push(o.inward[0].clone());
    }
    this.cum = pathLen(pts);
    this.total = this.cum[this.cum.length - 1];
    for (const p of pts) { this.min.min(p); this.max.max(p); }
  }
  wrap(s: number) {
    if (!this.o.closed) return s;
    s %= this.total;
    return s < 0 ? s + this.total : s;
  }
  private seg(s: number) {
    const c = this.cum;
    let lo = 0, hi = c.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  at(s: number, out: Vector3) {
    s = clamp(this.wrap(s), 0, this.total);
    const i = this.seg(s), L = this.cum[i + 1] - this.cum[i];
    return out.copy(this.pts[i]).lerp(this.pts[i + 1], L > 0 ? (s - this.cum[i]) / L : 0);
  }
  /** Tangent, averaged across nearby joints so bends feel smooth. */
  tan(s: number, out: Vector3) {
    const e = 0.45;
    let a = s - e, b = s + e;
    if (!this.o.closed) { a = Math.max(0, a); b = Math.min(this.total, b); }
    this.at(a, _d); this.at(b, _e);
    return out.subVectors(_e, _d).normalize();
  }
  inwardAt(s: number, out: Vector3) {
    const I = this.o.inward!;
    s = clamp(this.wrap(s), 0, this.total);
    const i = this.seg(s), L = this.cum[i + 1] - this.cum[i];
    return out.copy(I[i]).lerp(I[i + 1], L > 0 ? (s - this.cum[i]) / L : 0).normalize();
  }
  /** Closest arc-length to p; squared distance goes in `res.d2`. */
  nearest(p: Vector3, res: { s: number; d2: number }, yScale = 1) {
    res.d2 = Infinity;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1];
      const dx = b.x - a.x, dy = (b.y - a.y) * yScale, dz = b.z - a.z;
      const px = p.x - a.x, py = (p.y - a.y) * yScale, pz = p.z - a.z;
      const L2 = dx * dx + dy * dy + dz * dz;
      const t = L2 > 0 ? clamp((px * dx + py * dy + pz * dz) / L2, 0, 1) : 0;
      const ex = px - dx * t, ey = py - dy * t, ez = pz - dz * t;
      const d2 = ex * ex + ey * ey + ez * ez;
      if (d2 < res.d2) { res.d2 = d2; res.s = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * t; }
    }
    return res;
  }
}
