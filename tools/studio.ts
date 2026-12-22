/** Contact sheets of the bike and rider on their own: open /tools/studio.html on the dev server. */
import { Box3, BufferAttribute, BufferGeometry, Color, Mesh, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer } from 'three';
import { V } from '../src/core/math';
import { Actor } from '../src/actors/actor';
import { BIKES, ride } from '../src/actors/garage';
import { WHO, dress, shuffle, type Look, type Slot } from '../src/actors/look';
import { fonts } from '../src/actors/print';
import { newProbe } from '../src/actors/mesh';
import { B } from '../src/actors/kit';
import { BIND } from '../src/actors/rider';
import { Sim } from '../src/game/sim';
import { ALL, GRINDS, isWalk } from '../src/game/tricks';
import { buildLevel } from '../src/world/level';
import { SHADOW_GLSL, SKY_GLSL, Sun } from '../src/world/light';

const r = new WebGLRenderer({ antialias: true, alpha: true }); r.toneMapping = NeutralToneMapping; r.setSize(innerWidth, innerHeight); r.autoClear = false; document.getElementById('app')!.append(r.domElement);
const scene = new Scene(), cam = new PerspectiveCamera(30, 1, 0.05, 200), sun = new Sun(256), g = new BufferGeometry();
g.setAttribute('position', new BufferAttribute(new Float32Array([0, -500, 0, 1, -500, 0, 0, -500, 1]), 3)); g.setIndex([0, 1, 2]); sun.renderStatic(r, g, V(-20, -2, -20), V(20, 20, 20));
const floor = new Mesh(new PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new ShaderMaterial({ uniforms: sun.uniforms, vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.0); }', fragmentShader: `varying vec3 vW; ${SKY_GLSL} ${SHADOW_GLSL} void main(){ gl_FragColor = vec4(vec3(0.42,0.40,0.37) * (SUN_COL * SUN_DIR.y * sunShadow(vW, vec3(0.0,1.0,0.0)) + vec3(0.3,0.33,0.38)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); scene.add(floor);
await fonts();
const actor = new Actor(sun, newProbe()), sim = new Sim(buildLevel()); scene.add(actor.group);
export interface Shot { id?: string; ph?: number; mode?: 'ground' | 'air' | 'grind'; bal?: number; stoppie?: boolean; steer?: number; speed?: number; crouch?: number; side?: number; run?: number; grind?: string; land?: number; bail?: boolean; yaw?: number; back?: boolean; /** A character, and pieces that differ from what they come in: [id, colour, label, all over]. */ who?: string; wear?: Partial<Record<Slot, [id: string, c?: number, l?: string, all?: boolean]>>; skin?: number; /** Turned to face this way, radians. */ turn?: number; /** Just stand there. */ stand?: boolean; /** Somebody at random, the same for the same number. */ rnd?: number; /** Which bike, and which of its paints. */ bike?: string; paint?: number; /** Bike only. */ alone?: boolean }
let worn = '', rode = '';
function clothe(o: Shot) {
  const key = JSON.stringify([o.who, o.wear, o.skin, o.rnd]); if (key === worn) return; worn = key; let l: Look = dress(o.who ?? 'vesper');
  if (o.rnd !== undefined) { const m = Math.random; let z = o.rnd * 7919 + 1; Math.random = () => (z = (z * 16807) % 2147483647) / 2147483647; l = shuffle(o.who); Math.random = m; console.log(o.rnd, Object.entries(l).map(([k, v]) => (typeof v === 'object' ? `${k}:${v.id}${v.l && '/' + v.l}${v.all ? '*' : ''}` : v)).join(' ')); } if (o.skin !== undefined) l.skin = o.skin;
  for (const [s, v] of Object.entries(o.wear ?? {})) { const [id, c, lb, all] = v!, p = l[s as Slot]; l[s as Slot] = { id, c: c ?? p.c, l: lb ?? '', all: all ?? false }; } const t = performance.now(); actor.wear(l); console.log(o.who ?? 'vesper', Math.round(performance.now() - t), 'ms', actor.rider.tris, 'tris', actor.rider.bones.length, 'bones');
}
function put(o: Shot) {
  clothe(o); const k = `${o.bike ?? 'stray'}/${o.paint ?? 0}`; if (k !== rode) { rode = k; const t = performance.now(); actor.mount(ride(o.bike ?? 'stray', o.paint)); console.log(k, Math.round(performance.now() - t), 'ms', Math.round(actor.bike.tris), 'tris'); }
  sim.spawn(1); actor.reset(); const t = o.id ? ALL[o.id] : undefined, wheel = o.bal !== undefined || (o.id?.startsWith('w-') || isWalk(o.id));
  sim.mode = o.mode ?? (t && !wheel && !o.stoppie ? 'air' : 'ground'); sim.speed = o.speed ?? (isWalk(o.id) ? 1.6 : 8); sim.steer = o.steer ?? 0; sim.crouch = o.crouch ?? 0; sim.n.set(0, 1, 0); sim.fwd.set(0, 0, 1); sim.vel.set(0, 0, sim.speed); actor.cape.breeze.set(0, 0, -sim.speed);
  sim.bal = wheel || o.stoppie ? { kind: o.stoppie ? 'stoppie' : 'wheelie', a: o.bal ?? 0, v: 0, t: 1, dist: 0, w: 1, end: false, oldThr: false, oldBrk: false } : null;
  sim.grind = o.grind ? { rail: sim.level.rails[0], s: 1, dir: 1, face: 1, swap: 0, v: 8, b: o.bal ?? 0.1, vb: 0, t: 1, type: Object.values(GRINDS).find((x) => x.id === o.grind)!, cross: 0, snap: V(0.2, 0, 0) } : null; if (o.grind) { sim.mode = 'grind'; sim.bal = null; sim.grind!.t = 0.01; }
  sim.trick = null; sim.fakie = !!o.back; if (o.back) sim.speed = -Math.abs(sim.speed); sim.yaw = 0; sim.walk = (o.yaw ?? 0) < 0 ? 1.5 : 0.5; const dt = 1 / 60, y = o.mode === 'air' || sim.mode === 'air' ? 0.35 : o.grind ? 0.6 : 0, p = V(0, y, 0), n = V(0, 1, 0), f = V(Math.sin(o.turn ?? 0), 0, Math.cos(o.turn ?? 0)), end = o.run ?? 0.9; if (o.stand) { sim.speed = 0; sim.vel.set(0, 0, 0); actor.cape.breeze.set(0.4, 0, -0.6); }
  for (let k = 0; k < end; k += dt) {
    if (o.bail && k > 0.3) { sim.mode = 'bail'; sim.pos.copy(sim.level.spawns[1].pos); }
    if (t) { const left = end - k, dur = t.dur; if (dur) { const at = (o.ph ?? 0.5) * dur - left; sim.trick = at > 0 ? { def: t, key: 'flick' as const, t: at, w: Math.min(1, at / 0.1), out: false, rate: 1, reps: 1, side: o.side ?? 1 } : null; } else sim.trick = { def: t, key: 'style' as const, t: k, w: Math.min(1, k / 0.3), out: false, rate: 1, reps: 1, side: o.side ?? 1 }; }
    if (o.yaw) sim.yaw = Math.abs(o.yaw) * (t?.half ? -1 : 1); if (sim.grind) sim.grind.t += dt; if (o.land && Math.abs(end - k - 0.09) < dt / 2) actor.land(o.land);
    actor.update(sim, p, n, f, dt);
  }
}
/** One picture of everybody's head, or of every bike, on a clear ground: the sheets in `src/ui` that the locker shows. */
function stamps(kind: 'faces' | 'bikes', S = 352) {
  const list = kind === 'faces' ? Object.keys(WHO) : BIKES, cols = kind === 'faces' ? 6 : 4, w = kind === 'faces' ? S : S * 1.5, rows = Math.ceil(list.length / cols), H = rows * S; r.setPixelRatio(1); r.setSize(cols * w, H); r.setScissorTest(true); floor.visible = false; r.setClearColor(0, 0);
  list.forEach((id, i) => {
    put(kind === 'faces' ? { who: id, stand: true } : { bike: id, stand: true, alone: true, run: 0.3 }); const face = kind === 'faces'; actor.rider.mesh.visible = face; actor.bike.root.visible = !face; actor.cape.mesh.visible = false; scene.updateMatrixWorld(true); sun.renderActors(r, V(0, 0.9, 0), [actor.group]); scene.add(actor.group);
    const x = (i % cols) * w, y = H - (Math.floor(i / cols) + 1) * S; r.setViewport(x, y, w, S); r.setScissor(x, y, w, S); r.clear(); cam.aspect = w / S; const c = V();
    if (face) { // fit whatever hangs from the head bone
      const g = actor.rider.mesh.geometry, P = g.getAttribute('position'), I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), m = actor.rider.bones[B.head].matrixWorld, box = new Box3(), p = V(); for (let k = 0; k < P.count; k++) if (I.getX(k) === B.head && W.getX(k) > 0.6) box.expandByPoint(p.fromBufferAttribute(P, k).sub(BIND[B.head]).applyMatrix4(m));
      box.getCenter(c); const h = Math.min(0.40, Math.max(0.27, box.max.y - box.min.y, (box.max.x - box.min.x) * 0.94)); c.y = Math.max(c.y - 0.01, box.max.y - h * 0.56 - 0.02) - (box.max.y - box.min.y > 0.42 ? 0.05 : 0); cam.fov = 18; const d = (h * 0.60) / Math.tan((9 * Math.PI) / 180); cam.position.copy(c).add(V(0.34, 0.06, 0.94).normalize().multiplyScalar(d));
    } else { c.set(0, 0.555, 0.01); cam.fov = 19; cam.position.copy(c).add(V(-1, 0.13, 0.36).normalize().multiplyScalar(4.05 + Math.max(0, actor.bike.g.wb - 1.3) * 2.2)); }
    cam.updateProjectionMatrix(); cam.lookAt(c); r.render(scene, cam);
  }); actor.bike.root.visible = true;
  return r.domElement.toDataURL('image/png');
}
Object.assign(window, { ready: true, stamps, sim, actor, WHO, BIKES, shuffle, sheet(list: Shot[], cols: number, dir: number[], look: number[], fov = 24) {
  const W = r.domElement.width, Hh = r.domElement.height, rows = Math.ceil(list.length / cols), w = W / cols, h = Hh / rows; r.setScissorTest(true);
  list.forEach((o, i) => {
    put(o); actor.rider.mesh.visible = !o.alone; actor.cape.mesh.visible = !o.alone && actor.look.back.id === 'cape'; scene.updateMatrixWorld(true); const kids = [actor.group]; sun.renderActors(r, V(0, 0.9, 0), kids); scene.add(actor.group);
    const x = (i % cols) * w, y = Hh - (Math.floor(i / cols) + 1) * h; r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.setClearColor(new Color(0.36, 0.42, 0.50)); r.clear(); cam.aspect = w / h; cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(dir[0], dir[1], dir[2]); cam.lookAt(look[0], look[1], look[2]); r.render(scene, cam);
  });
  r.getContext().finish();
} });
