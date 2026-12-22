/** Chase camera: behind the direction of travel, tilting with the ground, holding still for quarter-pipe airs. */
import { PerspectiveCamera, Vector3 } from 'three';
import { TAU, UP, V, clamp, damp, lerp, noise3, sat, smooth, wrapPi } from '../core/math';
import type { Sim } from '../game/sim';
import { isWalk } from '../game/tricks';
import { newHit } from '../world/collide';

const _d = V(), _p = V(), _i = V(), _t = V();

export class Chase {
  readonly cam = new PerspectiveCamera(62, 1, 0.12, 1400);
  yaw = 0; private el = 0.3; private dist = 5; private free = 5; private look = V(); private t = 0; private shake = 0; private fov = 62; private snap = true; private hit = newHit(); private spd = 0; private y = 0; private swing = 0; private side = 1; private was = ''; private aim = 0.26;
  cut() { this.snap = true; }
  kick(v: number) { this.shake = Math.min(1, this.shake + v); }

  /** Which side of the rider has more room for the camera? -1 is their left. */
  private openSide(s: Sim, fwd: Vector3, ang: number) {
    const room = [-1, 1].map((k) => { const a = Math.atan2(fwd.x, fwd.z) + k * ang; _p.copy(s.pos).addScaledVector(UP, 0.45); _d.set(-Math.sin(a), 0.03, -Math.cos(a)); return s.col.ray(_p, _d, 5, this.hit) ? this.hit.t : 5; });
    return room[0] >= Math.min(4.6, room[1]) ? -1 : 1;
  }
  /** Slide the picture sideways so the rider clears the menu. */
  frameRight(on: boolean, w: number, h: number) { if (on && w / h > 1.2) this.cam.setViewOffset(w, h, -w * 0.225, 0, w, h); else this.cam.clearViewOffset(); }

  /** Standing in front of somebody: aim at `c` from `yaw` round and `el` up. The picture shifts so that they clear a panel on the left, or below on a tall screen. */
  pose(c: Vector3, yaw: number, el: number, dist: number, fov: number, dt: number, w: number, h: number) {
    if (this.snap) { this.yaw = yaw; this.el = el; this.dist = dist; this.fov = fov; this.look.copy(c); } const k = (r: number) => 1 - Math.exp(-r * dt);
    this.yaw += wrapPi(yaw - this.yaw) * k(7); this.el += (el - this.el) * k(6); this.dist += (dist - this.dist) * k(6); this.fov += (fov - this.fov) * k(6); this.look.lerp(c, k(9)); this.snap = false;
    const cam = this.cam, tall = w / h < 0.8, ce = Math.cos(this.el), d = this.dist * (tall ? 1.85 : Math.max(1, 1.45 / (w / h))); cam.position.set(this.look.x + Math.sin(this.yaw) * ce * d, this.look.y + Math.sin(this.el) * d, this.look.z + Math.cos(this.yaw) * ce * d); cam.up.copy(UP); cam.lookAt(this.look); cam.fov = this.fov;
    if (tall) cam.setViewOffset(w, h, 0, h * 0.27, w, h); else cam.setViewOffset(w, h, -w * 0.19, 0, w, h);
  }

  update(s: Sim, c: Vector3, fwd: Vector3, dt: number, mode: 'play' | 'title') {
    this.t += dt; this.spd = damp(this.spd, Math.abs(s.speed), 4, dt); const v = this.spd;
    let yaw = this.yaw, rate = 5, el = 0.27, dist = 3.95 + Math.min(1.1, v * 0.045), lift = 0.40, fov = 60 + Math.min(12, v * 0.48), off = 0;
    const id = s.trick?.def.id, walk = isWalk(id), wheel = s.bal?.kind === 'wheelie' && !s.bal.end;
    const angled = walk ? 'walk' : s.mode === 'grind' ? 'grind' : ''; if (angled && angled !== this.was) this.side = this.openSide(s, fwd, angled === 'walk' ? 0.85 : 0.5); this.was = angled;
    if (s.mode === 'ground' || s.mode === 'grind') {
      const k = s.speed < -0.3 ? -1 : 1, h = Math.hypot(fwd.x, fwd.z); if (h > 0.32) yaw = Math.atan2(fwd.x * k, fwd.z * k);
      rate = lerp(2.2, 6.2, sat(v / 14)); el = 0.27 - Math.asin(clamp(fwd.y * k, -1, 1)) * (fwd.y * k > 0 ? 0.62 : 0.90); el = clamp(el, -0.42, 1.0);
      if (wheel) { el -= 0.07; dist -= 0.25; }
      if (walk) { off = this.side * (id === 'moonwalk' ? 1.0 : 0.8); el = 0.10; dist = id === 'vampwalk' ? 5.6 : 3.9; lift = id === 'vampwalk' ? 0.42 : 0.12; rate = 2.0; fov = 52; }
      if (s.mode === 'grind') { off = this.side * 0.42; dist += 0.3; }
    } else if (s.mode === 'air') {
      const h = Math.hypot(s.vel.x, s.vel.z); if (h > 2.5) yaw = Math.atan2(s.vel.x, s.vel.z); rate = 3.4;
      el = 0.30 - Math.atan2(s.vel.y, Math.max(4, h)) * 0.42; dist += Math.min(1.6, s.air.t * 0.9); el = clamp(el, 0.02, 0.95);
    } else if (s.mode === 'vert' && s.vert) {
      // Watch the air from inside the bowl, then swing round to follow the way out.
      const vt = s.vert, k = vt.t / vt.T; vt.rail.inwardAt(clamp(vt.s, 0, vt.rail.total), _i); vt.rail.tan(clamp(vt.s, 0, vt.rail.total), _t);
      if (k < 0.5) { yaw = Math.atan2(-_i.x + _t.x * vt.vs * 0.05, -_i.z + _t.z * vt.vs * 0.05); rate = 3.5; } else { _d.copy(_i).multiplyScalar(0.8).addScaledVector(_t, vt.vs * 0.18); yaw = Math.atan2(_d.x, _d.z); rate = 1.1 + 2.6 * smooth(0.6, 1, k); }
      el = lerp(-0.02, 0.36, sat(vt.h / 3.2)); dist = 6.4; lift = 0.2;
    } else if (s.mode === 'bail') { rate = 0; el = 0.34; dist = 5.6; fov = 56; lift = 0; }
    if (mode === 'title') { yaw = Math.atan2(fwd.x, fwd.z) + 1.75 + 0.75 * Math.sin(this.t * 0.16); rate = 3; el = 0.06; dist = 4.5; fov = 44; lift = 0.05; off = 0; }

    if (this.snap) { this.yaw = yaw; this.el = el; this.free = this.dist = dist; this.look.copy(c); this.fov = fov; this.y = c.y; this.swing = off; }
    this.yaw += wrapPi(yaw - this.yaw) * (1 - Math.exp(-rate * dt)); if (Math.abs(this.yaw) > TAU) this.yaw = wrapPi(this.yaw);
    this.swing = damp(this.swing, off, 2.4, dt); this.el = damp(this.el, el, s.mode === 'vert' ? 4 : 5, dt); this.free = damp(this.free, dist, 3, dt); this.fov = damp(this.fov, fov + (s.boosting ? 7 : 0), 4, dt);
    const airy = s.mode === 'air' || s.mode === 'vert'; this.y = damp(this.y, c.y, airy ? 10 : 15, dt); if (Math.abs(this.y - c.y) > 1.6) this.y = c.y + Math.sign(this.y - c.y) * 1.6;
    this.look.set(c.x, this.y, c.z);

    const a = this.yaw + this.swing, ce = Math.cos(this.el), se = Math.sin(this.el); _d.set(-Math.sin(a) * ce, se, -Math.cos(a) * ce);
    // Keep walls from getting between the camera and the rider: pull in at once, ease back out.
    let room = this.free; _p.copy(this.look); _p.y += 0.25; if (s.col.ray(_p, _d, this.free + 0.45, this.hit)) room = Math.max(1.1, this.hit.t - 0.45);
    this.dist = this.snap || room < this.dist ? Math.min(room, this.snap ? room : damp(this.dist, room, 30, dt)) : damp(this.dist, room, 3.2, dt);
    const cam = this.cam; cam.position.copy(_p).addScaledVector(_d, this.dist); cam.position.y += lift;
    _i.set(0, -1, 0); _t.copy(cam.position); _t.y += 0.9; if (s.col.ray(_t, _i, 1.5, this.hit)) cam.position.y = Math.max(cam.position.y, this.hit.p.y + 0.42);

    // Look a little ahead of the rider so there is ground to aim at.
    _t.copy(this.look).addScaledVector(_d, -1.4); this.aim = damp(this.aim, mode === 'title' ? (id === 'vampwalk' ? 0.10 : 0.02) : id === 'vampwalk' ? 0.42 : walk ? -0.20 : 0.26, 3, dt); _t.y += this.aim; cam.up.copy(UP); cam.lookAt(_t);
    this.shake = Math.max(0, this.shake - dt * 1.9); const q = this.shake * this.shake, rough = airy || s.mode === 'bail' ? 0 : 0.0011 * smooth(10, 26, v);
    if (q + rough > 1e-5) { const n = (i: number) => noise3(this.t * 21, i * 7.7, 1.3) - 0.5; cam.rotateX(n(1) * (q * 0.075 + rough)); cam.rotateY(n(2) * (q * 0.055 + rough)); cam.rotateZ(n(3) * (q * 0.10 + rough)); }
    if (cam.aspect < 1) this.fov = Math.min(80, this.fov); cam.fov = cam.aspect < 1 ? this.fov * 1.18 : this.fov; cam.updateProjectionMatrix(); this.snap = false;
  }
}
