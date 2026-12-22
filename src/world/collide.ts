/** Ray and sphere queries against the level's collision mesh. */
import { Box3, BufferAttribute, BufferGeometry, FrontSide, Ray, Sphere, Triangle, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { V } from '../core/math';
import type { Geo } from './geo';

export interface Hit {
  t: number;
  p: Vector3;
  /** Smoothed surface normal: what the bike rides on. */
  n: Vector3;
  /** True face normal. */
  g: Vector3;
  surf: number;
}
export const newHit = (): Hit => ({ t: 0, p: V(), n: V(0, 1, 0), g: V(0, 1, 0), surf: 0 });

const _ray = new Ray(), _a = V(), _b = V(), _c = V(), _bary = V(), _q = V(), _d = V(), _tn = V();
const _sphere = new Sphere();

export class Collider {
  readonly bvh: MeshBVH;
  private pos: Float32Array; private nor: Float32Array; private surf: Uint8Array; private idx: ArrayLike<number>;
  constructor(g: Geo) {
    this.pos = new Float32Array(g.cpos); this.nor = new Float32Array(g.cnor); this.surf = new Uint8Array(g.cpos.length / 3);
    g.csurf.forEach((s, t) => { for (let k = 0; k < 3; k++) this.surf[g.cidx[t * 3 + k]] = s; });
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.pos, 3)); geo.setIndex(new BufferAttribute(new Uint32Array(g.cidx), 1));
    this.bvh = new MeshBVH(geo); // reorders the index in place
    this.idx = geo.index!.array;
  }
  /** First front-facing surface along a unit direction. */
  ray(o: Vector3, d: Vector3, max: number, out: Hit): boolean {
    _ray.origin.copy(o); _ray.direction.copy(d);
    const h = this.bvh.raycastFirst(_ray, FrontSide, 0, max);
    if (!h) return false;
    const f = h.faceIndex! * 3, ia = this.idx[f], ib = this.idx[f + 1], ic = this.idx[f + 2];
    _a.fromArray(this.pos, ia * 3); _b.fromArray(this.pos, ib * 3); _c.fromArray(this.pos, ic * 3);
    out.t = h.distance; out.p.copy(h.point); out.surf = this.surf[ia];
    Triangle.getNormal(_a, _b, _c, out.g);
    if (Triangle.getBarycoord(h.point, _a, _b, _c, _bary)) {
      const N = this.nor;
      out.n.set(
        N[ia * 3] * _bary.x + N[ib * 3] * _bary.y + N[ic * 3] * _bary.z,
        N[ia * 3 + 1] * _bary.x + N[ib * 3 + 1] * _bary.y + N[ic * 3 + 1] * _bary.z,
        N[ia * 3 + 2] * _bary.x + N[ib * 3 + 2] * _bary.y + N[ic * 3 + 2] * _bary.z);
      if (out.n.lengthSq() < 0.25 || out.n.dot(out.g) < 0.3) out.n.copy(out.g); else out.n.normalize();
    } else out.n.copy(out.g);
    return true;
  }
  /** Closest front-facing surface to `c`, if any is nearer than `r`. */
  touch(c: Vector3, r: number, out: Hit): boolean {
    _sphere.center.copy(c); _sphere.radius = r; let best = r;
    this.bvh.shapecast({
      intersectsBounds: (b: Box3) => b.intersectsSphere(_sphere),
      intersectsTriangle: (t, i) => {
        t.closestPointToPoint(c, _q); const l = _d.subVectors(c, _q).length(); if (l >= best) return false;
        t.getNormal(_tn); if (_d.dot(_tn) <= 0) return false;
        best = l; out.t = l; out.p.copy(_q); out.g.copy(_tn); out.surf = this.surf[this.idx[i * 3]];
        const N = this.nor, [ia, ib, ic] = [this.idx[i * 3], this.idx[i * 3 + 1], this.idx[i * 3 + 2]];
        if (Triangle.getBarycoord(_q, t.a, t.b, t.c, _bary)) { out.n.set(0, 0, 0); for (const [k, w] of [[ia, _bary.x], [ib, _bary.y], [ic, _bary.z]]) { out.n.x += N[k * 3] * w; out.n.y += N[k * 3 + 1] * w; out.n.z += N[k * 3 + 2] * w; } if (out.n.lengthSq() < 0.25 || out.n.dot(_tn) < 0.3) out.n.copy(_tn); else out.n.normalize(); } else out.n.copy(_tn);
        return false;
      },
    });
    return best < r;
  }
  /**
   * Deepest contact between a sphere and anything that is not floor relative to `up`.
   * Writes the push-out direction to `n` and returns its depth, or 0. Contacts further than `low` below the centre are ignored.
   */
  push(c: Vector3, r: number, up: Vector3, n: Vector3, floorDot = 0.55, low = -Infinity): number {
    _sphere.center.copy(c); _sphere.radius = r;
    let depth = 0;
    this.bvh.shapecast({
      intersectsBounds: (b: Box3) => b.intersectsSphere(_sphere),
      intersectsTriangle: (t) => {
        t.getNormal(_tn);
        if (_tn.dot(up) > floorDot) return false;
        t.closestPointToPoint(c, _q);
        _d.subVectors(c, _q);
        const l = _d.length();
        if (l >= r || _d.dot(_tn) <= 0 || -_d.dot(up) < low) return false;
        if (l > 1e-5) _d.divideScalar(l); else _d.copy(_tn);
        if (_d.dot(up) > floorDot) return false;
        if (r - l > depth) { depth = r - l; n.copy(_d); }
        return false;
      },
    });
    return depth;
  }
}
