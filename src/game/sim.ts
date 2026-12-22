/**
 * The game itself, with no rendering in it: riding, air, balance, grinds, tricks and scoring.
 * Runs at a fixed 120 Hz and only talks to the outside through `emit`, so it can be driven headlessly in tests.
 */
import { Vector3 } from 'three';
import { DEG, TAU, UP, V, approach, clamp, damp, easeInOut, lerp, projectOnPlane, rng, rotAxis, sat, signedAngle, smooth, wrapPi } from '../core/math';
import { Collider, newHit, type Hit } from '../world/collide';
import { S } from '../world/geo';
import type { Level, Zone } from '../world/level';
import type { Rail } from '../world/rail';
import { Combo } from './combo';
import { AIR, GRINDS, STOPPIE, TRICK_KEYS, VAMP, WHEELIE, isWalk, pick, type Dir, type GrindType, type Key, type Trick } from './tricks';

export const DT = 1 / 120;
export const GRAV = 16.5;
export const WHEELBASE = 1.264;
const VMAX = 19.5, VBOOST = 27;
/** One-shot moves are hurried along by up to this much to fit the air that is left. */
const HURRY = 2.4;
/** Anything lower than this is ridden over rather than into. */
const KERB = 0.58;

/** Everything the player can ask for. Analog where it matters. */
export interface Pad extends Record<Key, boolean> {
  thr: number; brk: number; steer: number;
  /** Trick direction, separate from steering so a stick can do both. */
  dx: number; dy: number;
  /** Up and down are the throttle and brake keys themselves. */
  tied: boolean;
  hop: boolean; wheelie: boolean; grind: boolean; boost: boolean;
}
export const newPad = (): Pad => ({ thr: 0, brk: 0, steer: 0, dx: 0, dy: 0, tied: false, hop: false, wheelie: false, grind: false, boost: false, flick: false, style: false, turn: false, whip: false, fflip: false, bflip: false, vamp: false });

/** What a bike changes about the way it rides, each as a factor: top speed, hop, spin in the air, and how fast the balance point slips away. */
export interface Tune { top: number; hop: number; spin: number; hold: number }

export type Mode = 'ground' | 'air' | 'vert' | 'grind' | 'bail';
export type Ev =
  | { k: 'hop'; power: number } | { k: 'lip'; v: number } | { k: 'land'; impact: number; surf: number; clean: boolean; fakie: boolean } | { k: 'revert'; fakie: boolean }
  | { k: 'wheelie'; stoppie: boolean } | { k: 'wheelieEnd'; dist: number; time: number }
  | { k: 'grind'; name: string; metal: boolean } | { k: 'grindEnd' } | { k: 'trick'; name: string } | { k: 'gap'; name: string; pts: number; first: boolean }
  | { k: 'bank'; total: number; base: number; mult: number } | { k: 'drop'; lost: number } | { k: 'bail'; why: string } | { k: 'respawn' }
  | { k: 'coil'; i: number } | { k: 'cell'; i: number; left: number } | { k: 'splash' } | { k: 'bump'; v: number };

/** `rate` hurries a move along when there is only just room for it. */
export interface Active { def: Trick; key: Key; t: number; w: number; out: boolean; reps: number; side: number; rate: number }
export interface Balance { kind: 'wheelie' | 'stoppie'; a: number; v: number; t: number; dist: number; w: number; end: boolean; /** Still held from before the front came up. */ oldThr: boolean; oldBrk: boolean }
/** `stay` is how far the turn at the top has been called off: hold the brake to come back in tail first. */
export interface Vert { rail: Rail; s: number; vs: number; h: number; vh: number; off: number; t: number; T: number; a0: number; a1: number; stay: number; hold: number }
/** `face` is -1 when sliding tail first. */
export interface Grind { rail: Rail; s: number; dir: number; face: number; v: number; b: number; vb: number; t: number; type: GrindType; cross: number; snap: Vector3; swap: number }

const inZone = (z: Zone, p: Vector3) => p.x >= z.x0 && p.x <= z.x1 && p.y >= z.y0 && p.y <= z.y1 && p.z >= z.z0 && p.z <= z.z1;
const SPIN_PTS: Record<number, number> = { 180: 100, 360: 400, 540: 900, 720: 1600, 900: 2500, 1080: 3600 };

const _v = V(), _w = V(), _o = V(), _d = V(), _t = V(), _i = V(), _r = V(), _q = V();

export class Sim {
  readonly col: Collider;
  mode: Mode = 'ground';
  readonly pos = V(); readonly vel = V();
  /** Surface normal under the bike, or its roof direction in the air. */
  readonly n = V(0, 1, 0);
  readonly fwd = V(0, 0, 1);
  /** Along `fwd`, so it is negative while rolling backwards. */
  speed = 0; steer = 0; slide = 0; surf = 0;
  /** Riding backwards on purpose: throttle and steering follow the way the bike rolls, not the way it points. */
  fakie = false;
  /** How far a walk or a half cab has turned the bike away from `fwd`. */
  yaw = 0;
  /** `yaw` at the moment a walk or half cab ended, and how far `fwd` has ever been turned in a single step: the picture needs both to stay put. */
  settled = 0; jolt = 0;
  /** Vamp walk clock: one whole number per half turn, even ones swing out and odd ones back. */
  walk = 0;
  /** Where the picture still is after the bike was put down somewhere slightly different. */
  readonly shift = V();
  /** Hop preload, 0..1. */
  crouch = 0;
  /** Heading error that the bike is still visibly swinging out of. */
  swing = 0;
  /** Height the picture still has to catch up after bumping over something. */
  lag = 0;
  bal: Balance | null = null;
  trick: Active | null = null;
  vert: Vert | null = null;
  grind: Grind | null = null;
  combo = new Combo();
  score = 0; bestCombo = 0; bestWheelie = 0;
  charge = 0.35; boosting = false;
  air = { t: 0, spin: 0, rate: 0, y0: 0, peak: 0, ttl: 9, tricks: 0, from: V(), landN: V(0, 1, 0), fakie: false };
  bail = { t: 0, why: '' };
  gapsHit = new Set<string>();
  cells: boolean[];
  time = 0;
  /** How much throttle the motor is really getting; the audio and chain follow it. */
  load = 0;
  readonly prev = newPad();
  private pad = newPad();
  private hit = newHit(); private hit2 = newHit();
  private bankIn = -1;
  private grindBuf = 0; private kBuf = 0; private railCool = 0; private lastRail: Rail | null = null;
  private kick: { dir: number; t: number } | null = null;
  /** Turning on the spot after running square into a wall. */
  private pivot: { dir: number; t: number; w: Vector3 } | null = null;
  private seams: Rail[];
  private safe = { pos: V(), fwd: V(0, 0, 1), t: 0 };
  /** Good spots passed on the way here, a few metres apart, latest last. And how long the throttle has been getting us nowhere, since where. */
  private trail: Vector3[] = []; private jam = { p: V(), t: 0 };
  private coilCool = 0; private bumpCool = 0;
  private rnd = rng(12);
  private wob = 0;
  private predictIn = 0;
  /** Backing up on the brake, and a brake that brought us to rest and has to be let go before it backs up. */
  private rev = false; private stop = false; private still = 0;
  /** A move asked for on the ground, to be started once there is air under the wheels. */
  private ask: { key: Key; dir: Dir; t: number } | null = null;
  private turnWay = 1;

  tune: Readonly<Tune> = { top: 1, hop: 1, spin: 1, hold: 1 };

  constructor(readonly level: Level, readonly emit: (e: Ev) => void = () => {}, col?: Collider) {
    this.col = col ?? new Collider(level.geo);
    this.cells = level.cells.map(() => false);
    this.seams = level.rails.filter((r) => r.name === 'Penstock Seam');
    this.spawn(0);
  }

  spawn(i: number) {
    const s = this.level.spawns[i % this.level.spawns.length];
    this.reset(s.pos, s.dir); this.trail = [this.pos.clone()];
  }
  private reset(p: Vector3, d: Vector3) {
    this.mode = 'ground'; this.pos.copy(p); this.fwd.copy(d); this.n.copy(UP); this.vel.set(0, 0, 0);
    this.speed = this.lag = this.yaw = 0; this.shift.set(0, 0, 0); this.steer = this.slide = this.crouch = this.swing = this.load = 0; this.bal = this.trick = this.vert = this.grind = null; this.kick = this.pivot = this.ask = null; this.bankIn = -1; this.fakie = this.rev = this.stop = false;
    if (this.col.ray(_o.copy(p).addScaledVector(UP, 1), _d.set(0, -1, 0), 4, this.hit)) { this.pos.copy(this.hit.p); this.n.copy(this.hit.n); projectOnPlane(this.fwd, this.n).normalize(); }
    this.safe.pos.copy(this.pos); this.safe.fwd.copy(this.fwd);
  }
  restart() {
    this.combo.clear(); this.score = this.bestCombo = this.bestWheelie = 0; this.charge = 0.35; this.gapsHit.clear(); this.cells.fill(false); this.time = 0; this.spawn(0);
  }

  // ------------------------------------------------------------------ step
  step(pad: Pad, dt = DT) {
    Object.assign(this.prev, this.pad); Object.assign(this.pad, pad);
    this.time += dt;
    this.railCool -= dt; this.coilCool -= dt;
    this.grindBuf = this.hitKey('grind') ? 0.28 : this.grindBuf - dt;
    this.kBuf = this.hitKey('wheelie') ? 0.3 : this.kBuf - dt;
    this.boosting = this.pad.boost && this.charge > 0 && this.mode !== 'bail';
    if (this.boosting) this.charge = Math.max(0, this.charge - 0.3 * dt);
    this.swing = damp(this.swing, 0, 7, dt); this.lag = damp(this.lag, 0, 16, dt); this.shift.multiplyScalar(Math.exp(-13 * dt)); this.bumpCool -= dt;
    switch (this.mode) {
      case 'ground': this.ground(dt); break;
      case 'air': this.fly(dt); break;
      case 'vert': this.flyVert(dt); break;
      case 'grind': this.slideRail(dt); break;
      case 'bail': this.bail.t += dt; if (this.bail.t > 2.1 || (this.bail.t > 0.75 && (this.hitKey('hop') || this.hitKey('wheelie')))) this.recover(); return;
    }
    this.tricks(dt);
    this.pickups();
    if (this.bankIn >= 0) { this.bankIn -= dt; if (this.bankIn < 0) this.bank(); }
    this.edges();
  }
  private hitKey(k: 'hop' | 'wheelie' | 'grind' | Key) { return this.pad[k] && !this.prev[k]; }
  /** On the ground a keyboard's up and down are busy being throttle and brake. */
  private dir(ground = false): Dir {
    const { dx, dy: y, tied } = this.pad, dy = ground && tied ? 0 : y;
    return dy < -0.4 ? 'd' : dx < -0.4 ? 'l' : dx > 0.4 ? 'r' : dy > 0.4 ? 'u' : 'n';
  }

  // ------------------------------------------------------------------ ground
  private ground(dt: number) {
    const p = this.pad, bal = this.bal, id = this.trick && !this.trick.out ? this.trick.def.id : '', foot = id === 'strut' || id === 'moonwalk', slow = foot || id === 'vampwalk';
    // Everything here is worked out along the way we are rolling, which is tail first when riding fakie.
    let dir = this.fakie ? -1 : 1, v = this.speed * dir; const sp = Math.abs(v);
    // --- steering
    this.steer = damp(this.steer, p.steer, 10, dt);
    const wantSlide = p.brk > 0.3 && !this.rev && Math.abs(p.steer) > 0.3 && sp > 6 && !bal ? 1 : 0;
    this.slide = damp(this.slide, wantSlide, wantSlide ? 6 : 9, dt);
    let rate = -this.steer * sat(sp / 2.2) * lerp(3.0, 1.3, sat(sp / 21)) * (1 + 0.85 * this.slide) * (bal ? 0.72 : 1) * (slow ? 0.6 : 1);
    if (v < 0) rate = -rate; // backing up
    // Slow on a steep wall, the front drops away downhill instead of hanging there.
    if (this.n.y < 0.8 && !this.kick) { _r.crossVectors(this.fwd, this.n); rate += clamp((-_r.y * dir * GRAV) / Math.max(3, sp), -4, 4) * -dir * (1 - smooth(5, 12, sp)) * smooth(0.8, 0.5, this.n.y) * 0.8; }
    // --- motor, brakes, drag, hills
    const vmax = (this.boosting ? VBOOST : VMAX) * this.tune.top, climb = this.fwd.y * dir;
    if (p.brk < 0.1 || p.thr > 0.1) this.rev = false; if (p.brk < 0.1) this.stop = false;
    let a = 0; const thr = slow ? 0 : Math.max(p.thr, this.rev && this.fakie ? p.brk : 0), brk = slow || this.rev ? 0 : p.brk;
    this.load = damp(this.load, thr * (this.boosting ? 1.35 : 1) + (foot ? 0.18 : slow ? 0.3 : this.rev && !this.fakie ? 0.5 * p.brk : 0), 14, dt);
    if (thr > 0 && v < vmax) a += thr * (this.boosting ? 22 : 13) * (1 - (Math.max(0, v) / vmax) ** 2) * (bal ? 0.6 : 1);
    if (sp > vmax) a -= (v - Math.sign(v) * vmax) * 0.4;
    a -= v * (thr > 0 ? 0.015 : bal ? 0.03 : 0.11);
    if (brk > 0) {
      if (v > 0.4) a -= brk * (bal ? 5 : this.slide > 0.4 ? 8 : 17);
      else if (!bal && !this.fakie && !this.stop) this.rev = true;
      else if (this.n.y > 0.93) v = approach(v, 0, 9 * dt); // the last few centimetres to a standstill
    }
    if (this.rev && !this.fakie) a = v > -7 ? -9 * p.brk : 0;
    a -= GRAV * climb;
    if (slow) { const want = foot ? 2.7 : 4.4; a += (want - v) * 4.2 - Math.sign(v - want) * 2.5 * sat(Math.abs(v - want)); }
    // --- out of speed on a wall while steering: swing round and ride back down it
    if (!this.kick && this.n.y < 0.93 && v < 2.4 && climb > 0.12 && !slow && Math.abs(p.steer) > 0.3) { this.kick = { dir: -Math.sign(p.steer), t: 0 }; if (bal) this.endBalance(); }
    if (this.kick) {
      rate = this.kick.dir * 7; v = Math.max(v, 1.4); a = Math.max(a, 0);
      if (climb < -0.75 * Math.sqrt(1 - this.n.y * this.n.y)) { this.kick = null; v = Math.max(v, 2.5); }
      else if (this.n.y > 0.96) this.kick = null;
      else if ((this.kick.t += dt) > 0.9) { this.kick = null; this.fakie = !this.fakie; dir = -dir; v = 0.5; a = 0; rate = 0; } // no room to swing round, in a corner say: roll back down as we are
    }
    if (this.pivot) {
      const q = this.pivot; q.t += dt; rate = q.dir * 7.5; v = Math.max(v, 2.6); a = Math.max(a, 0);
      if (this.fwd.dot(q.w) > 0.12 || q.t > 0.6) this.pivot = null;
    }
    // --- inside the penstock the coils hold you to its line unless you steer off it
    if (this.surf === S.METAL && !this.kick && this.alongPipe(_t)) {
      projectOnPlane(_t, this.n); let e = signedAngle(this.fwd, _t, this.n); if (Math.abs(e) > Math.PI / 2) e = wrapPi(e - Math.PI);
      if (Math.abs(e) < 1.25) rate += e * 5 * (1 - 0.85 * Math.abs(this.steer));
    }
    const before = v; v += a * dt;
    if (before > 0 && v <= 0 && !this.rev) {
      if (this.n.y < 0.93 && climb > 0.12 && p.brk < 0.1) { if (bal) this.endBalance(); this.fakie = !this.fakie; dir = -dir; v = 0.05; } // hands off: roll back down the other way round
      else v = 0;
    }
    // Coming to rest puts the nose back in charge; rolling off backwards for real takes it away.
    this.still = this.fakie && v < 0.4 && this.n.y > 0.93 && thr < 0.1 ? this.still + dt : 0;
    if (this.still > 0.1) { this.fakie = false; this.stop = p.brk > 0.1; dir = -dir; v = -v; }
    else if (!this.fakie && v < -5.5) { this.fakie = true; dir = -dir; v = -v; }
    this.speed = v * dir;
    rotAxis(this.fwd, this.n, rate * dt);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    this.pos.addScaledVector(this.vel, dt);
    this.walls(dt);

    // --- hop
    if (p.hop && !slow) this.crouch = approach(this.crouch, 1, dt / 0.32);
    if (!p.hop && this.prev.hop && !slow) {
      const pow = 0.35 + 0.65 * this.crouch; this.crouch = 0;
      if (this.n.y < 0.62 && this.fwd.y * dir > 0.3) { this.speed += (1.4 + 2.6 * pow) * dir; this.emit({ k: 'hop', power: pow }); } // on a wall it becomes a pump
      else { this.leave(lerp(4.6, 7.4, pow) * this.tune.hop); this.emit({ k: 'hop', power: pow }); return; }
    } else if (!p.hop) this.crouch = damp(this.crouch, 0, 12, dt);

    // --- stay on the surface, or leave it
    const h = this.hit, reach = 0.95 + 0.30 + sp * dt;
    if (!this.col.ray(_o.copy(this.pos).addScaledVector(this.n, 0.95), _d.copy(this.n).negate(), reach, h)) { this.offEdge(); return; }
    const sep = this.vel.dot(h.n);
    if (sep > 3.4 && h.t > 0.955) { this.offEdge(); return; }
    const step = 0.95 - h.t; if (Math.abs(step) > 0.05 + sp * dt * 0.5) this.lag = clamp(this.lag - step, -0.6, 0.6);
    this.pos.copy(h.p); this.surf = h.surf;
    // Keep all of the speed when the ground bends; that's what makes transitions feel good.
    projectOnPlane(this.fwd, h.n).normalize(); this.n.copy(h.n);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);

    if (this.grindBuf > 0 && this.tryGrind(1.5, -0.25, 1.3)) return;
    this.balance(dt);
    if (this.mode !== 'ground') return;
    // Remember somewhere sensible to come back to.
    if (this.n.y > 0.985 && !this.bal && this.surf !== S.WALL && Math.abs(this.speed) > 1 && this.jam.t < 0.3 && (this.safe.t += dt) > 0.35) { this.safe.t = 0; this.safe.pos.copy(this.pos); this.safe.fwd.copy(this.vel).normalize(); const q = this.trail[this.trail.length - 1]; if (!q || q.distanceToSquared(this.pos) > 36) { this.trail.push(this.pos.clone()); if (this.trail.length > 8) this.trail.shift(); } }
    this.wedged(dt);
  }
  /** Throttle open and going nowhere: caught in a gap or against something steep. Don't pretend to be moving, and after a while get out of there. */
  private wedged(dt: number) {
    const j = this.jam; if (this.pad.thr < 0.4 || this.pad.brk > 0.2 || this.bal || this.pivot || this.kick || this.pos.distanceToSquared(j.p) > 0.36) { j.p.copy(this.pos); j.t = 0; return; }
    if ((j.t += dt) > 0.7) this.speed = clamp(this.speed, -1.5, 1.5); if (j.t < 2.2) return;
    while (this.trail.length > 1 && this.trail[this.trail.length - 1].distanceToSquared(this.pos) < 25) this.trail.pop();
    const q = this.trail[this.trail.length - 1]; if (q) { this.safe.fwd.subVectors(q, this.pos).setY(0); if (this.safe.fwd.lengthSq() < 1) this.safe.fwd.copy(this.fwd).setY(0).negate(); this.safe.fwd.normalize(); this.safe.pos.copy(q); } j.t = 0; this.unstick();
  }
  /** Same roll, other end first. */
  private swapEnds() { this.fwd.negate(); this.jolt += Math.PI; this.speed = -this.speed; this.fakie = this.speed < -0.6; this.rev = false; }
  /** Half a turn on the spot: forwards becomes fakie and back again. */
  private revert() {
    this.swapEnds(); this.turnWay = Math.abs(this.pad.steer) > 0.2 ? Math.sign(this.pad.steer) : -this.turnWay; this.swing += this.turnWay * Math.PI; this.speed *= 0.95;
    if (this.combo.active) { this.combo.add('Revert', 150); if (this.bankIn >= 0) this.bankIn = 0.45; }
    this.emit({ k: 'revert', fakie: this.fakie });
  }
  /** A walk or half cab stops here: call it whichever way round the bike is closer to. */
  private settle() { if (!this.yaw) return; this.settled = this.yaw; let r = wrapPi(this.yaw); if (Math.abs(r) > Math.PI / 2) { this.swapEnds(); r = wrapPi(r - Math.PI); } this.swing += r; this.yaw = 0; }
  private release(t: Active) { if (t.out) return; t.out = true; this.settle(); }

  /** Slide along walls when brushing them, crash when hitting them square. */
  private walls(dt: number) {
    for (const [hgt, r] of [[0.72, 0.42], [1.35, 0.3]]) {
      _o.copy(this.pos).addScaledVector(this.n, hgt);
      const depth = this.col.push(_o, r, this.n, _w, 0.55, KERB - hgt);
      if (depth <= 0) continue;
      projectOnPlane(_w, this.n);
      const l = _w.length(); if (l < 0.2) continue;
      _w.divideScalar(l); this.pos.addScaledVector(_w, depth);
      const into = -this.vel.dot(_w);
      if (into <= 0) continue;
      if (into > 13.5) { this.crash(this.fakie ? 'BACKED INTO IT' : 'FACEPLANT', _w); return; }
      if (into > 2.5) this.bump(into);
      // Turn to run along the wall.
      const s = Math.sign(this.speed) || 1;
      _t.copy(this.fwd).multiplyScalar(s).addScaledVector(_w, into / Math.max(1, Math.abs(this.speed)) * 1.02); projectOnPlane(_t, this.n);
      if (_t.lengthSq() < 0.06 && this.fakie) { this.fakie = this.rev = false; this.stop = this.pad.brk > 0.1; this.speed = 1.2; this.vel.copy(this.fwd).multiplyScalar(1.2); continue; } // tail against a wall: nose first is the only way out
      if (_t.lengthSq() < 0.06 && !this.pivot && !this.kick && this.speed > -0.2 && this.pad.brk < 0.1) this.square(_w);
      if (_t.lengthSq() > 1e-4 && !this.pivot) { _t.normalize(); const k = clamp(_t.dot(this.fwd) * s, 0, 1); this.fwd.lerp(_t.multiplyScalar(s), 1 - Math.exp(-16 * dt)).normalize(); this.speed *= lerp(1, 0.985, 1 - k) * (into > 5 ? 0.97 : 1); }
      this.vel.addScaledVector(_w, into); this.speed = Math.sign(this.speed) * Math.min(Math.abs(this.speed), Math.max(1.5, this.vel.length() + into * 0.35));
      if (this.bal && into > 6) this.endBalance();
    }
  }

  /** Square into a wall: pick the open side and swing round to it rather than stall there. */
  private square(w: Vector3) {
    _r.crossVectors(this.fwd, this.n).normalize(); _o.copy(this.pos).addScaledVector(this.n, 0.9).addScaledVector(w, 0.35);
    const room = (k: number) => (this.col.ray(_o, _d.copy(_r).multiplyScalar(k), 5, this.hit2) ? this.hit2.t : 5), R = room(1), L = room(-1), st = this.pad.steer;
    const right = Math.abs(R - L) > 1.5 && Math.min(R, L) < 2 ? R > L : Math.abs(st) > 0.2 ? st > 0 : this.fwd.dot(_t) === 0 || _t.dot(_r) >= 0;
    this.pivot = { dir: right ? -1 : 1, t: 0, w: w.clone() }; if (this.bal) this.endBalance();
  }
  /** Direction of the penstock where the bike is, if it is in there. */
  private alongPipe(out: Vector3) {
    const r = { s: 0, d2: 0 }; let bd = 81, hit = false;
    for (const rail of this.seams) { if (!near(rail, this.pos, 9)) continue; rail.nearest(this.pos, r); if (r.d2 < bd) { bd = r.d2; rail.tan(r.s, out); hit = true; } }
    return hit;
  }

  private bump(v: number) { if (this.bumpCool > 0) return; this.bumpCool = 0.25; this.emit({ k: 'bump', v }); }

  // ------------------------------------------------------------------ leaving the ground
  private leave(up: number) {
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    if (up) { _v.copy(this.n).lerp(UP, 0.65).normalize(); this.vel.addScaledVector(_v, up); }
    if (this.bal) this.endBalance(true);
    this.takeoff('air');
  }
  private takeoff(mode: 'air' | 'vert') {
    this.mode = mode; this.kick = this.pivot = null; this.slide = 0; this.bankIn = -1; this.rev = false;
    const a = this.air; a.fakie = this.fakie; a.t = a.spin = a.rate = a.tricks = 0; a.y0 = a.peak = this.pos.y; a.from.copy(this.pos); a.ttl = 9; this.predictIn = 0;
  }
  private coping(max: number): { rail: Rail; s: number } | null {
    let best: { rail: Rail; s: number } | null = null, bd = max * max; const r = { s: 0, d2: 0 };
    for (const rail of this.level.rails) {
      if (!rail.o.coping || !near(rail, this.pos, max)) continue;
      rail.nearest(this.pos, r);
      if (r.d2 < bd) { bd = r.d2; best = { rail, s: r.s }; }
    }
    return best;
  }
  private offEdge() {
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    const c = this.coping(1.25);
    if (c) {
      c.rail.inwardAt(c.s, _i); c.rail.tan(c.s, _t);
      const out = -this.vel.dot(_i), up = this.vel.y;
      if (this.n.y < 0.62 && up > 0.5) { // up the ramp and over the lip
        if (this.bal && this.bal.kind === 'wheelie') { // still on the back wheel: pop out on to the deck
          c.rail.at(c.s, this.pos); this.pos.addScaledVector(_i, -0.35); this.pos.y += 0.12;
          this.vel.copy(_t).multiplyScalar(this.vel.dot(_t)).addScaledVector(_i, -clamp(this.speed * 0.4, 2.6, 7)); this.vel.y = clamp(this.speed * 0.36, 2.6, 5.5);
          this.fwd.copy(this.vel).setY(0).normalize().multiplyScalar(this.fakie ? -1 : 1); this.n.copy(UP); this.endBalance(true); this.kBuf = 0.9; this.takeoff('air'); return;
        }
        this.launchVert(c.rail, c.s, up, this.vel.dot(_t)); return;
      }
      if (this.n.y > 0.8 && out < -0.4 && Math.abs(this.speed) < 9) { // rolling in from the deck, either end first
        const vs = this.vel.dot(_t), dn = Math.max(3.2, -out), dir = this.speed < 0 ? -1 : 1; if (this.bal) this.endBalance(true);
        c.rail.at(c.s, this.pos); this.pos.addScaledVector(_i, 0.06); this.pos.y -= 0.42;
        this.n.copy(_i); this.fwd.copy(_t).multiplyScalar(vs).addScaledVector(UP, -dn).normalize().multiplyScalar(dir); this.speed = Math.hypot(vs, dn) * dir; this.fakie = dir < 0;
        if (this.col.ray(_o.copy(this.pos).addScaledVector(this.n, 0.95), _d.copy(this.n).negate(), 1.6, this.hit)) { this.pos.copy(this.hit.p); this.n.copy(this.hit.n); projectOnPlane(this.fwd, this.n).normalize(); }
        this.vel.copy(this.fwd).multiplyScalar(this.speed); return;
      }
    }
    if (this.bal) this.endBalance(true);
    this.takeoff('air');
  }

  // ------------------------------------------------------------------ vert: air that follows the lip and comes back into the ramp
  private launchVert(rail: Rail, s: number, up: number, along: number) {
    this.takeoff('vert');
    const vh = Math.max(3.4, up + this.crouch * 2.4), T = (vh + Math.sqrt(vh * vh + 2 * GRAV * 1.3)) / GRAV;
    const a0 = Math.atan2(vh, along);
    // Turn through whichever side we're already leaning toward.
    const right = Math.abs(along) > 0.8 ? along > 0 : this.steerSide(rail, s) > 0;
    this.vert = { rail, s, vs: along, h: 0, vh, off: 0.04, t: 0, T, a0, a1: right ? -a0 : TAU - a0, stay: 0, hold: 0 };
    this.air.ttl = T; this.crouch = 0;
    if (this.bal) this.endBalance(true);
    this.emit({ k: 'lip', v: vh });
  }
  private steerSide(rail: Rail, s: number) {
    rail.tan(s, _t); rail.inwardAt(s, _i);
    // Facing the wall, screen right is up x inward... expressed along the coping.
    _r.crossVectors(UP, _i);
    const st = Math.abs(this.pad.steer) > 0.2 ? this.pad.steer : this.steer;
    return (Math.abs(st) > 0.05 ? st : 1) * Math.sign(_r.dot(_t) || 1);
  }
  private flyVert(dt: number) {
    const c = this.vert!, a = this.air;
    a.t += dt; c.t += dt; c.vh -= GRAV * dt; c.h += c.vh * dt; c.s += c.vs * dt;
    c.off = approach(c.off, 0.3, dt * 0.35);
    a.ttl = c.T - c.t; this.spinInput(dt);
    const rail = c.rail;
    if (!rail.o.closed && (c.s < 0 || c.s > rail.total)) { // ran out of ramp
      rail.tan(clamp(c.s, 0, rail.total), _t); rail.inwardAt(clamp(c.s, 0, rail.total), _i);
      this.vel.copy(_t).multiplyScalar(c.vs).addScaledVector(_i, 1.2); this.vel.y = c.vh; this.vert = null; this.mode = 'air'; this.predictIn = 0;
      this.fwd.copy(this.vel).setY(this.vel.y * 0.2).normalize().multiplyScalar(this.fakie ? -1 : 1); this.n.copy(UP); projectOnPlane(this.fwd, this.n).normalize();
      return;
    }
    rail.at(c.s, this.pos); rail.tan(c.s, _t); rail.inwardAt(c.s, _i);
    this.pos.addScaledVector(_i, c.off); this.pos.y += c.h;
    this.vel.copy(_t).multiplyScalar(c.vs); this.vel.y = c.vh;
    if (Math.abs(c.vs) > 0.3) { // walls at the end of a ramp turn you back
      _o.copy(this.pos).addScaledVector(_i, 0.35); _o.y += 0.2; _d.copy(_t).multiplyScalar(Math.sign(c.vs));
      if (this.col.ray(_o, _d, 0.9 + Math.abs(c.vs) * dt, this.hit) && this.hit.g.dot(_d) < -0.5) { this.bump(Math.abs(c.vs)); c.vs *= -0.3; }
    }
    a.peak = Math.max(a.peak, this.pos.y);
    // Nose follows an arc from up to down, plus whatever spin the rider adds.
    // Holding the brake early calls the turn off, and the bike comes back in the way it went up.
    if (this.pad.brk > 0.5 && c.t / c.T < 0.45 && !this.trick) c.hold += dt; const stay = c.hold > 0.1; c.stay = approach(c.stay, stay ? 1 : 0, dt / 0.35);
    const p = smooth(0.04, 0.96, c.t / c.T) * (1 - easeInOut(c.stay)), ang = lerp(c.a0, c.a1, p) , tilt = 0.5 * Math.sin(Math.PI * sat(c.t / c.T)), way = this.fakie ? -1 : 1;
    this.fwd.copy(_t).multiplyScalar(Math.cos(ang) * way).addScaledVector(UP, Math.sin(ang) * way);
    this.n.copy(_i).multiplyScalar(Math.cos(tilt)).addScaledVector(UP, Math.sin(tilt)); projectOnPlane(this.n, this.fwd).normalize();
    rotAxis(this.fwd, this.n, -a.spin);
    if (this.grindBuf > 0 || this.pad.grind) { if ((c.t < 0.12 || c.h < 0.6) && this.tryGrind(1.2, -1.2, 0.8)) return; }
    if (c.vh < 0 && c.h < 0.25) {
      _o.copy(this.pos).addScaledVector(_i, 0.7);
      if (this.col.ray(_o, _d.copy(_i).negate(), 0.72, this.hit)) { this.land(this.hit); return; }
      if (c.h < -3) { this.vert = null; this.mode = 'air'; this.predictIn = 0; this.n.copy(UP); projectOnPlane(this.fwd, UP).normalize(); }
    }
  }

  // ------------------------------------------------------------------ free air
  private spinInput(dt: number) {
    const a = this.air, st = this.pad.steer, busy = this.trick?.def.id === 'cork' || !this.trick?.def.flip ? 1 : 0.55;
    // Lined up with the landing: settle there instead of drifting past it. Half turns count, that's how you land backwards.
    if ((Math.abs(st) < 0.15 ? a.ttl < 0.5 : a.ttl < 0.2) && Math.abs(a.spin) > 0.2) {
      const near = Math.round(a.spin / Math.PI) * Math.PI, e = near - a.spin;
      if (Math.abs(e) < 65 * DEG) { a.rate = damp(a.rate, e * 9, 14, dt); a.spin += a.rate * dt; return; }
    }
    a.rate = damp(a.rate, st * 6.8 * busy * this.tune.spin, Math.abs(st) > 0.1 ? 9 : 4.5, dt);
    a.spin += a.rate * dt;
  }
  private fly(dt: number) {
    const a = this.air;
    a.t += dt; this.vel.y -= GRAV * dt;
    const s0 = a.spin; this.spinInput(dt);
    rotAxis(this.fwd, this.n, -(a.spin - s0));
    if ((this.predictIn -= dt) <= 0) { this.predict(); this.predictIn = 0.05; } else a.ttl -= dt;
    // Pitch with the flight path, then flatten to match the landing.
    const flat = _t.copy(this.vel).setY(0).length();
    _v.copy(UP);
    if (flat > 1) { // tip the roof so the nose follows the arc a little
      _w.copy(this.vel).normalize(); const lean = clamp(_w.y, -0.75, 0.6) * 0.62; _t.divideScalar(flat); _v.addScaledVector(_t, -lean).normalize();
    }
    if (a.ttl < 0.55) _v.lerp(a.landN, smooth(0.55, 0.08, a.ttl)).normalize();
    this.turnTo(_v, a.ttl < 0.4 ? 13 : 6, dt);
    if ((this.grindBuf > 0 || this.pad.grind) && this.tryGrind(1.75, -1.6, 0.9)) return;

    _o.copy(this.pos).addScaledVector(UP, 0.55);
    _q.copy(this.pos).addScaledVector(this.vel, dt);
    _d.subVectors(_q, _o); const len = _d.length(); _d.divideScalar(len);
    if (this.col.ray(_o, _d, len + 0.02, this.hit) && this.vel.dot(this.hit.g) < 0) {
      const h = this.hit, into = -this.vel.dot(h.n) / Math.max(0.1, this.vel.length());
      if (h.surf !== S.WALL && (h.n.y > 0.4 || (into < 0.8 && h.n.y > -0.05) || this.onRamp(h))) { this.land(h); return; }
    }
    // Coming at a ramp from the side the ray doesn't see: the first touch is the landing.
    _o.copy(this.pos).addScaledVector(this.n, 0.5);
    if (this.col.touch(_o, 0.5, this.hit) && this.hit.g.y < 0.75 && this.vel.dot(this.hit.g) < -0.2 && this.onRamp(this.hit)) { this.land(this.hit); return; }
    this.pos.copy(_q); a.peak = Math.max(a.peak, this.pos.y);
    // Bounce off anything upright.
    for (const [hgt, r] of [[0.75, 0.44], [1.4, 0.3]]) {
      _o.copy(this.pos).addScaledVector(this.n, hgt);
      const d = this.col.push(_o, r, UP, _w, 0.72);
      if (d <= 0) continue;
      this.pos.addScaledVector(_w, d);
      const into = -this.vel.dot(_w);
      if (into > 11 && _w.y > -0.5) { this.crash('WALL OF SHAME', _w); return; }
      if (into > 0) { this.vel.addScaledVector(_w, into * 1.08); if (into > 3) this.bump(into); }
    }
  }
  /** Is this the face of a quarter pipe, and not some wall that happens to be steep? */
  private onRamp(h: Hit) {
    if (h.surf === S.WALL || h.g.y < 0.03) return false; const r = { s: 0, d2: 0 };
    for (const rail of this.level.rails) {
      if (!rail.o.coping || !near(rail, h.p, 6)) continue; rail.nearest(h.p, r, 0); if (r.d2 > 36) continue;
      rail.at(r.s, _t); rail.inwardAt(r.s, _i); const drop = _t.y - h.p.y; if (drop > -0.1 && drop < 6.5 && h.g.dot(_i) > 0.3 && _t.subVectors(h.p, _t).dot(_i) > -0.3) return true;
    }
    return false;
  }
  /** Rotate the bike so its roof points along `up`, dragging the heading with it. */
  private turnTo(up: Vector3, rate: number, dt: number) {
    const c = clamp(this.n.dot(up), -1, 1), ang = Math.acos(c); if (ang < 1e-4) return;
    _r.crossVectors(this.n, up); if (_r.lengthSq() < 1e-8) _r.copy(this.fwd); _r.normalize();
    const st = ang * (1 - Math.exp(-rate * dt)); rotAxis(this.n, _r, st).normalize(); rotAxis(this.fwd, _r, st);
    projectOnPlane(this.fwd, this.n).normalize();
  }
  /** Where and when will we come down? Steers landing assists and trick choice. */
  private predict() {
    const a = this.air; _q.copy(this.pos).addScaledVector(UP, 0.4); _v.copy(this.vel); let t = 0;
    for (let i = 0; i < 34; i++) {
      const h = i < 6 ? 0.05 : 0.1; _d.copy(_v).multiplyScalar(h); _d.y -= 0.5 * GRAV * h * h; const l = _d.length(); _d.divideScalar(l);
      if (this.col.ray(_q, _d, l, this.hit2) && this.hit2.g.dot(_v) < 0) { a.ttl = Math.max(0, t + h * (this.hit2.t / l) - (0.4 * Math.max(0, this.hit2.n.y)) / Math.max(1.5, GRAV * h * (this.hit2.t / l) * this.hit2.n.y - _v.dot(this.hit2.n))); // the ray ran 0.4 m above the wheels
        if (this.hit2.n.y > 0.3) a.landN.copy(this.hit2.n); else a.landN.copy(UP); return; }
      _q.addScaledVector(_d, l); _v.y -= GRAV * h; t += h;
    }
    a.ttl = t; a.landN.copy(UP);
  }

  // ------------------------------------------------------------------ landing
  private land(h: Hit) {
    const vert = this.mode === 'vert', a = this.air, t = this.trick, was = a.fakie;
    const impact = Math.max(0, -this.vel.dot(h.n));
    if (impact > 17 && h.n.y < 0.4) { this.crash('SPLAT', h.n); return; }
    _t.copy(this.vel).addScaledVector(h.n, impact); const spd = _t.length();
    _v.copy(this.fwd); projectOnPlane(_v, h.n);
    const flat = _v.length(); if (flat < 0.22) _v.copy(_t).multiplyScalar(this.fakie ? -1 : 1); _v.normalize();
    this.shift.add(this.pos).sub(h.p); if (this.shift.lengthSq() > 1) this.shift.setLength(1); // the picture eases down to where the wheels are
    this.pos.copy(h.p); this.surf = h.surf;
    if (t && t.def.dur && !t.out) {
      const x = t.t / t.def.dur, p = x < 0 ? x + 1 : x;
      if (p > 0.14 && p < 0.84) { this.crash(t.def.flip ? 'UNDER-ROTATED' : `ATE THE ${t.def.name.toUpperCase()}`, h.n); return; }
    } else if (t && !t.def.dur && !t.out && t.w > 0.6 && a.t > 0.25) { this.crash(`HELD THE ${t.def.name.toUpperCase()}`, h.n); return; }
    // Which end is first? Anything but dead sideways is fine.
    let e = spd > 1.2 ? signedAngle(_t, _v, h.n) : _t.dot(_v) < 0 ? Math.PI : 0; const off = Math.abs(e), back = off > Math.PI / 2;
    if (off > 72 * DEG && off < 108 * DEG && spd > 5 && flat > 0.5) { this.crash('LANDED SIDEWAYS', h.n); return; }
    if (back) e = wrapPi(e - Math.PI);

    // Score the rotation. Coming back into a ramp is worth a 180 on its own, so extra spin starts from there.
    const turns = Math.round(Math.abs(a.spin) / Math.PI) * 180, deg = turns && vert ? turns + 180 : turns;
    if (turns >= 180) {
      const pts = SPIN_PTS[Math.min(1080, deg)] ?? 3600;
      if (a.tricks) { this.combo.base += pts; this.combo.prefix(String(deg)); } else { const nm = `${was ? 'Fakie ' : ''}${deg}${back && !was ? ' to Fakie' : ''}`; this.combo.add(nm, pts + (back ? 50 : 0)); this.emit({ k: 'trick', name: nm }); }
    }
    if (back && !was && (a.tricks || turns < 180) && a.t > 0.3) { this.combo.add('To Fakie', 150); this.emit({ k: 'trick', name: 'To Fakie' }); }
    this.checkGaps(a.from, h.p);

    const way = back ? -1 : 1; this.n.copy(h.n);
    if (spd > 0.5) this.fwd.copy(_t).normalize().multiplyScalar(way); else this.fwd.copy(_v);
    this.swing = e; this.jolt -= e; this.yaw = 0; this.fakie = back;
    this.speed = spd * (1 - 0.22 * Math.min(1, Math.abs(e) / 1.1)) * way;
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    this.mode = 'ground'; this.vert = null; this.safe.t = 0; this.crouch = this.pad.hop ? 0.2 : 0; this.ask = null; this.still = 0;
    if (t) t.out = true;
    this.emit({ k: 'land', impact, surf: h.surf, clean: Math.abs(e) < 0.2, fakie: back });
    if (this.pad.wheelie || this.kBuf > 0) this.startBalance();
    else if (this.combo.active) this.bankIn = 0.36;
  }

  // ------------------------------------------------------------------ wheelies and stoppies
  private startBalance(walk = false) {
    if (this.bal && !this.bal.end) return;
    const stoppie = !walk && this.pad.brk > 0.4 && !this.rev && this.speed * (this.fakie ? -1 : 1) > 3;
    this.bal = { kind: stoppie ? 'stoppie' : 'wheelie', a: -0.62, v: 0.95, t: 0, dist: 0, w: this.bal?.w ?? 0, end: false, oldThr: this.pad.thr > 0.2, oldBrk: this.pad.brk > 0.2 };
    this.kBuf = 0; this.bankIn = -1;
    this.combo.add(this.balName(stoppie), stoppie ? 150 : 100);
    this.emit({ k: 'wheelie', stoppie });
  }
  private balName(stoppie: boolean) { return `${this.fakie ? 'Fakie ' : ''}${stoppie ? 'Stoppie' : 'Wheelie'}`; }
  private endBalance(silent = false) {
    const b = this.bal; if (!b || b.end) return;
    b.end = true; if (this.trick) this.release(this.trick);
    if (b.kind === 'wheelie') this.bestWheelie = Math.max(this.bestWheelie, b.dist);
    this.emit({ k: 'wheelieEnd', dist: b.dist, time: b.t });
    if (!silent && this.combo.active) this.bankIn = 0.24;
  }
  private balance(dt: number) {
    const p = this.pad; let b = this.bal;
    if (!b || b.end) {
      if (b && (b.w = Math.max(0, b.w - dt / 0.2)) <= 0) this.bal = null;
      const vamp = this.hitKey('vamp');
      if ((this.hitKey('wheelie') || (p.wheelie && this.kBuf > 0) || vamp) && (this.fakie || this.speed > -0.5) && !this.kick) { this.startBalance(vamp); b = this.bal; if (vamp && b?.kind === 'wheelie') this.begin(pick(VAMP, this.vampDir()), 'vamp'); }
      return;
    }
    const holding = p.wheelie || p.vamp, t = this.trick && !this.trick.out ? this.trick : null;
    b.t += dt; b.w = Math.min(1, b.w + dt / 0.22); b.dist += Math.abs(this.speed) * dt;
    // Throttle or brake that was already down when the front came up doesn't count until it's pressed again.
    // Except that a held brake does save a wheelie on its way over: the rider can see the needle leave the middle and is already on it.
    if (p.thr < 0.2) b.oldThr = false; if (p.brk < 0.2 || (b.kind === 'wheelie' && b.t > 0.8 && b.a > 0.3)) b.oldBrk = false;
    const hands = t && (t.def.id === 'w-nohands' || t.def.id === 'w-coffin') ? 0.75 : 1;
    const inp = ((b.oldThr ? 0 : p.thr) - (b.oldBrk ? 0 : p.brk * 1.1)) * (b.kind === 'wheelie' ? 1 : -1) * hands;
    // Forgiving for the first moments, then it wants to go one way or the other.
    const hard = smooth(0.8, 16, b.t), calm = 1 - smooth(0.9, 2.8, b.t);
    const k = lerp(0.6, 3.0, hard) * (t?.def.shaky ?? 1) * this.tune.hold;
    this.wob = damp(this.wob, (this.rnd() - 0.5) * 9, 2.2, dt);
    let acc = b.a * k + inp * lerp(3.5, 4.8, hard) + this.wob * lerp(0.14, 0.42, hard) * this.tune.hold;
    if (Math.abs(inp) < 0.1) acc -= b.a * 2.2 * calm;
    if (b.t < 0.3) acc += (-0.02 - b.a) * 9; // the initial pull settles near the balance point
    b.v += acc * dt; b.v *= Math.exp(-(b.t < 0.35 ? 4.2 : 1.9) * dt); b.a += b.v * dt;
    if (t?.def.id === 'w-twelve') { b.a = damp(b.a, 0.8 - 0.75 * smooth(0.7, 1, t.t / t.def.dur!), 9, dt); b.v = 0; }
    // Points for distance, more the closer to vertical you dare to hold it.
    this.combo.hold(this.balName(b.kind === 'stoppie'), (55 + 11 * Math.abs(this.speed)) * (1 + 0.8 * sat(b.a)) * dt);
    if (b.a > 1) { this.crash(b.kind === 'wheelie' ? 'LOOPED OUT' : 'OVER THE BARS', this.n); return; }
    if (b.a < -1.02) { this.endBalance(); return; }
    if (!holding && b.t > 0.12) this.endBalance();
  }

  /** Throttle is usually down when the walk starts, so on a keyboard up only counts once the front is already in the air. */
  private vampDir(): Dir { const d = this.dir(); return d === 'u' && this.pad.tied && !(this.bal && this.bal.t > 0.18) ? 'n' : d; }

  // ------------------------------------------------------------------ grinds
  private tryGrind(radius: number, below: number, above: number): boolean {
    const r = { s: 0, d2: 0 }; let best: Rail | null = null, bs = 0, bd = radius * radius;
    for (const rail of this.level.rails) {
      if ((this.railCool > 0 && rail === this.lastRail) || !near(rail, this.pos, radius + 0.6)) continue;
      rail.nearest(this.pos, r, 0.7); rail.at(r.s, _v);
      const dy = _v.y - this.pos.y; if (dy < below || dy > above || r.d2 >= bd) continue;
      if (this.mode === 'ground' && this.vel.lengthSq() < 4) continue;
      if (!rail.o.closed) { rail.tan(r.s, _t); if ((this.vel.dot(_t) >= 0 ? rail.total - r.s : r.s) < 1.2) continue; }
      bd = r.d2; best = rail; bs = r.s;
    }
    if (!best) return false;
    best.tan(bs, _t); const along = this.vel.dot(_t), v = this.vel.length(), face = this.fwd.dot(_t);
    const dir = Math.sign(Math.abs(along) > 1.2 ? along : Math.abs(face) > 0.15 ? face : best.o.coping ? this.steerSide(best, bs) : 1) || 1;
    const cross = Math.abs(face) < 0.45 && !best.o.coping, d = this.dir(), type = GRINDS[cross ? 'x' : d];
    if (this.bal) this.endBalance(true);
    if (this.trick) this.release(this.trick);
    if (this.mode !== 'ground') { this.scoreAir(); this.checkGaps(this.air.from, this.pos); }
    best.at(bs, _v);
    const lead = face * dir < 0 ? -1 : 1;
    this.grind = { rail: best, s: bs, dir, face: lead, swap: 0, v: clamp(Math.max(Math.abs(along), v * 0.72), 6.5, 26), b: (this.rnd() - 0.5) * 0.16, vb: 0, t: 0, type, cross: cross ? Math.sign(signedAngle(_t.multiplyScalar(dir * lead), this.fwd, UP)) || 1 : 0, snap: V().subVectors(this.pos, _v) };
    this.mode = 'grind'; this.vert = null; this.kick = this.pivot = this.ask = null; this.rev = false; this.fakie = lead < 0; this.bankIn = -1; this.grindBuf = 0; this.air.from.copy(_v);
    const nm = this.grindName(this.grind); this.combo.add(nm, type.pts * (lead < 0 ? 1.3 : 1)); this.emit({ k: 'grind', name: nm, metal: !!best.o.metal });
    return true;
  }
  private grindName(g: Grind) { return `${g.face < 0 ? 'Fakie ' : ''}${g.type.name}`; }
  /** Bank any rotation done before catching a rail. */
  private scoreAir() {
    const deg = Math.round(Math.abs(this.air.spin) / Math.PI) * 180; if (deg < 180) return;
    if (this.air.tricks) { this.combo.base += SPIN_PTS[Math.min(1080, deg)]; this.combo.prefix(String(deg)); } else this.combo.add(`${deg} Spin`, SPIN_PTS[Math.min(1080, deg)]);
  }
  private slideRail(dt: number) {
    const g = this.grind!, r = g.rail;
    r.tan(g.s, _t); _t.multiplyScalar(g.dir);
    g.v += (-GRAV * _t.y * 0.9 - 0.35) * dt + (this.boosting ? 8 * dt : 0); g.v = clamp(g.v, 3.5, 30);
    g.s += g.v * g.dir * dt; g.t += dt; g.snap.multiplyScalar(Math.exp(-13 * dt));
    if (r.o.closed) g.s = r.wrap(g.s);
    const end = !r.o.closed && (g.s <= 0 || g.s >= r.total);
    r.at(g.s, this.pos); this.pos.add(g.snap); r.tan(g.s, _t); _t.multiplyScalar(g.dir);
    this.vel.copy(_t).multiplyScalar(g.v); this.speed = g.v * g.face;
    _v.copy(UP); projectOnPlane(_v, _t).normalize(); this.n.lerp(_v, 1 - Math.exp(-14 * dt)).normalize();
    this.fwd.lerp(_w.copy(_t).multiplyScalar(g.face), 1 - Math.exp(-14 * dt)); projectOnPlane(this.fwd, this.n).normalize();
    // Still on the rail, two ways to keep the combo going: swap ends, or tap grind again with another direction.
    g.swap -= dt; const other = GRINDS[this.dir(true)];
    if (this.hitKey('turn') && g.swap <= 0 && !g.cross) {
      g.face = -g.face; g.swap = 0.35; this.fwd.negate(); this.jolt += Math.PI; this.fakie = g.face < 0; this.speed = -this.speed; this.turnWay = -this.turnWay; this.swing += this.turnWay * Math.PI; g.vb += this.turnWay * 0.55;
      this.combo.add('Rail Revert', 250); this.emit({ k: 'revert', fakie: this.fakie });
    } else if (this.hitKey('grind') && g.t > 0.2 && (other.id !== g.type.id)) { g.type = other; g.cross = 0; g.vb *= 0.4; const nm = this.grindName(g); this.combo.add(nm, other.pts); this.emit({ k: 'grind', name: nm, metal: !!r.o.metal }); }
    // Balance: leans further the longer you stay on.
    const hard = smooth(0.8, 11, g.t), st = this.pad.steer;
    this.wob = damp(this.wob, (this.rnd() - 0.5) * 9, 2.4, dt);
    g.vb += (g.b * lerp(1.0, 4.4, hard) + st * lerp(4.2, 5.6, hard) + this.wob * lerp(0.12, 0.5, hard)) * dt; g.vb *= Math.exp(-1.7 * dt); g.b += g.vb * dt;
    this.combo.hold(this.grindName(g), g.type.rate * (0.6 + g.v / 20) * dt);
    if (Math.abs(g.b) > 1) { this.crash('SLIPPED OFF', this.n); return; }
    if (this.pad.hop) this.crouch = approach(this.crouch, 1, dt / 0.3);
    const jump = !this.pad.hop && this.prev.hop;
    if (!jump && !end) return;
    const pow = jump ? lerp(4.8, 7.2, this.crouch) * this.tune.hop : 1.2; this.crouch = 0;
    this.grind = null; this.railCool = 0.45; this.lastRail = r; this.emit({ k: 'grindEnd' });
    if (jump) this.emit({ k: 'hop', power: 0.7 });
    if (r.o.coping && jump) { r.tan(g.s, _t); this.launchVert(r, g.s, pow, g.v * g.dir); return; } // drop back into the ramp
    this.pos.y += 0.08; this.takeoff('air'); this.vel.y += pow;
    if (jump && Math.abs(this.pad.steer) > 0.2) { _r.crossVectors(_t, UP).normalize(); this.vel.addScaledVector(_r, this.pad.steer * 2.8); }
    this.fwd.copy(_t).multiplyScalar(g.face); this.n.copy(UP); projectOnPlane(this.fwd, UP).normalize();
  }

  // ------------------------------------------------------------------ tricks
  private begin(def: Trick, key: Key, way = 0) {
    const walk = isWalk(def.id), name = this.fakie && !walk ? `Fakie ${def.name}` : def.name;
    this.trick = { def, key, t: 0, w: 0, out: false, reps: 1, side: way || (Math.abs(this.pad.dx) > 0.3 ? Math.sign(this.pad.dx) : 1), rate: 1 };
    if (walk) this.walk = 0; if (this.bal && def.kick) this.bal.v += def.kick;
    // A key that just aimed this trick shouldn't also tip the bike: it counts as throttle or brake again once it's been let go.
    if (this.bal && this.pad.tied) { if (this.pad.dy < -0.4) this.bal.oldBrk = true; else if (this.pad.dy > 0.4) this.bal.oldThr = true; }
    this.combo.add(name, def.pts * (this.fakie && !walk ? 1.2 : 1)); if (this.mode === 'air' || this.mode === 'vert') this.air.tricks++;
    this.emit({ k: 'trick', name });
  }
  /** Can a move still be finished before the wheels touch down? */
  private fits(sec: number) { return sec / HURRY < this.air.ttl - 0.05; }
  private tricks(dt: number) {
    const p = this.pad, t = this.trick, airborne = this.mode === 'air' || this.mode === 'vert', b = this.bal && !this.bal.end ? this.bal : null;
    if (this.ask && (this.ask.t -= dt) <= 0) this.ask = null;
    if (t) {
      // Hurry along when there is only just room, so a flip that starts always comes all the way round.
      if (airborne && t.def.dur && !t.out) t.rate = clamp((t.def.dur - t.t) / Math.max(0.04, this.air.ttl - 0.05), 1, HURRY);
      t.t += dt * t.rate;
      if (t.def.dur) {
        if (t.out) t.w = Math.max(0, t.w - dt / 0.12); else t.w = Math.min(1, t.w + dt / 0.1);
        if (t.def.half && !t.out) this.yaw = -t.side * Math.PI * easeInOut(sat(t.t / t.def.dur));
        if (t.t >= t.def.dur || (t.out && t.w <= 0)) { this.release(t); this.trick = null; }
        // Tap again late in the move to go round once more.
        else if (airborne && !t.out && this.hitKey(t.key) && t.t > t.def.dur * 0.35 && t.reps < 3 && this.fits(t.def.dur * 2 - t.t)) {
          const l = this.combo.links[this.combo.links.length - 1]; t.reps++; t.t -= t.def.dur; l.name = `${['', '', 'Double', 'Triple'][t.reps]} ${t.reps > 2 ? l.name.replace('Double ', '') : l.name}`; this.combo.base += t.def.pts * 1.4; this.combo.mult++; this.emit({ k: 'trick', name: l.name });
        }
      } else {
        const walk = isWalk(t.def.id);
        // Pull back in on its own just before touchdown.
        if (!t.out && (!p[t.key] || (airborne && this.air.ttl < 0.2))) { this.release(t); if (walk && this.mode === 'ground') this.speed = Math.max(Math.abs(this.speed), 6.5) * (this.fakie ? -1 : 1); }
        t.w = t.out ? Math.max(0, t.w - dt / 0.17) : Math.min(1, t.w + dt / (walk ? 0.3 : 0.17));
        if (!t.out) this.combo.hold(this.combo.links[this.combo.links.length - 1]?.name ?? t.def.name, t.def.rate! * dt);
        if (t.def.id === 'vampwalk' && !t.out) { // end over end: half a turn one way, half a turn back
          this.walk += dt * 1.55 * smooth(0.05, 0.4, t.t); const k = Math.floor(this.walk), e = smooth(0.06, 0.94, this.walk - k); this.yaw = Math.PI * (k % 2 ? 1 - e : e);
        }
        if (t.out && t.w <= 0) this.trick = null;
      }
    }
    if (this.trick && !(this.trick.out && this.trick.w < 0.5)) return;
    if (airborne) {
      if (this.air.ttl > 8 && this.mode === 'air') this.predict(); // pressed on the very step we left the ground
      const ask = this.ask; if (ask) { this.ask = null; const d = pick(AIR[ask.key], ask.dir); if (!d.dur || this.fits(d.dur)) this.begin(d, ask.key, ask.dir === 'l' ? -1 : 1); return; }
      if (this.air.ttl < 0.16 && this.air.t > 0.1) return;
      const k = TRICK_KEYS.find((q) => this.hitKey(q)) ?? (this.air.t < 0.05 && p.style ? 'style' : undefined); if (!k) return;
      const d = pick(AIR[k], this.dir()); if (!d.dur || this.fits(d.dur)) this.begin(d, k);
    } else if (b) {
      if (b.t < 0.18) return; const k = TRICK_KEYS.find((q) => this.hitKey(q)), m = k && (b.kind === 'stoppie' ? STOPPIE : WHEELIE)[k];
      if (m) this.begin(pick(m, k === 'vamp' ? this.vampDir() : this.dir()), k);
    } else if (this.mode === 'ground' && !this.kick) {
      if (this.hitKey('turn')) { this.revert(); return; }
      // Any bike trick asked for on the ground brings its own hop. On a wall it waits for the lip.
      const k = (['bflip', 'fflip', 'whip', 'flick'] as const).find((q) => this.hitKey(q)); if (!k) return;
      const up = k === 'bflip' || k === 'fflip' ? 8.3 : 6.4; this.ask = { key: k, dir: this.dir(true), t: 0.8 };
      if (this.n.y > 0.62) { const c = this.crouch; this.crouch = 0; this.leave(up + 1.2 * c); this.emit({ k: 'hop', power: 0.7 + 0.3 * c }); }
    }
  }

  // ------------------------------------------------------------------ scoring and the world
  private bank() {
    const c = this.combo; this.bankIn = -1; if (!c.active) return;
    const total = c.value; this.score += total; this.bestCombo = Math.max(this.bestCombo, total);
    this.charge = Math.min(1, this.charge + Math.min(0.6, total / 9000 + 0.03 * c.mult));
    this.emit({ k: 'bank', total, base: Math.round(c.base), mult: c.mult }); c.clear();
  }
  private checkGaps(from: Vector3, to: Vector3) {
    for (const g of this.level.gaps) if (inZone(g.from, from) && inZone(g.to, to)) {
      const first = !this.gapsHit.has(g.name); this.gapsHit.add(g.name);
      this.combo.add(g.name, g.pts, true); this.emit({ k: 'gap', name: g.name, pts: g.pts, first });
    }
  }
  private pickups() {
    if (this.coilCool <= 0) this.level.coils.forEach((c, i) => {
      _v.subVectors(this.pos, c.p); const along = _v.dot(c.dir);
      if (Math.abs(along) > 1 || _v.lengthSq() > (c.r + 0.8) ** 2) return;
      this.coilCool = 0.45; if (this.vel.dot(c.dir) > 0 && this.mode === 'ground') this.speed = (Math.max(Math.abs(this.speed), 20) + 1.5) * (Math.sign(this.speed) || 1);
      this.charge = Math.min(1, this.charge + 0.08); this.emit({ k: 'coil', i });
    });
    this.level.cells.forEach((c, i) => {
      if (this.cells[i] || _v.copy(this.pos).addScaledVector(this.n, 0.9).distanceToSquared(c) > 4.4) return;
      this.cells[i] = true; this.charge = 1; this.emit({ k: 'cell', i, left: this.cells.filter((x) => !x).length });
    });
  }
  private edges() {
    const p = this.pos, wet = p.y < this.level.waterY + 0.1 && p.z < 90 - Math.sqrt(Math.max(0, 156.2 ** 2 - Math.min(p.x * p.x, 156 ** 2)));
    if (wet) { this.emit({ k: 'splash' }); this.crash('IN THE DRINK', UP); this.bail.t = 0.9; }
    else if (p.y < -8 || p.y > 120 || Math.abs(p.x) > 150 || p.z > 140) this.recover();
  }
  /** Everything on the table is gone. */
  private crash(why: string, away: Vector3) {
    if (this.mode === 'bail') return;
    if (this.grind) this.emit({ k: 'grindEnd' });
    this.vel.addScaledVector(away, 1.5);
    this.mode = 'bail'; this.bail.t = 0; this.bail.why = why; this.bankIn = -1; this.grind = null; this.vert = null; this.kick = this.pivot = null; this.railCool = 0; this.slide = 0; this.load = 0;
    const lost = this.combo.value; this.combo.clear(); this.charge *= 0.6;
    if (this.bal) this.bestWheelie = Math.max(this.bestWheelie, this.bal.dist);
    this.bal = null; this.trick = null; this.ask = null; this.yaw = 0; this.fakie = this.rev = false;
    this.emit({ k: 'bail', why }); if (lost) this.emit({ k: 'drop', lost });
  }
  /** The player asked to be put back. Costs the combo. */
  unstick() { const lost = this.combo.value; this.combo.clear(); if (lost) this.emit({ k: 'drop', lost }); if (this.grind) this.emit({ k: 'grindEnd' }); this.recover(); }
  private recover() {
    this.reset(_v.copy(this.safe.pos), _w.copy(this.safe.fwd)); this.speed = 3; this.emit({ k: 'respawn' });
  }
}

const near = (r: Rail, p: Vector3, m: number) => p.x > r.min.x - m && p.x < r.max.x + m && p.y > r.min.y - m && p.y < r.max.y + m && p.z > r.min.z - m && p.z < r.max.z + m;
