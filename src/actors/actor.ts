/** Turns simulation state into a posed bike, rider and cape. */
import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import { DEG, UP, V, clamp, damp, easeInOut, hump, lerp, sat, smooth, wrapPi } from '../core/math';
import type { Sim } from '../game/sim';
import { isWalk } from '../game/tricks';
import type { Sun } from '../world/light';
import { Bike } from './bike';
import { Cape, type Pill } from './cape';
import { dark, lum } from '../core/color';
import { BASE } from './kit';
import { ride as ownBike, type Ride } from './garage';
import { BikePrint } from './livery';
import { LABELS, dress, type Look } from './look';
import { actorMaterial, type Probe } from './mesh';
import { assemble } from './models';
import {
  CHEST, F, FOOT, H, HAND, HEAD, HIP, HIPE, N, SHRUG, STRIDE, TRICKS, WALK_Z, bikeMove, blend, grind as grindPose, newPose, noMove, ride, stoppie as stoppiePose, turnPose, wheelie as wheeliePose, wings, type Ctx, type Pose,
} from './poses';
import { Print } from './print';
import { Ragdoll } from './rag';
import { B, LEN, Rider, ik } from './rider';

const COM = V(0, 0.85, -0.1);
const _m = new Matrix4(), _m2 = new Matrix4(), _q = new Quaternion(), _e = V(), _x = V(), _y = V(), _z = V(), _t = V(), _u = V();
const rotAbout = (m: Matrix4, p: Vector3, axis: Vector3, a: number) => m.multiply(_m2.makeTranslation(p.x, p.y, p.z)).multiply(_m2.makeRotationAxis(axis, a)).multiply(_m2.makeTranslation(-p.x, -p.y, -p.z));
const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1), _q2 = new Quaternion();

interface Frame { x: Vector3; y: Vector3; z: Vector3 }
const frame = (): Frame => ({ x: V(), y: V(), z: V() });
/** Yaw, then pitch, then roll. */
function euler(P: Pose, o: number, f: Frame) {
  const cp = Math.cos(P[o]), sp = Math.sin(P[o]), cy = Math.cos(P[o + 1]), sy = Math.sin(P[o + 1]), cr = Math.cos(P[o + 2]), sr = Math.sin(P[o + 2]);
  f.x.set(cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr); f.y.set(-cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr); f.z.set(sy * cp, -sp, cy * cp);
}

export class Actor {
  readonly group = new Group(); readonly bike: Bike; readonly rider: Rider; readonly cape: Cape; readonly rag = new Ragdoll();
  /** Bike and rider in the world, before the bike's own tilt. */
  readonly root = new Matrix4();
  readonly bikeM = new Matrix4();
  /** Middle of the rider, for the camera. */
  readonly center = V();
  /** Contact points used for dust, sparks and shading. */
  readonly rearW = V(); readonly frontW = V(); readonly tail = V();
  onKnock: (v: number) => void = () => {};
  private q = new Quaternion(); private lean = 0; private pose = newPose(); private tgt = newPose(); private a = newPose(); private b = newPose();
  private sf = { x: 0, v: 0 }; private sr = { x: 0, v: 0 }; private dip = { x: 0, v: 0 };
  private wr = 0; private wf = 0; private wfv = 0; private t = 0; private gait = 0; private stand = 0; private grindW = 0; private side = 1; private on: unknown = null; private tilt = { x: 0, y: -0.31, roll: 0, yaw: 0, rear: 0, front: 0 }; private barTurn = 0; private lastPitch = 0; private snap = true; private wasMode = ''; private rest = 0;
  private fp = frame(); private fs = frame(); private fc = frame(); private fh = frame();
  private move = noMove();
  /** Matching the sim when it turns its frame round in one step. */
  private jolt = 0; private yawOn: '' | 'walk' | 'half' = ''; private slip = V(); private calm = 0; private back = 0;
  private print: Print; private decals = new BikePrint(); look!: Look; ride!: Ride;
  /** Lettering has to be loaded before the first look is painted: see `fonts()` in `print.ts`. */
  constructor(sun: Sun, probe: Probe, look = dress('vesper'), own = ownBike('stray'), size?: number) {
    this.print = new Print(size); this.bike = new Bike(actorMaterial(sun, probe, { atlas: this.decals.tex })); this.rider = new Rider(actorMaterial(sun, probe, { atlas: this.print.tex })); this.cape = new Cape(actorMaterial(sun, probe, { double: true, cloth: true, atlas: this.print.tex }));
    this.bike.root.matrixAutoUpdate = false; this.group.add(this.bike.root, this.rider.mesh, this.cape.mesh); this.wear(look); this.mount(own);
  }
  /** Get on another bike. */
  mount(r: Ride) { const { dims, make } = assemble(r); this.ride = { ...r }; this.decals.draw(r); this.bike.put(dims, make); this.snap = true; }
  /** Change into something else, on the spot. */
  wear(l: Look) {
    this.look = l; this.print.draw(l); this.rider.wear(l); const b = l.back, on = b.id === 'cape'; if (on && !this.cape.mesh.visible) this.cape.reset(); this.cape.mesh.visible = on;
    if (on) this.cape.dye(b.c, b.l ? LABELS[b.l].pal[2] : lum(b.c) < 0.12 ? 0xb01218 : dark(b.c, 0.55));
  }
  /** Forget all motion: used when respawning. */
  reset() { this.snap = true; this.rag.active = false; this.cape.reset(); this.rider.dangle.reset(); this.sf.x = this.sf.v = this.sr.x = this.sr.v = this.dip.x = this.dip.v = 0; }
  land(impact: number) { const k = clamp(impact, 0, 14); this.sf.v += k * 0.16; this.sr.v += k * 0.19; this.dip.v += k * 0.30; }

  update(s: Sim, pos: Vector3, n: Vector3, fwd: Vector3, dt: number) {
    this.t += dt; const { wb: WB, rr, rf, REAR, FRONT, give } = this.bike.g;
    if (s.mode === 'bail') { this.updateBail(s, dt); return; }
    if (this.rag.active) this.reset();
    const spd = s.speed, air = s.mode === 'air' || s.mode === 'vert', bal = s.bal, tr = s.trick, id = tr?.def.id ?? '';
    if (this.wasMode === 'bail') this.snap = true; this.wasMode = s.mode;
    const sg = spd < -0.3 ? -1 : 1, jolt = s.jolt - this.jolt; this.jolt = s.jolt; // rolling backwards, steering works the other way round
    if (this.snap) { this.slip.set(0, 0, 0); this.yawOn = ''; this.calm = 0; this.back = s.fakie ? 1 : 0; } else if (jolt) { this.q.multiply(_q2.setFromAxisAngle(AY, jolt)); if (Math.cos(jolt) < 0) this.lean = -this.lean; }

    // ---- root: the surface frame, leaned into turns
    _x.crossVectors(n, fwd).normalize(); _m.makeBasis(_x, n, _z.crossVectors(_x, n)); _q.setFromRotationMatrix(_m);
    if (this.snap) this.q.copy(_q); else this.q.slerp(_q, 1 - Math.exp(-(air ? 40 : 26) * dt));
    const walk = id === 'strut' || id === 'moonwalk', atop = id === 'vampwalk', turn = s.steer * lerp(3.0, 1.3, sat(Math.abs(spd) / 21)) * sat(Math.abs(spd) / 2.2);
    const wantLean = air ? s.air.rate * 0.045 : s.mode === 'grind' ? s.grind!.b * 0.50 : walk || atop ? 0 : clamp(Math.atan((spd * turn) / 15), -0.68, 0.68) * (1 + 0.25 * s.slide);
    // Stopped: lean on to the left foot.
    this.rest = damp(this.rest, s.mode === 'ground' && !bal && !tr && n.y > 0.94 ? 1 - smooth(0.5, 2.4, Math.abs(spd)) : 0, 9, dt); const rest = this.rest;
    this.lean = damp(this.lean, wantLean - 0.12 * rest, 11, dt);
    const w = tr ? (tr.def.dur ? tr.w : easeInOut(tr.w)) : 0, ph = tr?.def.dur ? sat(tr.t / tr.def.dur) : 0, side = tr?.side ?? 1, mv = Object.assign(this.move, noMove());
    if (tr) bikeMove(id, ph, w, side, this.t, mv);
    const M = this.root.makeRotationFromQuaternion(this.q).setPosition(_t.copy(pos).addScaledVector(n, s.lag).add(s.shift));
    if (Math.abs(s.swing) > 1e-3) M.multiply(_m2.makeRotationY(s.swing));
    // A walk or half cab has just been called off: the sim now counts from the new heading, so shift the picture over to match and ease it home.
    if (this.yawOn && !s.yaw) { const Y = s.settled, p = this.yawOn === 'walk' ? WALK_Z : -WB / 2; this.slip.set(-p * Math.sin(Y), 0, p * (Math.cos(Y) - 1)); if (this.yawOn === 'walk') { turnPose(this.pose, -Y, this.slip); this.calm = 1; } this.yawOn = ''; }
    if (s.yaw) this.yawOn = atop ? 'walk' : 'half'; this.slip.multiplyScalar(Math.exp(-6.5 * dt)); this.calm = Math.max(0, this.calm - dt / 0.45);
    M.multiply(_m2.makeTranslation(this.slip.x, 0, this.slip.z)); M.multiply(_m2.makeRotationZ(this.lean));
    if (s.yaw && !atop) rotAbout(M, REAR, AY, s.yaw);
    if (mv.flip) rotAbout(M, COM, id === 'cork' ? _u.set(1, 0.62 * side, 0.30 * side).normalize() : AX, -mv.flip);
    if (mv.spin) rotAbout(M, id === 's-spin' ? _u.set(0, 0, WB / 2) : _u.set(0, 0, -WB / 2), AY, mv.spin);

    // ---- grind stance
    if (s.grind) { const fresh = s.grind !== this.on; if (fresh) this.side = this.pickSide(s); this.aimTilt(s.grind.type.id, fresh && this.grindW < 0.1 ? 1 : 1 - Math.exp(-14 * dt)); } this.on = s.grind;
    this.grindW = damp(this.grindW, s.grind ? 1 : 0, s.grind ? 16 : 11, dt); const gw = this.grindW;

    // ---- suspension
    const base = air ? 0 : 0.022, acc = clamp((spd - this.lastPitch) / Math.max(dt, 1e-3), -20, 20); this.lastPitch = spd; const rough = air ? 0 : Math.sin(this.t * 61) * 0.0016 * sat(Math.abs(spd) / 12);
    const spring = (o: { x: number; v: number }, rest: number, k: number, c: number, lo: number, hi: number) => { const st = Math.min(dt, 1 / 30) / 2; for (let i = 0; i < 2; i++) { o.v += ((rest - o.x) * k - o.v * c) * st; o.x += o.v * st; if (o.x > hi) { o.x = hi; o.v = Math.min(0, o.v); } if (o.x < lo) { o.x = lo; o.v = Math.max(0, o.v); } } };
    spring(this.sf, base + s.crouch * 0.045 - (air ? 0 : acc * 0.0011) + rough, 380, 19, 0, 0.135); spring(this.sr, base + s.crouch * 0.055 + (air ? 0 : acc * 0.0011) - rough, 360, 18, 0, 0.12); spring(this.dip, 0, 150, 17, -0.05, 0.30);
    const sf = give[0] * (bal?.kind === 'wheelie' ? this.sf.x * (1 - bal.w) : this.sf.x), sr = give[1] * (bal?.kind === 'stoppie' ? this.sr.x * (1 - bal.w) : this.sr.x);

    // ---- the bike inside the root
    const L = _m.identity().clone(), bw = bal ? easeInOut(bal.w) : 0; let pitch = 0; if (s.yaw && atop) rotAbout(L, _u.set(0, 0, WALK_Z), AY, s.yaw);
    L.multiply(_m2.makeTranslation(0, mv.dy - (sf * 0.9 + sr) / 2, mv.dz));
    if (gw > 0.01) this.grindTilt(L, gw);
    if (mv.roll || mv.yaw) { rotAbout(L, COM, AY, mv.yaw); rotAbout(L, COM, AZ, mv.roll); }
    if (bal) {
      const a = clamp(bal.a, -1.1, 1.1);
      if (bal.kind === 'wheelie') { const up = atop ? w : 0; pitch = lerp(a < 0 ? lerp(41, 9, -a) : lerp(41, 73, a), a < 0 ? lerp(20, 6, -a) : lerp(20, 48, a), up) * DEG * bw; const extra = mv.pitch; pitch += extra; rotAbout(L, REAR, AX, -pitch); }
      else { pitch = -(a < 0 ? lerp(30, 7, -a) : lerp(30, 60, a)) * DEG * bw; rotAbout(L, FRONT, AX, -pitch); }
    } else if (mv.pitch) rotAbout(L, COM, AX, -mv.pitch);
    rotAbout(L, COM, AX, (sf * 0.9 - sr) / WB);
    // wheels and bars
    this.wr += (Math.abs(spd) + (air ? s.load * 9 : s.slide * 2)) * Math.sign(spd || 1) * dt / rr; const lifted = air || bal?.kind === 'wheelie';
    this.wfv = lifted ? damp(this.wfv, 0, 0.5, dt) : spd; this.wf += (this.wfv * dt) / rf;
    this.barTurn = damp(this.barTurn, air ? s.steer * 0.16 : s.steer * sg * lerp(0.60, 0.10, sat(Math.abs(spd) / 14)) - s.slide * Math.sign(s.steer) * 0.42, 12, dt);
    this.bike.pose(this.barTurn + mv.bars, mv.whip, sf, sr, this.wf, this.wr);

    // ---- the rider
    const stand = air || s.mode === 'grind' ? 0.85 : clamp(0.18 + 0.55 * smooth(5, 15, Math.abs(spd)) + (s.boosting ? 0.25 : 0) + this.dip.x * 2, 0, 1); this.stand = damp(this.stand, stand, 7, dt);
    if (walk) this.gait += (Math.abs(spd) * dt) / STRIDE; this.back = damp(this.back, s.fakie && !isWalk(id) ? 1 : 0, 9, dt);
    const c: Ctx = { m: L, pitch, ph, side, t: this.t, gait: this.gait, yaw: s.yaw, step: Math.floor(s.walk) % 2 ? -1 : 1, back: this.back, crouch: s.crouch, steer: s.steer * sg, stand: this.stand, bal: bal ? clamp(bal.a, -1, 1) : s.grind ? s.grind.b : 0 };
    const T = this.tgt; ride(T, c);
    if (rest > 0.01) { const f = FOOT; T[f] = lerp(T[f], 0.33, rest); T[f + 1] = lerp(T[f + 1], 0.14, rest); T[f + 2] = lerp(T[f + 2], 0.06, rest); T[f + F.toe] = 0.35 * rest; T[f + F.toe + 1] = 0; T[f + F.toe + 2] = 1; T[f + F.peg] *= 1 - rest; T[HIP] += 0.045 * rest; T[HIP + 1] -= 0.03 * rest; T[HIPE + 2] += 0.10 * rest; T[CHEST] -= 0.16 * rest; }
    if (bal && bw > 0) { (bal.kind === 'wheelie' ? wheeliePose : stoppiePose)(this.a, c); blend(T, T, this.a, bw); }
    if (gw > 0.02) { grindPose(this.a, c); blend(T, T, this.a, gw); }
    if (tr && w > 0) {
      const f = TRICKS[id]; if (f) { f(this.b, c); blend(T, T, this.b, w); if (walk || atop) T[HIP + 1] += (atop ? 0.20 : 0.16) * hump(tr.w); }
    }
    T[HIP + 1] -= this.dip.x * 0.8 + (sf + sr) * 0.3; T[CHEST] += this.dip.x * 1.1;
    const P = this.pose; if (this.snap) P.set(T); else {
      const k = 1 - Math.exp(-lerp(walk || atop ? 26 : tr ? 24 : 17, 11, this.calm) * dt);
      for (let i = 0; i < N; i++) P[i] += (i === HIPE + 1 || i === CHEST + 1 || i === HEAD + 1 ? wrapPi(T[i] - P[i]) : T[i] - P[i]) * k;
    }
    this.solve(P, L);
    this.bikeM.multiplyMatrices(M, L); this.place(M);

    // ---- cloth
    this.cape.wing = damp(this.cape.wing, tr ? wings(id, w, s.yaw) : 0, 12, dt);
    if (this.cape.mesh.visible) this.cape.step(this.rider, dt, this.pills(), pos, n, !air && s.mode !== 'grind', this.t); this.rider.swing(dt, this.cape.breeze, this.t);
    this.snap = false;
    this.rearW.set(0, 0, REAR.z).applyMatrix4(M); this.frontW.set(0, 0.0, FRONT.z).applyMatrix4(M); if (bal?.kind === 'wheelie') this.frontW.set(0, FRONT.y, FRONT.z).applyMatrix4(this.bikeM); this.tail.set(0, 0.84, -0.46).applyMatrix4(this.bikeM);
    this.center.set(0, 0.95, -0.1).applyMatrix4(M);
  }

  private pill: Pill[] = [{ a: V(), b: V(), r: 0.345 }, { a: V(), b: V(), r: 0.135 }];
  /** Parts of the bike the cape must not pass through: back wheel and seat. */
  private pills() { const [w, seat] = this.pill, { REAR, rr } = this.bike.g; w.r = rr + 0.015; w.a.set(0.03, REAR.y, REAR.z).applyMatrix4(this.bikeM); w.b.set(-0.03, REAR.y, REAR.z).applyMatrix4(this.bikeM); seat.a.set(0, 0.82, -0.44).applyMatrix4(this.bikeM); seat.b.set(0, 0.79, 0.05).applyMatrix4(this.bikeM); return this.pill; }
  private pickSide(s: Sim) { // which side of the rail the wheels hang on
    const gr = s.grind!; if (gr.rail.o.coping) { gr.rail.inwardAt(gr.s, _t); return Math.sign(_t.dot(_x.set(1, 0, 0).applyQuaternion(this.q))) || 1; }
    return Math.sign(gr.snap.dot(_x.set(1, 0, 0).applyQuaternion(this.q))) || 1;
  }
  /** Each grind is a different way of hanging the bike on the rail; ease between them when it changes. */
  private aimTilt(id: string, k: number) {
    const s = this.side, o = { x: s * 0.13, y: -0.31, roll: 0, yaw: 0, rear: 0, front: 0 };
    if (id === 'g-peg') o.roll = -s * 0.05; else if (id === 'g-tooth') o.front = 0.44; else if (id === 'g-ice') o.rear = -0.52;
    else if (id === 'g-smith') { o.x = s * 0.10; o.yaw = s * 0.22; o.rear = 0.20; o.roll = -s * 0.10; } else if (id === 'g-feeble') { o.x = -s * 0.10; o.yaw = -s * 0.26; o.rear = 0.12; o.roll = s * 0.16; } else { o.x = 0; o.y = -0.30; o.yaw = s * 1.32; }
    for (const q of Object.keys(o) as (keyof typeof o)[]) this.tilt[q] += (o[q] - this.tilt[q]) * k;
  }
  private grindTilt(L: Matrix4, w: number) {
    const o = this.tilt, { REAR, FRONT } = this.bike.g; L.multiply(_m2.makeTranslation(o.x * w, o.y * w, 0)); rotAbout(L, COM, AY, o.yaw * w); rotAbout(L, REAR, AX, o.rear * w); rotAbout(L, FRONT, AX, o.front * w); L.multiply(_m2.makeRotationZ(o.roll * w));
  }

  // ------------------------------------------------------------------------------------------ body solve, in root space
  private sh = [V(), V()]; private wrist = [V(), V()]; private hd = [V(), V()]; private th = [V(), V()]; private hipJ = [V(), V()]; private ank = [V(), V()]; private toe = [V(), V()]; private footUp = [V(), V()];
  private jp = V(); private js = V(); private jc = V(); private jn = V(); private jh = V();
  private gripAt(i: number, L: Matrix4, out: Vector3) { return this.bike.grip(i ? -1 : 1, out).applyMatrix4(L); }
  private torso(P: Pose) {
    const { fp, fs, fc, fh } = this; euler(P, HIPE, fp); euler(P, CHEST, fc); euler(P, HEAD, fh);
    fs.y.addVectors(fp.y, fc.y).normalize(); fs.z.addVectors(fp.z, fc.z); fs.z.addScaledVector(fs.y, -fs.z.dot(fs.y)).normalize();
    this.jp.set(P[HIP], P[HIP + 1], P[HIP + 2]); this.js.copy(this.jp).addScaledVector(fp.y, 0.12); this.jc.copy(this.js).addScaledVector(fs.y, 0.16); this.jn.copy(this.jc).addScaledVector(fc.y, 0.26).addScaledVector(fc.z, -0.005);
    this.jh.copy(this.jn).addScaledVector(_t.addVectors(fc.y, fh.y).normalize(), 0.08);
    for (const i of [0, 1]) { const s = i ? -1 : 1; this.sh[i].copy(this.jc).addScaledVector(fc.y, 0.20 + P[SHRUG + i]).addScaledVector(fc.x, s * 0.185); this.hipJ[i].copy(this.jp).addScaledVector(fp.y, -0.03).addScaledVector(fp.x, s * 0.098); }
  }
  private solve(P: Pose, L: Matrix4) {
    const { AXIS, PEG } = this.bike.g, bx = _e.set(1, 0, 0).transformDirection(L).clone(), by = V(0, 1, 0).transformDirection(L), bz = V(0, 0, 1).transformDirection(L);
    this.torso(P);
    for (let it = 0; it < 4; it++) {
      const push = V(); let cnt = 0;
      for (const i of [0, 1]) {
        const o = HAND + i * 14, g = P[o + H.grip], free = _t.fromArray(P as unknown as number[], o).clone(), dir = V().fromArray(P as unknown as number[], o + H.dir).normalize(), thumb = V().fromArray(P as unknown as number[], o + H.thumb); let k = 0;
        if (g > 0.02) {
          const same = this.gripAt(i, L, V()), G = g > 1 ? same.lerp(this.gripAt(1 - i, L, V()), sat(g - 1)) : same;
          // Reach over the bar: fingers point away from the shoulder, back of the hand up.
          const bar = _x.copy(bx).applyAxisAngle(_u.copy(AXIS).transformDirection(L), -this.barTurnNow()).normalize(), d = V().subVectors(G, this.sh[i]).normalize().addScaledVector(bz, 0.6); d.addScaledVector(bar, -d.dot(bar)).normalize();
          const back = V().crossVectors(bar, d).normalize(); if (back.dot(by) < 0) back.negate();
          const w = V().copy(G).addScaledVector(back, 0.036).addScaledVector(d, -0.052), t = V().crossVectors(back, d); if (!i) t.negate(); k = Math.min(1, g); const e = k * k * (3 - 2 * k);
          free.lerp(w, e); dir.lerp(d, e).normalize(); thumb.lerp(t, e);
          const need = _y.subVectors(free, this.sh[i]), dist = need.length(), max = (LEN.arm + LEN.fore) * 0.985; if (dist > max && k > 0.6) { push.addScaledVector(need, (dist - max) / dist); cnt++; }
        }
        this.wrist[i].copy(free); this.hd[i].copy(dir); this.th[i].copy(thumb);
      }
      for (const i of [0, 1]) {
        const o = FOOT + i * 10, k = P[o + F.peg], a = _t.fromArray(P as unknown as number[], o).clone(), toe = V().fromArray(P as unknown as number[], o + F.toe).normalize();
        if (k > 0.02) {
          const sg = i ? -1 : 1, G = this.bike.onFrame(_u.set(sg * PEG.x, PEG.y, PEG.z), V()).applyMatrix4(L), up = V().copy(by).lerp(UP, 0.45).normalize(), f = V().copy(bz).addScaledVector(up, -bz.dot(up)).normalize().addScaledVector(bx, sg * 0.16).normalize();
          const w = V().copy(G).addScaledVector(up, 0.097).addScaledVector(f, -0.055), e = k * k * (3 - 2 * k); a.lerp(w, e); toe.lerp(f, e).normalize();
          const need = _y.subVectors(a, this.hipJ[i]), dist = need.length(), max = (LEN.thigh + LEN.shin) * 0.985; if (dist > max && k > 0.6) { push.addScaledVector(need, (dist - max) / dist); cnt++; }
        }
        this.ank[i].copy(a); this.toe[i].copy(toe);
      }
      if (!cnt) break; push.divideScalar(cnt).multiplyScalar(0.9); P[HIP] += push.x; P[HIP + 1] += push.y; P[HIP + 2] += push.z; this.torso(P);
    }
    // ---- write bones
    const R = this.rider, { fp, fs, fc, fh } = this, mid = V(), end = V(), pole = V(), z = V();
    R.set(B.pelvis, this.jp, fp.y, fp.z); R.set(B.spine, this.js, fs.y, fs.z); R.set(B.chest, this.jc, fc.y, fc.z); R.set(B.neck, this.jn, _t.addVectors(fc.y, fh.y).normalize().clone(), _u.addVectors(fc.z, fh.z).clone()); R.set(B.head, this.jh, fh.y, fh.z);
    for (const i of [0, 1]) {
      const l = !i, sh = this.sh[i], o = HAND + i * 14;
      // Shoulders give a little toward a far hand.
      _t.subVectors(this.wrist[i], sh); const far = _t.length() - 0.48; if (far > 0) sh.addScaledVector(_t.normalize(), Math.min(0.045, far * 0.8));
      pole.fromArray(P as unknown as number[], o + H.pole); ik(sh, this.wrist[i], pole, LEN.arm, LEN.fore, mid, end);
      z.copy(pole).negate(); const bend = _t.addVectors(sh, end).multiplyScalar(0.5).sub(mid); if (bend.lengthSq() > 4e-4) z.copy(bend);
      R.limb(l ? B.armL : B.armR, sh, mid, z.clone()); R.limb(l ? B.foreL : B.foreR, mid, end, z.clone()); R.set(l ? B.handL : B.handR, end, _u.copy(this.hd[i]).negate().clone(), this.th[i]); R.curl(l, P[o + H.curl]);
      const f = FOOT + i * 10, hj = this.hipJ[i]; pole.fromArray(P as unknown as number[], f + F.pole); ik(hj, this.ank[i], pole, LEN.thigh, LEN.shin, mid, end);
      z.copy(pole); const kb = _t.addVectors(hj, end).multiplyScalar(0.5).sub(mid); if (kb.lengthSq() > 4e-4) z.copy(kb).negate();
      R.limb(l ? B.thighL : B.thighR, hj, mid, z.clone()); R.limb(l ? B.shinL : B.shinR, mid, end, z.clone());
      const up = this.footUp[i].subVectors(mid, end).normalize().addScaledVector(z.normalize(), 0.45), toe = this.toe[i]; up.addScaledVector(toe, -up.dot(toe)).normalize(); R.set(l ? B.footL : B.footR, end, up.clone(), toe);
    }
  }
  private barTurnNow() { return this.barTurn + this.move.bars; }
  private place(M: Matrix4) {
    this.bike.root.matrix.copy(this.bikeM); this.bike.root.matrixWorldNeedsUpdate = true;
    for (let i = 0; i < BASE; i++) { this.rider.bones[i].matrixWorld.premultiply(M); this.rider.joint[i].applyMatrix4(M); }
  }

  private updateBail(s: Sim, dt: number) {
    if (!this.rag.active) {
      _u.crossVectors(UP, s.vel).normalize(); const sp = Math.min(9, 2 + s.vel.length() * 0.45); // tumble forwards along the way we were going
      const v = s.vel.clone(); if (v.length() > 16) v.setLength(16); v.y += 2.2; this.rag.start(this.rider, this.bike.g, this.bikeM, v, _u.multiplyScalar(sp)); this.bike.pose(0.5, 0, 0, 0, this.wf, this.wr);
    }
    const knock = this.rag.update(s.col, dt, this.rider, this.bikeM); if (knock > 2.5) this.onKnock(knock);
    this.bike.root.matrix.copy(this.bikeM); this.bike.root.matrixWorldNeedsUpdate = true;
    this.cape.wing = damp(this.cape.wing, 0, 12, dt); if (this.cape.mesh.visible) this.cape.step(this.rider, dt, this.pills(), this.rag.pelvis, UP, false, this.t); this.rider.swing(dt, this.cape.breeze, this.t);
    this.center.copy(this.rag.pelvis); this.center.y += 0.25; this.rearW.copy(this.rag.pelvis); this.frontW.setFromMatrixPosition(this.bikeM); this.snap = true; this.wasMode = 'bail';
  }
}
