import '@fontsource-variable/big-shoulders-stencil';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { NeutralToneMapping, Scene, WebGLRenderer, type Object3D } from 'three';
import { Actor } from './actors/actor';
import { MODELS, mendRide, tune, type Ride } from './actors/garage';
import { B } from './actors/kit';
import { WHO, mend, type Look } from './actors/look';
import { newProbe } from './actors/mesh';
import { fonts } from './actors/print';
import { V, clamp, damp, wrapPi } from './core/math';
import { Sound } from './fx/audio';
import { Chase } from './fx/camera';
import { Effects } from './fx/effects';
import { Session, type Kind } from './game/session';
import { DT, Sim, newPad, type Ev, type Pad } from './game/sim';
import { canFull, isFull, onFull, toggleFull } from './ui/full';
import { Hud, fmt, type Item } from './ui/hud';
import { Input, type Act } from './ui/input';
import { Locker, type Host, type View } from './ui/locker';
import { Touch } from './ui/touch';
import { newHit } from './world/collide';
import { buildLevel } from './world/level';
import { buildWorld } from './world/view';

type State = 'title' | 'play' | 'pause' | 'over' | 'locker';
/** Where the rider stands while being dressed: up on the crest, facing the sun. */
const SPOT = { p: V(-14, 22, -58.2), a: -0.62 }, SAVE = 'loopout.look';
/** Let the page paint between the slow parts of loading. */
const breathe = () => new Promise((r) => setTimeout(r, 30));
const loading = (t: string) => { const e = document.getElementById('loadt'); if (e) e.textContent = t; return breathe(); };
const store = (() => { try { return window.localStorage; } catch { return null; } })();

class Game {
  readonly r: WebGLRenderer; readonly scene = new Scene(); readonly chase = new Chase(); readonly input = new Input(); readonly hud = new Hud(this.input); readonly fx = new Effects(); readonly sound = new Sound(); readonly probe = newProbe();
  sim!: Sim; private booth!: Sim; actor!: Actor; world!: Awaited<ReturnType<typeof buildWorld>>; ses!: Session; state: State = 'title';
  /** Tests drive the clock themselves. */
  manual = false;
  private acc = 0; private t = 0; private slow = 1; private slowT = 0; private last = 0; private ratio = 1; private frames: number[] = []; private span = 0;
  private p0 = V(); private n0 = V(0, 1, 0); private f0 = V(0, 0, 1); private p = V(); private n = V(0, 1, 0); private f = V(0, 0, 1);

  constructor() {
    this.r = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); this.r.toneMapping = NeutralToneMapping; this.r.domElement.className = 'gl'; document.getElementById('app')!.append(this.r.domElement);
  }
  async load() {
    await loading('Pouring concrete'); const level = buildLevel(); this.sim = new Sim(level, (e) => this.event(e)); this.booth = new Sim(level, undefined, this.sim.col);
    await loading('Letting the sun in'); this.world = await buildWorld(level, this.r); this.scene.add(this.world.group);
    await loading('Charging the bike'); const kept = this.kept(); await fonts(); this.actor = new Actor(this.world.sun, this.probe, kept.look, kept.ride); this.sim.tune = tune(kept.ride.id); this.scene.add(this.actor.group, this.fx.group); this.actor.onKnock = (v) => { this.sound.knock(v); if (v > 5) { this.chase.kick(Math.min(0.5, v * 0.03)); this.fx.parts.dust(this.actor.center, V(), 5, 2.5, [0.5, 0.47, 0.43], 0.3, 0.14); } };
    this.ses = new Session(store, (g) => { this.hud.goal(g); this.sound.play('goal'); });
    this.input.onAct = (a) => this.act(a); this.input.onHold = (a) => { if (this.locker && (a === 'thr' || a === 'brk' || a === 'left' || a === 'right')) this.locker.act(a, true); }; this.input.onAny = () => this.sound.unlock(); addEventListener('pointerdown', () => this.sound.unlock());
    addEventListener('resize', () => this.size()); document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.pause(); }); this.size(); if (matchMedia('(pointer: coarse)').matches) new Touch(this.hud.root, this.input);
    // Leaving full screen with Esc also swallows the key, so pause as if the game had seen it.
    onFull(() => { this.size(); if (!isFull() && !this.asked && this.state === 'play') this.pause(); this.asked = false; });
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) { this.still = 0; document.body.classList.remove('still'); } });
    this.title(); this.tick(1 / 60); this.warm(); this.draw();
  }
  /** Draw every object once into a corner of the canvas, so no shader has to be built in the middle of a run. */
  private warm() {
    const was: [Object3D, boolean, boolean][] = []; this.scene.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    this.r.setViewport(0, 0, 8, 8); this.draw(); for (const [o, v, c] of was) { o.visible = v; o.frustumCulled = c; } this.size();
  }
  size() { const w = innerWidth, h = innerHeight, cap = Math.sqrt(3.2e6 / (w * h)); this.r.setPixelRatio(Math.min(devicePixelRatio, 2, cap) * this.ratio); this.r.setSize(w, h, false); this.chase.cam.aspect = w / h; this.chase.frameRight(this.state === 'title', w, h); this.chase.cam.updateProjectionMatrix(); }

  // ------------------------------------------------------------------ states
  /** What was picked last time. */
  private kept(): { look: Look; ride: Ride } { let o: { look?: unknown; ride?: unknown } = {}; try { o = JSON.parse(store?.getItem(SAVE) ?? '{}') ?? {}; } catch { /* unreadable: start with the first of each */ } return { look: mend(o.look ?? null), ride: mendRide(o.ride) }; }
  private keep() { try { store?.setItem(SAVE, JSON.stringify({ look: this.actor.look, ride: this.actor.ride })); } catch { /* private mode */ } }
  private lockerItem(): Item { return { label: 'Rider and bike', note: `${WHO[this.actor.look.who].name}, on the ${MODELS[this.actor.ride.id].name}`, go: () => this.dressUp() }; }
  private locker: Locker | null = null; private from: State = 'title'; private seen: View = 'rider'; private turned = 0; private near = 1; private turnT = 0;
  /** Open the locker, from the title or from a paused run. */
  dressUp() {
    this.from = this.state; this.state = 'locker'; this.hud.close(); this.hud.root.classList.add('inmenu'); const b = this.booth; b.pos.copy(SPOT.p); b.fwd.set(Math.sin(SPOT.a), 0, Math.cos(SPOT.a)); b.n.set(0, 1, 0); if (b.col.ray(V().copy(SPOT.p).setY(SPOT.p.y + 2), V(0, -1, 0), 6, this.spotHit)) b.pos.copy(this.spotHit.p);
    this.turned = 0; this.near = 1; this.turnT = 0; const a = this.actor, bounce = (v: number) => a.land(v); a.reset(); this.chase.cut(); this.fx.group.visible = false;
    const host: Host = { get look() { return a.look; }, get ride() { return a.ride; }, wear: (l) => { a.wear(l); bounce(2.4); this.keep(); }, mount: (r) => { const same = r.id === a.ride.id; a.mount(r); this.sim.tune = tune(r.id); bounce(same ? 2 : 5); this.keep(); }, view: (v) => { if (v !== this.seen) { this.seen = v; this.turned = 0; } }, spin: (d) => { this.turned -= d; this.turnT = 0; }, zoom: (d) => { this.near = clamp(this.near * (d > 0 ? 1.12 : 0.89), 0.55, 1.5); }, done: () => this.dressed(), click: () => this.sound.play('tick') };
    this.locker = new Locker(this.hud.root, host);
  }
  private spotHit = newHit();
  private dressed() {
    this.locker?.close(); this.locker = null; this.input.flush(); this.fx.group.visible = true; this.actor.reset(); this.chase.cam.clearViewOffset(); if (this.from === 'title') { this.title(); return; }
    // back to the very moment the run was stopped at
    this.state = 'pause'; this.sync(); this.blend(); this.actor.update(this.sim, this.p, this.n, this.f, 1 / 60); this.world.light.update(this.actor.center, 1, this.probe); this.chase.yaw = Math.atan2(this.sim.fwd.x, this.sim.fwd.z); this.chase.cut(); this.chase.update(this.sim, this.actor.center, this.f, 1 / 60, 'play'); this.menuPause(); this.hud.nav(2);
  }
  /** The rider on the spot, and the camera on whatever is being changed. */
  private stand(dt: number) {
    const b = this.booth, a = this.actor, v = this.seen, J = a.rider.joint, c = V(), P: Record<View, [number, number, number, number]> = { rider: [0.62, 0.10, 3.7, 34], head: [0.42, 0.05, 1.62, 26], body: [0.50, 0.10, 2.3, 32], legs: [0.95, 0.12, 2.5, 32], feet: [1.05, 0.26, 1.9, 28], back: [Math.PI - 0.62, 0.16, 3.0, 34], bike: [1.10, 0.13, 3.55, 34] };
    a.update(b, b.pos, b.n, b.fwd, dt); this.world.light.update(a.center, dt, this.probe); this.turnT += dt;
    if (v === 'head') c.copy(J[B.head]).y += 0.10; else if (v === 'body') c.copy(J[B.chest]).y += 0.02; else if (v === 'back') c.copy(J[B.chest]).y -= 0.14; else c.copy(b.pos).y += v === 'rider' ? 0.92 : v === 'bike' ? 0.62 : v === 'legs' ? 0.62 : 0.26;
    const [yaw, el, dist, fov] = P[v], sway = Math.sin(this.turnT * 0.5) * (v === 'head' ? 0.20 : 0.26); this.chase.pose(c, SPOT.a + yaw + this.turned + sway, el, dist * this.near, fov, dt, innerWidth, innerHeight);
  }
  private modes(): Item[] { return [{ label: '2:00 run', note: this.ses.rec.score ? `Best ${fmt(this.ses.rec.score)}` : 'Score as much as you can', go: () => this.start('run') }, { label: 'Free ride', note: 'No clock', go: () => this.start('free') }]; }
  title() { this.state = 'title'; this.hud.hide(); this.sim.restart(); this.world.cells.reset(); this.actor.reset(); this.fx.clear(); this.chase.cut(); this.chase.frameRight(true, innerWidth, innerHeight); this.sync(); for (let i = 0; i < 150; i++) this.show(1 / 60); this.hud.open([...this.modes(), this.lockerItem(), { label: 'Controls', go: () => this.controls(() => this.title()) }, ...this.fullItem()], { logo: true, fine: 'Slackwater Dam. Wheelie it, grind it, vamp walk it.' }); }
  start(kind: Kind) { this.chase.frameRight(false, 1, 1); this.sim.restart(); this.world.cells.reset(); this.ses.start(kind); this.actor.reset(); this.fx.clear(); this.chase.yaw = Math.atan2(this.sim.fwd.x, this.sim.fwd.z); this.chase.cut(); this.sync(); this.hud.close(); this.hud.begin(this.ses); this.state = 'play'; this.slow = 1; this.slowT = 0; this.sound.unlock(); this.sound.play('start'); }
  pause() { if (this.state !== 'play') return; this.state = 'pause'; this.menuPause(); }
  private menuPause() { this.hud.open([{ label: 'Keep riding', go: () => this.resume() }, { label: 'Restart', go: () => this.start(this.ses.kind) }, this.lockerItem(), { label: 'Controls', go: () => this.controls(() => this.menuPause()) }, { label: `Music: ${this.sound.music ? 'on' : 'off'}`, go: () => { this.sound.toggleMusic(); this.menuPause(); this.hud.nav(4); } }, ...this.fullItem(), { label: 'Quit to title', go: () => this.title() }], { dim: true, html: `<h2>Paused</h2>${this.goalList()}` }); }
  resume() { this.hud.close(); this.state = 'play'; }
  private goalList() { return `<div class="list">${this.ses.goals.map((g) => `<span class="${g.done ? 'done' : ''}">${g.text}</span>`).join('')}</div>`; }
  private controls(back: () => void) { this.hud.open([{ label: 'Back', go: back }], { dim: true, html: Hud.controls(this.input.device) }); }
  private finish() { this.state = 'over'; this.sound.play('buzzer'); const s = this.sim, b = this.ses.beat; this.hud.hide(); this.hud.open([{ label: 'Go again', go: () => this.start('run') }, { label: 'Free ride', go: () => this.start('free') }, { label: 'Title', go: () => this.title() }], { dim: true, html: `<h2>${b.score ? 'New best' : 'Time'}</h2><div class="stats"><span>Score</span><span class="num big">${fmt(s.score)}</span><span>Best combo${b.combo ? ' (record)' : ''}</span><span class="num">${fmt(s.bestCombo)}</span><span>Longest wheelie</span><span class="num">${Math.round(s.bestWheelie)} m</span><span>Gaps</span><span class="num">${s.gapsHit.size} of ${s.level.gaps.length}</span></div>${this.goalList()}` }); }

  private asked = false; private still = 0;
  private async full() { this.asked = isFull(); const r = await toggleFull(); if (r === 'tab') this.hud.tell('Opened in its own tab'); if (r === 'failed') this.hud.tell('Full screen is blocked here'); }
  private fullItem(): Item[] { const c = canFull(); return c === 'no' ? [] : [c === 'tab' ? { label: 'Full screen', note: 'Opens in its own tab, this page blocks it here', go: () => void this.full() } : { label: () => `Full screen: ${isFull() ? 'on' : 'off'}`, go: () => void this.full() }]; }
  private act(a: Act) {
    if (a === 'full') { void this.full(); return; }
    if (a === 'mute') { this.sound.toggleMusic(); this.hud.tell(this.sound.music ? 'Music on' : 'Music off'); return; }
    if (this.locker) { this.locker.act(a); return; }
    if (this.hud.inMenu) { if (a === 'thr') { this.hud.nav(-1); this.sound.play('tick'); } else if (a === 'brk') { this.hud.nav(1); this.sound.play('tick'); } else if (a === 'hop' || a === 'ok') { this.hud.choose(); this.input.flush(); } else if ((a === 'pause' || a === 'back') && !this.hud.back() && this.state === 'pause') this.resume(); return; }
    if (a === 'pause') this.pause(); if (a === 'reset' && this.state === 'play') { this.sim.unstick(); this.sync(); this.chase.yaw = Math.atan2(this.sim.fwd.x, this.sim.fwd.z); this.chase.cut(); }
  }
  private event(e: Ev) {
    if (!this.actor || this.state !== 'play') return; const s = this.sim;
    this.hud.event(e, s); this.ses.event(e, s); this.fx.event(e, s, this.actor); this.sound.event(e, s);
    if (e.k === 'land') { this.actor.land(e.impact); if (e.impact > 7) this.chase.kick(Math.min(0.55, (e.impact - 6) * 0.045)); }
    if (e.k === 'wheelie' || e.k === 'hop' || e.k === 'lip' || e.k === 'grindEnd') this.input.newPhrase();
    if (e.k === 'bail') { this.slow = 0.28; this.slowT = 0.32; this.chase.kick(0.6); } if (e.k === 'coil') { this.world.coils.fire(e.i); this.chase.kick(0.25); } if (e.k === 'cell') this.world.cells.take(e.i);
    if (e.k === 'respawn') { this.sync(); this.chase.yaw = Math.atan2(s.fwd.x, s.fwd.z); this.chase.cut(); }
  }
  /** Forget the previous step so nothing is blended across a teleport. */
  private sync() { const s = this.sim; this.p0.copy(s.pos); this.n0.copy(s.n); this.f0.copy(s.fwd); this.acc = 0; }

  /** Behind the title, the rider vamp walks along the crest for as long as you leave him to it. */
  private demo = newPad();
  private show(dt: number) {
    const s = this.sim, p = this.demo, b = s.bal, a = Math.atan2(s.pos.x, 90 - s.pos.z), r = Math.hypot(s.pos.x, 90 - s.pos.z);
    if (s.mode !== 'ground' || a > 0.62) { s.restart(); this.actor.reset(); this.chase.cut(); }
    const want = Math.atan2(Math.cos(a), Math.sin(a)) + (r - 149.4) * 0.05, e = wrapPi(want - Math.atan2(s.fwd.x, s.fwd.z)); // stay in the middle of the road
    p.steer = clamp(-e * 3, -1, 1); p.wheelie = p.vamp = true; p.thr = p.brk = 0; if (b) { b.t = Math.min(b.t, 2.5); const u = clamp((0.1 - b.a) * 2.2 - b.v * 1.5, -1, 1); if (u > 0) p.thr = u; else p.brk = -u; } else if (s.time > 0.2) p.vamp = false; if (!b) p.wheelie = p.vamp = Math.floor(s.time * 8) % 2 === 1;
    this.advance(dt, p); this.t += dt; this.blend(); this.actor.update(s, this.p, this.n, this.f, dt);
  }
  private advance(dt: number, pad: Pad) { const s = this.sim; this.acc += dt; while (this.acc >= DT) { this.p0.copy(s.pos); this.n0.copy(s.n); this.f0.copy(s.fwd); this.acc -= DT; const j = s.jolt; s.step(pad); if (this.p0.distanceToSquared(s.pos) > 4) this.sync(); else if (s.jolt !== j) this.f0.copy(s.fwd); } }
  /** Where the bike is between two simulation steps. */
  private blend() { const s = this.sim, k = clamp(this.acc / DT, 0, 1); this.p.lerpVectors(this.p0, s.pos, k); this.n.lerpVectors(this.n0, s.n, k).normalize(); this.f.lerpVectors(this.f0, s.fwd, k); if (this.f.lengthSq() < 0.01) this.f.copy(s.fwd); this.f.normalize(); }

  // ------------------------------------------------------------------ frame
  tick(real: number, forced?: Pad) {
    const s = this.sim, live = this.state === 'play'; this.t += real; const pad = forced ?? this.input.read();
    if (this.slowT > 0) this.slowT -= real; else this.slow = damp(this.slow, 1, 7, real); const dt = live ? real * this.slow : this.state === 'title' ? real : 0; if (this.state === 'locker') this.stand(real);
    if (live) { const was = s.mode; this.advance(dt, pad); this.blend(); if (s.mode !== was && (s.mode === 'air' || s.mode === 'vert')) this.input.newPhrase(); if (this.ses.tick(s, dt)) this.finish(); }
    if (dt > 0) {
      if (live) this.actor.update(s, this.p, this.n, this.f, dt); else this.show(dt); this.world.light.update(this.actor.center, dt, this.probe);
      this.chase.update(s, this.actor.center, this.f, dt, this.state === 'title' ? 'title' : 'play'); this.fx.frame(s, this.actor, this.n, this.f, this.probe.open.value, this.chase.cam.position, dt);
    }
    if (live && (this.still += real) > 1.6) document.body.classList.add('still'); else if (!live) document.body.classList.remove('still');
    this.world.update(this.t, real); this.sound.frame(s, live, real);
    if (live) { const c = V().copy(this.actor.center), d = c.distanceTo(this.chase.cam.position); c.project(this.chase.cam); const h = innerHeight, px = (2 / (2 * Math.tan((this.chase.cam.fov * Math.PI) / 360) * d)) * h; this.hud.frame(s, this.ses, { x: (c.x * 0.5 + 0.5) * innerWidth + Math.max(0, px - h * 0.4) * 0.22, y: (0.5 - c.y * 0.5) * h - (s.grind ? px * 0.10 : 0), k: clamp(px / (h * 0.36), 0.7, 1.15) }, real); }
  }
  draw() { this.scene.updateMatrixWorld(); this.world.sun.renderActors(this.r, this.actor.center, [this.actor.group]); this.r.render(this.scene, this.chase.cam); }

  run() {
    this.last = performance.now(); const loop = (now: number) => { requestAnimationFrame(loop); if (this.manual) { this.last = now; return; } const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now; this.tick(dt); this.quality(dt); this.draw(); }; requestAnimationFrame(loop);
  }
  /** Trade sharpness for smoothness on slower machines. Resizing wipes the canvas, so this comes before drawing. */
  private quality(dt: number) {
    if (document.hidden) return; const f = this.frames; f.push(dt); this.span += dt;
    if (f.length < 50 && (this.span < 1.5 || f.length < 8)) return; // a median, so one hitch never counts
    const med = f.sort((a, b) => a - b)[f.length >> 1]; this.frames = []; this.span = 0;
    if (med > 1 / 48 && this.ratio > 0.45) { this.ratio = Math.max(0.45, this.ratio * (med > 1 / 20 ? 0.6 : 0.84)); this.size(); }
  }
}

const game = new Game();
Object.assign(window, { game });
game.load().then(() => { document.getElementById('load')?.remove(); game.run(); Object.assign(window, { ready: true }); }).catch((e) => { console.error(e); const t = document.getElementById('loadt'); if (t) t.textContent = `Could not start: ${e?.message ?? e}`; });
// Fixed viewpoints for screenshots.
Object.assign(window, { shot: (p: number[], t: number[], fov = 66) => { const c = game.chase.cam; c.fov = fov; c.updateProjectionMatrix(); c.position.fromArray(p); c.up.set(0, 1, 0); c.lookAt(t[0], t[1], t[2]); game.draw(); game.r.getContext().finish(); return game.r.info.render; } });
