/** Bails: the rider and the bike become loose points and sticks that bounce off the level. */
import { Matrix4, Vector3 } from 'three';
import { V } from '../core/math';
import { newHit, type Collider } from '../world/collide';
import type { Geo } from './bike';
import { B } from './kit';
import type { Rider } from './rider';

const H = 1 / 120, _d = V(), _x = V(), _y = V(), _z = V(), _q = V(), _down = V(0, -1, 0);

class Body {
  p: Vector3[] = []; o: Vector3[] = []; r: number[] = []; links: [number, number, number, boolean][] = [];
  hit = newHit(); knock = 0;
  add(p: Vector3, v: Vector3, r: number) { this.p.push(p.clone()); this.o.push(p.clone().addScaledVector(v, -H)); this.r.push(r); return this.p.length - 1; }
  /** Fixed length, or a minimum one when `min` is set. */
  link(a: number, b: number, len = this.p[a].distanceTo(this.p[b]), min = false) { this.links.push([a, b, len, min]); }
  step(col: Collider, bounce: number, grip: number) {
    this.p.forEach((p, i) => {
      const o = this.o[i]; _d.subVectors(p, o).multiplyScalar(0.999); _d.y -= 16.5 * H * H; o.copy(p); p.add(_d);
      const l = _d.length(), r = this.r[i];
      if (l > 1e-5 && col.ray(o, _d.divideScalar(l), l + r, this.hit) && this.hit.g.dot(_d) < 0) this.contact(i, r, l, bounce, grip);
      else if (col.ray(_q.copy(p).setY(p.y + 0.5), _down, 0.5 + r, this.hit)) this.contact(i, r, l, bounce, grip);
    });
    for (let it = 0; it < 7; it++) for (const [a, b, len, min] of this.links) {
      const A = this.p[a], C = this.p[b]; _d.subVectors(C, A); const d = _d.length() || 1e-6; if (min && d >= len) continue;
      _d.multiplyScalar(((d - len) / d) * 0.5); A.add(_d); C.sub(_d);
    }
  }
  private contact(i: number, r: number, l: number, bounce: number, grip: number) {
    const p = this.p[i], o = this.o[i], h = this.hit, n = h.g, pen = r - (_q.subVectors(p, h.p).dot(n)); if (pen <= 0) return;
    _x.subVectors(p, o); const vn = _x.dot(n); p.addScaledVector(n, pen);
    if (vn < 0) this.knock = Math.max(this.knock, -vn / H);
    _x.addScaledVector(n, -vn).multiplyScalar(1 - grip); if (vn < 0) _x.addScaledVector(n, -vn * bounce);
    o.copy(p).sub(_x); void l;
  }
}

export class Ragdoll {
  private man!: Body; private bike!: Body; private acc = 0; active = false;
  /** Where the wheels' axles are on the bike that went down, for putting it back together. */
  private rear = V(); private front = V();
  start(rider: Rider, g: Geo, bike: Matrix4, vel: Vector3, spin: Vector3) {
    this.active = true; this.acc = 0; const j = rider.joint, m = new Body(), c = j[B.pelvis], v = (p: Vector3, k = 1) => _d.subVectors(p, c).cross(spin).multiplyScalar(-1).add(vel).multiplyScalar(k).clone();
    const add = (i: number, r: number) => m.add(j[i], v(j[i]), r), top = j[B.head].clone().addScaledVector(V(0, 1, 0).transformDirection(rider.bones[B.head].matrixWorld), 0.13);
    // 0 pelvis 1 neck 2 head 3,4 shoulders 5,6 elbows 7,8 hands 9,10 hips 11,12 knees 13,14 ankles
    add(B.pelvis, 0.14); add(B.neck, 0.11); m.add(top, v(top), 0.16); for (const i of [B.armL, B.armR]) add(i, 0.09); for (const i of [B.foreL, B.foreR]) add(i, 0.06); for (const i of [B.handL, B.handR]) add(i, 0.05); for (const i of [B.thighL, B.thighR]) add(i, 0.11); for (const i of [B.shinL, B.shinR]) add(i, 0.07); for (const i of [B.footL, B.footR]) add(i, 0.09);
    for (const [a, b, l] of [[3, 5, 0.285], [4, 6, 0.285], [5, 7, 0.255], [6, 8, 0.255], [9, 11, 0.43], [10, 12, 0.43], [11, 13, 0.415], [12, 14, 0.415], [0, 9, 0.103], [0, 10, 0.103], [9, 10, 0.196], [3, 4, 0.37], [1, 3, 0.195], [1, 4, 0.195], [0, 1, 0.54], [3, 9, 0.52], [4, 10, 0.52], [3, 10, 0.595], [4, 9, 0.595], [1, 2, 0.21], [2, 3, 0.36], [2, 4, 0.36]]) m.link(a, b, l);
    for (const [a, b, l] of [[7, 3, 0.26], [8, 4, 0.26], [13, 9, 0.36], [14, 10, 0.36], [11, 12, 0.16], [13, 14, 0.18], [2, 0, 0.62], [11, 1, 0.42], [12, 1, 0.42], [7, 0, 0.2], [8, 0, 0.2]]) m.link(a, b, l, true);
    this.man = m;
    const b = new Body(), bv = vel.clone().multiplyScalar(0.72), sp = V(spin.x * -0.6, spin.y + 2.5, spin.z + 3.5), pt = (x: number, y: number, z: number, r: number) => { const p = V(x, y, z).applyMatrix4(bike); b.add(p, _d.subVectors(p, c).cross(sp).multiplyScalar(-1).add(bv).clone(), r); };
    this.rear.copy(g.REAR); this.front.copy(g.FRONT); pt(0, g.REAR.y, g.REAR.z, g.rr - 0.03); pt(0, g.FRONT.y, g.FRONT.z, g.rf - 0.03); for (const s of [1, -1]) pt(s * (g.GRIP.x + 0.025), g.GRIP.y, g.GRIP.z, 0.03); pt(0, 0.86, -0.42, 0.05);
    for (let i = 0; i < 5; i++) for (let k = i + 1; k < 5; k++) b.link(i, k); this.bike = b;
  }
  /** Advance, then pose the rider and write the bike's matrix. Returns how hard anything just hit. */
  update(col: Collider, dt: number, rider: Rider, bikeM: Matrix4) {
    this.acc = Math.min(this.acc + dt, 0.05); this.man.knock = this.bike.knock = 0;
    while (this.acc >= H) { this.acc -= H; this.man.step(col, 0.18, 0.07); this.bike.step(col, 0.34, 0.035); }
    const p = this.man.p, X = V().subVectors(p[3], p[4]).normalize(), HX = V().subVectors(p[9], p[10]).normalize(), Y = V().subVectors(p[1], p[0]).normalize(), Zc = V().crossVectors(X, Y).normalize(), Zp = V().crossVectors(HX, Y).normalize();
    const s1 = V().copy(p[0]).addScaledVector(Y, 0.12), s2 = V().copy(p[0]).addScaledVector(Y, 0.28), hy = V().subVectors(p[2], p[1]).normalize();
    rider.set(B.pelvis, p[0], Y, Zp); rider.set(B.spine, s1, Y, _z.addVectors(Zp, Zc)); rider.set(B.chest, s2, Y, Zc); rider.set(B.neck, p[1], hy, Zc); rider.set(B.head, _x.copy(p[1]).addScaledVector(hy, 0.08).clone(), hy, Zc);
    for (const s of [0, 1]) {
      const L = !s, sh = p[3 + s], el = p[5 + s], ha = p[7 + s], hi = p[9 + s], kn = p[11 + s], an = p[13 + s];
      const bend = V().subVectors(V().addVectors(sh, ha).multiplyScalar(0.5), el); if (bend.lengthSq() < 1e-4) bend.copy(Zc); rider.limb(L ? B.armL : B.armR, sh, el, bend); rider.limb(L ? B.foreL : B.foreR, el, ha, bend);
      rider.set(L ? B.handL : B.handR, ha, _y.subVectors(el, ha), bend); rider.curl(L, 0.45);
      const kb = V().subVectors(kn, V().addVectors(hi, an).multiplyScalar(0.5)); if (kb.lengthSq() < 1e-4) kb.copy(Zp); rider.limb(L ? B.thighL : B.thighR, hi, kn, kb); rider.limb(L ? B.shinL : B.shinR, kn, an, kb); rider.set(L ? B.footL : B.footR, an, _y.subVectors(kn, an), kb);
    }
    // Bars say which way is left. The line between the axles slopes when the wheels differ in size.
    const q = this.bike.p, d = V().subVectors(q[1], q[0]).normalize(), x = V().subVectors(q[2], q[3]); x.addScaledVector(d, -x.dot(d)).normalize(); const u = V().crossVectors(d, x).normalize(), a = Math.atan2(this.front.y - this.rear.y, this.front.z - this.rear.z);
    const z = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, -Math.sin(a)), y = u.multiplyScalar(Math.cos(a)).addScaledVector(d, Math.sin(a)); bikeM.makeBasis(x, y, z).setPosition(V().addVectors(q[0], q[1]).multiplyScalar(0.5).addScaledVector(y, -(this.rear.y + this.front.y) / 2));
    return Math.max(this.man.knock, this.bike.knock);
  }
  get pelvis() { return this.man.p[0]; }
}
