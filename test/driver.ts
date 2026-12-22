/** Headless rider used by the tests: steers at waypoints and balances wheelies like a competent player would. */
import { Vector3 } from 'three';
import { V, clamp, projectOnPlane, signedAngle } from '../src/core/math';
import { tune } from '../src/actors/garage';
import { DT, Sim, newPad, type Ev, type Pad } from '../src/game/sim';
import { buildLevel } from '../src/world/level';

export const level = buildLevel();

export class Driver {
  events: { t: number; e: Ev }[] = [];
  sim: Sim;
  pad: Pad = newPad();
  constructor(spawn = 0) { this.sim = new Sim(level, (e) => this.events.push({ t: this.sim?.time ?? 0, e })); this.sim.spawn(spawn); if (process.env.BIKE) this.sim.tune = tune(process.env.BIKE); /* BIKE=sunday npm test rides the whole suite on that one */ }
  place(p: Vector3, dir: Vector3, speed: number) { const s = this.sim as any; s.reset(p, dir.clone().normalize()); this.sim.speed = speed; }
  steerTo(t: Vector3) {
    const s = this.sim, d = projectOnPlane(V().subVectors(t, s.pos), s.n);
    if (d.lengthSq() < 0.01) return 0;
    return clamp(-signedAngle(s.fwd, d.normalize(), s.n) * 2.4, -1, 1);
  }
  /** Run for `sec` seconds; `fn` edits the pad each step and may return true to stop early. */
  run(sec: number, fn: (p: Pad, t: number) => boolean | void = () => {}) {
    const n = Math.round(sec / DT);
    for (let i = 0; i < n; i++) { if (fn(this.pad, i * DT)) return i * DT; this.sim.step(this.pad); this.check(); }
    return sec;
  }
  /** Throttle toward a series of points. Returns false if one is not reached in time. */
  route(points: Vector3[], each = 12, near = 3, thr = 1) {
    for (const [i, q] of points.entries()) {
      let ok = false;
      this.run(each, (p) => { p.thr = thr; p.steer = this.steerTo(q); const d = V().subVectors(q, this.sim.pos); d.y *= 0.4; if (d.length() < near) { ok = true; return true; } });
      if (!ok) return i;
    }
    return -1;
  }
  /** Hold a wheelie near its balance point with throttle and brake. */
  balance(p: Pad, aim = 0) {
    const b = this.sim.bal; p.thr = p.brk = 0; if (!b) return;
    const u = clamp((aim - b.a) * 2.2 - b.v * 1.5, -1, 1); if (u > 0) p.thr = u; else p.brk = -u;
  }
  has(k: Ev['k']) { return this.events.filter((x) => x.e.k === k).map((x) => x.e as any); }
  check() {
    const s = this.sim;
    for (const v of [s.pos, s.vel, s.fwd, s.n]) if (!Number.isFinite(v.x + v.y + v.z)) throw new Error(`NaN at t=${s.time.toFixed(2)} mode=${s.mode}`);
  }
  get at() { const p = this.sim.pos; return `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) ${this.sim.mode} v=${this.sim.speed.toFixed(1)}`; }
}
