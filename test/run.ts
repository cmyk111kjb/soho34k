/** `npm test`: plays the real simulation headless and checks that the things the game promises can actually be done. */
import { readFileSync } from 'node:fs';
import type { BufferGeometry, Vector3 } from 'three';
import { wheel, measure } from '../src/actors/bike';
import { BIKES, MODELS, mendRide, ride, tune } from '../src/actors/garage';
import { SLOTS, WHO, choices, dress, hides, mend, same, shuffle } from '../src/actors/look';
import { assemble } from '../src/actors/models';
import { build } from '../src/actors/rider';
import { V, clamp, rng } from '../src/core/math';
import { Combo } from '../src/game/combo';
import { RUN_TIME, Session } from '../src/game/session';
import { DT, type Pad } from '../src/game/sim';
import { AIR, GRINDS, TRICK_KEYS, VAMP, WHEELIE, type Dir, type Key, type Trick } from '../src/game/tricks';
import { Collider, newHit } from '../src/world/collide';
import { offsetPath } from '../src/world/geo';
import { buildStatics } from '../src/world/statics';
import { Driver, level } from './driver';

const tests: [string, () => void][] = [], test = (name: string, fn: () => void) => tests.push([name, fn]);
const ok = (v: unknown, why: string) => { if (!v) throw new Error(why); };
const DIR: Record<Dir, [number, number]> = { n: [0, 0], u: [0, 1], d: [0, -1], l: [-1, 0], r: [1, 0] };
const bails = (d: Driver) => d.has('bail').map((e) => e.why as string);
const done = (d: Driver, name: string) => d.has('trick').some((e) => e.name === name);

/** Carve up the west quarter pipe of the basin and return just after leaving the lip, with about 1.7 s in hand. */
const lip = (v = 15) => { const d = new Driver(1); d.place(V(-14, 0, 10), V(-1, 0, 0.1), v); d.run(4, (p) => { p.thr = 1; return d.sim.mode === 'vert'; }); ok(d.sim.mode === 'vert', `never left the lip: ${d.at}`); d.run(0.1, (p) => { p.thr = 0; }); return d; };
/** Front wheel up on the crest road at 9 m/s. */
const wheelie = (v = 9) => { const d = new Driver(0); d.sim.speed = v; d.run(0.8, (p) => { p.wheelie = true; d.balance(p); }); ok(d.sim.bal, 'front never came up'); return d; };
const clearKeys = (p: Pad) => { for (const k of TRICK_KEYS) p[k] = false; p.grind = p.hop = false; p.dx = p.dy = 0; };
const names = (d: Driver) => d.has('trick').map((e) => e.name as string).join(', ');
/** Rolling along the open basin floor. */
const flat = (v = 10) => { const d = new Driver(1); d.place(V(-24, 0, -36), V(0.35, 0, 1), v); return d; };

for (const key of TRICK_KEYS) for (const [dir, def] of Object.entries(AIR[key]) as [Dir, Trick][]) test(`air: ${def.name} (${key} ${dir})`, () => {
  const d = lip(); d.run(3, (p, t) => { clearKeys(p); [p.dx, p.dy] = DIR[dir]; p[key] = t < (def.dur ? 0.1 : 0.6); return d.sim.mode === 'ground' || d.sim.mode === 'bail'; });
  d.run(0.6, clearKeys); ok(!bails(d).length, bails(d)[0]); ok(done(d, def.name), `did ${names(d)}`); ok(d.has('bank')[0]?.total >= def.pts, 'nothing banked');
});
test('air: a second tap doubles the barspin', () => { const d = lip(); d.run(3, (p, t) => { clearKeys(p); p.flick = t < 0.08 || (t > 0.3 && t < 0.4); return d.sim.mode === 'ground'; }); ok(done(d, 'Double Barspin') && !bails(d).length, `${bails(d)}`); });
test('air: spinning a full turn scores a 360 or better', () => { const d = lip(17); d.run(3, (p) => { clearKeys(p); p.steer = d.sim.air.ttl > 0.62 ? 1 : 0; return d.sim.mode !== 'vert'; }); ok(/(360|540|720)/.test(d.sim.combo.links.map((l) => l.name).join()), `${d.sim.combo.links.map((l) => l.name)} ${bails(d)}`); });
for (const [key, name] of [['bflip', 'Backflip'], ['fflip', 'Frontflip'], ['whip', 'Tailwhip'], ['flick', 'Barspin']] as [Key, string][]) test(`flat ground: one tap does a ${name}, hop included`, () => {
  for (const v of [0, 4, 10, 18]) { const d = flat(v); d.run(2.2, (p, t) => { clearKeys(p); p.thr = v ? 1 : 0; p[key] = t < 0.1; }); ok(done(d, name) && !bails(d).length, `at ${v} m/s: did ${names(d)} ${bails(d)}`); ok(d.has('bank').length === 1 && !d.sim.fakie, `at ${v} m/s it never came down clean`); }
});
test('flat ground: a flip fits into even a tapped hop', () => {
  for (const wait of [0.02, 0.1, 0.2]) { const d = flat(); d.run(0.03, (p) => { p.hop = true; }); d.run(1.6, (p, t) => { clearKeys(p); p.bflip = t > wait && t < wait + 0.1; }); ok(done(d, 'Backflip') && !bails(d).length, `${wait} s after take-off: did ${names(d)} ${bails(d)}`); }
});
test('air: a flip asked for too late is left alone', () => {
  const d = lip(); d.run(3, (p) => { clearKeys(p); p.bflip = d.sim.air.ttl < 0.36 && d.sim.air.ttl > 0.25; return d.sim.mode !== 'vert'; }); d.run(0.5, clearKeys); ok(!names(d) && !bails(d).length, `did ${names(d)} ${bails(d)}`);
});

// ------------------------------------------------------------------ riding backwards
/** Turn round with one tap while rolling. */
const fakie = (v = 10) => { const d = flat(v); d.run(0.5, (p, t) => { clearKeys(p); p.turn = t < 0.05; }); ok(d.sim.fakie && d.sim.speed < 0, `still facing forwards: ${d.at}`); return d; };
const face = (d: Driver) => Math.sign(d.sim.fwd.dot(d.sim.vel));
test('fakie: one tap turns the bike round without changing where it rolls', () => {
  const d = flat(10), to = d.sim.fwd.clone(); d.run(0.5, (p, t) => { p.turn = t < 0.05; }); ok(d.sim.fakie && d.sim.vel.clone().normalize().dot(to) > 0.98 && d.sim.fwd.dot(to) < -0.98, `${d.at}`);
  d.run(0.5, (p, t) => { p.turn = t < 0.05; }); ok(!d.sim.fakie && d.sim.fwd.dot(to) > 0.98 && d.sim.speed > 7, `did not come back: ${d.at}`);
});
test('fakie: throttle keeps you going backwards, up to full speed', () => { const d = fakie(6), z = d.sim.pos.z; d.run(3.2, (p) => { p.thr = 1; }); ok(d.sim.fakie && d.sim.speed < -13 && d.sim.pos.z > z + 20 && !bails(d).length, `${d.at} ${bails(d)}`); });
test('fakie: left is still left', () => { const go = (d: Driver) => { d.run(0.1, clearKeys); const v = d.sim.vel.clone(); d.run(0.5, (p) => { clearKeys(p); p.steer = -1; }); return v.cross(d.sim.vel).y; }; const f = go(flat()), b = go(fakie()); ok(f > 0 && b > 0, `forwards ${f.toFixed(1)}, backwards ${b.toFixed(1)}`); });
test('fakie: braking to a stop puts the nose back in charge', () => { const d = fakie(8); d.run(1.5, (p) => { p.brk = 1; }); ok(!d.sim.fakie && Math.abs(d.sim.speed) < 0.3, `${d.at}`); d.run(1, (p) => { p.brk = 0; p.thr = 1; }); ok(d.sim.speed > 6, `${d.at}`); });
test('fakie: holding the brake from standing rides off backwards', () => { const d = new Driver(1); d.place(V(-6, 0, 36), V(0, 0, 1), 0); d.run(2, (p) => { p.brk = 1; }); ok(d.sim.fakie && d.sim.speed < -8 && d.sim.pos.z < 30, `${d.at}`); });
test('fakie: a 180 off a hop lands backwards and stays that way', () => {
  for (const side of [-1, 1]) { const d = flat(11); d.run(0.33, (p) => { p.hop = true; }); d.run(1.6, (p) => { clearKeys(p); p.thr = 1; p.steer = d.sim.mode === 'air' && Math.abs(d.sim.air.spin) < 2.5 ? side : 0; }); ok(d.sim.fakie && face(d) < 0 && Math.abs(d.sim.speed) > 9 && !bails(d).length, `${d.at} ${bails(d)}`); ok(/180 to Fakie/.test(names(d)), names(d)); ok(d.has('bank').length === 1, 'not banked'); }
});
test('fakie: another 180 lands forwards again', () => { const d = fakie(11); d.run(0.33, (p) => { p.hop = true; }); d.run(1.6, (p) => { clearKeys(p); p.steer = d.sim.mode === 'air' && Math.abs(d.sim.air.spin) < 2.5 ? 1 : 0; }); ok(!d.sim.fakie && face(d) > 0 && /Fakie 180/.test(names(d)), `${d.at} ${names(d)}`); });
test('fakie: holding a spin all the way down never ends in a crash at a half turn', () => { for (const h of [0.02, 0.1, 0.2, 0.33]) { const d = flat(11); d.run(h, (p) => { p.hop = true; }); d.run(1.4, (p) => { clearKeys(p); p.steer = d.sim.mode === 'air' ? 1 : 0; }); ok(!bails(d).length, `hop held ${h} s: ${bails(d)}`); } });
test('fakie: a 180 above a ramp comes back in tail first', () => { const d = lip(17); d.run(3, (p) => { clearKeys(p); p.steer = Math.abs(d.sim.air.spin) < 2.6 ? 1 : 0; return d.sim.mode !== 'vert'; }); d.run(0.8, clearKeys); ok(d.sim.fakie && face(d) < 0 && !bails(d).length, `${d.at} ${bails(d)}`); });
test('fakie: holding the brake off a lip comes back in without turning', () => { const d = new Driver(1); d.place(V(-14, 0, 10), V(-1, 0, 0.1), 15); d.run(4, (p) => { p.thr = d.sim.mode === 'vert' ? 0 : 1; p.brk = d.sim.mode === 'vert' ? 1 : 0; return d.has('land').length > 0; }); d.run(0.6, (p) => { p.brk = p.thr = 0; }); ok(d.sim.fakie && d.sim.vel.y < 0.1 && !bails(d).length, `${d.at} ${bails(d)}`); });
test('fakie: running out of speed on a ramp rolls back down backwards', () => { const d = new Driver(1); d.place(V(-20, 0, 10), V(-1, 0, 0.1), 8); d.run(3.8, () => {}); ok(d.sim.fakie && d.sim.pos.x > -26 && d.sim.speed < -4, `${d.at}`); });
test('fakie: up a ramp backwards, over the lip and back in', () => { const d = new Driver(1); d.place(V(-14, 0, 10), V(1, 0, -0.1), 0); d.sim.speed = -15; d.sim.fakie = true; let up = false; d.run(4, (p) => { p.thr = 1; up ||= d.sim.mode === 'vert'; return up && d.sim.mode === 'ground'; }); d.run(0.6, () => {}); ok(up && d.sim.fakie && face(d) < 0 && !bails(d).length, `${d.at} ${bails(d)}`); });
test('fakie: a backwards wheelie balances and pays more', () => { const d = fakie(9); d.run(2.5, (p) => { clearKeys(p); p.wheelie = true; d.balance(p); }); ok(d.sim.bal && d.sim.fakie && /Fakie Wheelie/.test(d.sim.combo.links[0].name), `${d.at} ${d.sim.combo.links.map((l) => l.name)}`); });
test('fakie: a half cab turns a wheelie round and keeps it up', () => { const d = wheelie(); d.run(1, (p, t) => { clearKeys(p); p.wheelie = true; p.turn = t < 0.1; d.balance(p); }); ok(d.sim.bal && d.sim.fakie && face(d) < 0 && done(d, 'Half Cab'), `${d.at} ${names(d)} ${bails(d)}`); });

for (const [key, dir, def] of (Object.entries(WHEELIE) as [Key, Partial<Record<Dir, Trick>>][]).filter(([k]) => k !== 'vamp').flatMap(([k, m]) => (Object.entries(m) as [Dir, Trick][]).map(([d, t]) => [k, d, t] as const))) test(`wheelie: ${def.name} (${key} ${dir})`, () => {
  const d = wheelie();
  d.run(2.2, (p, t) => { clearKeys(p); p.wheelie = true; d.balance(p, -0.05); [p.dx, p.dy] = DIR[dir]; p[key] = t < (def.dur ? 0.1 : 1); });
  d.run(0.8, (p) => { clearKeys(p); p.wheelie = false; p.thr = p.brk = 0; }); ok(!bails(d).length, bails(d)[0]); ok(done(d, def.name), 'move never started'); ok(d.has('bank').length === 1 && !d.sim.bal, 'combo not banked when the front came down');
});
for (const [k, def] of Object.entries(VAMP)) test(`wheelie: ${def.name} holds for eight seconds and slows to a walk`, () => {
  const d = new Driver(0), pace = k === 'n' ? 4.4 : 2.7; d.sim.speed = 14;
  d.run(8, (p, t) => { p.vamp = true; p.wheelie = false; d.balance(p, 0); p.dy = t < 0.1 ? DIR[k as Dir][1] : 0; }); ok(!bails(d).length, bails(d)[0]); ok(d.sim.trick?.def.id === def.id, `doing ${d.sim.trick?.def.id}`); ok(Math.abs(d.sim.speed - pace) < 0.6, `walking at ${d.sim.speed.toFixed(1)} m/s`);
});
test('vamp walk: the bike swings half a turn one way and half a turn back, and stops whichever way it is', () => {
  const ways = new Set<boolean>(); for (const len of [1.0, 1.5, 2.1, 2.8]) { const d = new Driver(0); d.sim.speed = 8; let lo = 9, hi = -9; d.run(len, (p) => { p.vamp = true; d.balance(p); lo = Math.min(lo, d.sim.yaw); hi = Math.max(hi, d.sim.yaw); }); ok(lo > -0.01 && hi < 3.15, `yaw from ${lo} to ${hi}`); if (len > 2) ok(hi > 3.1, `only got to ${hi}`); const v = d.sim.vel.clone(); d.run(0.8, (p) => { p.vamp = false; p.thr = p.brk = 0; }); ok(d.sim.vel.dot(v) > 0 && !bails(d).length && d.sim.yaw === 0, `${d.at} ${bails(d)}`); ways.add(d.sim.fakie); }
  ok(ways.size === 2, 'always ends the same way round');
});
// On a keyboard, up and down are the throttle and brake keys. Picking a move with one must not also tip the bike over.
for (const [def, dir, key] of [[VAMP.d, -1, 'vamp'], [WHEELIE.style.d!, -1, 'style'], [WHEELIE.style.u!, 1, 'style']] as [Trick, number, 'vamp' | 'style'][]) test(`keyboard: ${def.name} survives its direction key being held`, () => {
  const d = wheelie(); d.run(3, (p) => { clearKeys(p); p.tied = p.wheelie = p[key] = true; p.dy = dir; p.thr = dir > 0 ? 1 : 0; p.brk = dir < 0 ? 1 : 0; });
  ok(!bails(d).length, bails(d)[0]); ok(d.sim.trick?.def.id === def.id && !d.sim.trick.out, `doing ${d.sim.trick?.def.id}`);
});
test('keyboard: a moonwalk can be balanced for eight seconds by tapping W and S', () => {
  const d = new Driver(0); d.sim.speed = 12; let hold = 0, key = 0; d.run(0.8, (p) => { p.tied = p.wheelie = true; }); ok(d.sim.bal, 'front never came up');
  d.run(8, (p, t) => {
    clearKeys(p); p.tied = p.wheelie = p.vamp = true; if (t < 0.25) { p.brk = 1; p.thr = 0; p.dy = -1; return; }
    if ((hold -= DT) <= 0) { const b = d.sim.bal; key = !b ? 0 : b.a + b.v * 0.45 > 0.16 ? -1 : b.a + b.v * 0.45 < -0.16 ? 1 : 0; hold = 0.13; } // looks and reacts about eight times a second
    p.thr = key > 0 ? 1 : 0; p.brk = key < 0 ? 1 : 0; p.dy = key;
  });
  ok(!bails(d).length, bails(d)[0]); ok(d.sim.trick?.def.id === 'moonwalk', `doing ${d.sim.trick?.def.id}`);
});
test('wheelie: holding the throttle loops out', () => { const d = wheelie(); d.run(6, (p) => { p.wheelie = true; p.brk = 0; p.thr = d.sim.bal?.oldThr ? 0 : 1; return bails(d).length > 0; }); ok(bails(d)[0] === 'LOOPED OUT', `${bails(d)}`); });
test('wheelie: holding the brake sets the front down without a crash', () => { const d = wheelie(); d.run(4, (p) => { p.wheelie = true; p.thr = 0; p.brk = 1; return !d.sim.bal; }); ok(!d.sim.bal && !bails(d).length, 'still up'); });
test('wheelie: a held one keeps a landing combo alive', () => {
  const d = lip(); d.run(3, (p, t) => { clearKeys(p); p.style = t < 0.5; p.wheelie = t > 0.6; return d.sim.mode === 'ground'; }); d.run(2, (p) => { p.wheelie = true; d.balance(p); });
  const L = d.sim.combo.links.map((l) => l.name).join(' + '); ok(d.sim.combo.mult === 2 && /No Hander \+ Wheelie/.test(L), `combo is ${L} x${d.sim.combo.mult}`);
});
test('stoppie: Nose Spin', () => { const d = new Driver(0); d.sim.speed = 15; d.run(1.6, (p, t) => { p.brk = t < 0.05 ? 1 : 0; p.wheelie = true; p.flick = t > 0.35 && t < 0.45; }); ok(done(d, 'Nose Spin') && !bails(d).length, `${d.has('trick').map((e) => e.name)} ${bails(d)}`); });

/** Hop on to the hip rail in the middle of the basin. */
const hipRail = (dir: Dir, sideways = false) => {
  const d = new Driver(1); d.place(V(-6.4, 0, -4), V(0.03, 0, 1), 13); d.run(0.36, (p) => { p.thr = 1; p.hop = true; }); d.run(0.02, (p) => { p.hop = false; }); if (sideways) (d.sim as any).fwd.set(1, 0, 0.05).normalize();
  d.run(1.2, (p) => { p.thr = 0; p.grind = true; [p.dx, p.dy] = DIR[dir]; return d.sim.mode === 'grind'; }); return d;
};
const hold = (d: Driver, sec: number) => d.run(sec, (p) => { clearKeys(p); const g = d.sim.grind; p.grind = true; p.steer = g ? -Math.max(-1, Math.min(1, g.b * 2.4 + g.vb * 1.3)) : 0; return !g; });
for (const [dir, def] of Object.entries(GRINDS)) test(`grind: ${def.name}`, () => {
  const d = hipRail(dir === 'x' ? 'n' : dir as Dir, dir === 'x'); ok(d.sim.mode === 'grind', `missed the rail: ${d.at}`); ok(d.has('grind')[0].name === def.name, `got ${d.has('grind')[0].name}`);
  hold(d, 6); d.run(1.6, (p) => { clearKeys(p); p.steer = 0; }); ok(!bails(d).length, bails(d)[0]); ok(d.has('bank')[0]?.total > def.pts, 'nothing banked');
});
test('grind: backwards on to a rail, along it and off again', () => {
  const d = new Driver(1); d.place(V(-6.4, 0, -4), V(-0.03, 0, -1), 0); d.sim.speed = -13; d.sim.fakie = true; d.run(0.36, (p) => { p.thr = 1; p.hop = true; }); d.run(0.02, (p) => { p.hop = false; }); d.run(1.2, (p) => { p.thr = 0; p.grind = true; return d.sim.mode === 'grind'; });
  ok(d.sim.grind?.face === -1 && d.has('grind')[0].name === 'Fakie Double Peg', `${d.at} ${d.has('grind')[0]?.name}`); hold(d, 0.6); ok(d.sim.mode !== 'grind' || d.sim.fwd.dot(d.sim.vel) < -5, 'turned round on the rail'); hold(d, 6); d.run(1.6, (p) => { clearKeys(p); p.steer = 0; }); ok(!bails(d).length && d.sim.fakie, `${d.at} ${bails(d)}`);
});
test('grind: a 180 on to the rail stays backwards', () => {
  const d = new Driver(1); d.place(V(-6.4, 0, -6), V(0.03, 0, 1), 13); d.run(0.36, (p) => { p.thr = 1; p.hop = true; }); d.run(1.4, (p) => { clearKeys(p); p.hop = false; p.thr = 0; p.steer = d.sim.mode === 'air' && Math.abs(d.sim.air.spin) < 2.6 ? 1 : 0; p.grind = Math.abs(d.sim.air.spin) > 2.6; return d.sim.mode === 'grind'; });
  ok(d.sim.grind?.face === -1, `${d.at} face ${d.sim.grind?.face}`); ok(/180/.test(d.sim.combo.links.map((l) => l.name).join()), 'the spin was not scored');
});
test('grind: swap ends and change stance without coming off', () => {
  const d = hipRail('n'); hold(d, 0.25); d.run(0.05, (p) => { p.turn = true; }); ok(d.sim.grind?.face === -1, 'did not swap'); hold(d, 0.2); d.run(0.02, (p) => { p.grind = false; p.turn = false; }); d.run(0.05, (p) => { p.grind = true; p.dx = -1; }); ok(d.sim.grind?.type.id === 'g-smith', `now a ${d.sim.grind?.type.id}`);
  ok(d.sim.combo.links.map((l) => l.name).join().includes('Double Peg,Rail Revert,Fakie Smith'), d.sim.combo.links.map((l) => l.name).join());
});
test('grind: doing nothing slips off in the end', () => { const d = new Driver(1), r = level.rails.find((x) => x.o.coping && x.total > 120)!; d.place(V(0, 0, 0), V(0, 0, 1), 10); (d.sim as any).pos.copy(r.at(4, V())).y += 0.4; (d.sim as any).mode = 'air'; d.sim.vel.copy(r.tan(4, V())).multiplyScalar(12); d.run(12, (p) => { p.grind = true; return bails(d).length > 0; }); ok(bails(d)[0] === 'SLIPPED OFF', `${bails(d)} ${d.at}`); });
test('grind: up a ramp and on to the lip', () => {
  const d = new Driver(1); d.place(V(-26, 0, 12), V(-1, 0, -1.3), 14); d.run(4, (p) => { p.thr = 1; p.grind = d.sim.pos.y > 2.2; return d.sim.mode === 'grind'; }); ok(d.sim.mode === 'grind' && d.sim.grind!.rail.o.coping, `${d.at}`);
  hold(d, 1.2); ok(d.sim.mode === 'grind', `came off: ${d.at} ${bails(d)}`); d.run(0.2, (p) => { p.hop = true; }); d.run(3, (p) => { clearKeys(p); p.steer = 0; return d.sim.mode === 'ground'; }); d.run(1, (p) => { p.thr = 0; }); ok(!bails(d).length && d.sim.pos.y < 3, `did not drop back in: ${d.at} ${bails(d)}`);
});
test('grind: every rail can be ridden to its end and left again', () => {
  const bad: string[] = [];
  level.rails.forEach((r, i) => { for (const way of [1, -1]) {
    const d = new Driver(1), s0 = way > 0 ? Math.min(1, r.total * 0.2) : r.total - Math.min(1, r.total * 0.2), sim = d.sim as any; sim.reset(r.at(s0, V()), r.tan(s0, V()).multiplyScalar(way)); sim.pos.copy(r.at(s0, V())).y += 0.3; sim.mode = 'air'; sim.vel.copy(r.tan(s0, V())).multiplyScalar(12 * way);
    d.run(0.4, (p) => { p.grind = true; return d.sim.mode === 'grind'; }); if (d.sim.mode !== 'grind') { bad.push(`${i} ${r.name} ${way} not caught`); continue; }
    const t = hold(d, r.o.closed ? 5 : 60); if (bails(d).length) { bad.push(`${i} ${r.name} ${way} ${bails(d)[0]} after ${t.toFixed(1)} s`); continue; } if (r.o.closed) continue; if (d.sim.mode === 'grind') { bad.push(`${i} ${r.name} never ended`); continue; }
    d.run(3, (p) => { clearKeys(p); p.steer = 0; p.thr = 1; return d.sim.mode === 'ground' && d.sim.speed > 5; }); if (d.sim.mode !== 'ground') bad.push(`${i} ${r.name} ${way} then ${bails(d)[0] ?? d.at}`);
  } });
  ok(bad.length <= 2, bad.join('\n      ')); if (bad.length) console.log(`      (rough endings: ${bad.join('; ')})`);
});

test('world: riding straight off the spillway clears nothing without boost, and boost lands Over the Sill', () => {
  const go = (boost: boolean) => { const d = new Driver(0); d.place(V(-1, 22, -60.5), V(0, 0, 1), 6); d.sim.charge = 1; d.run(8, (p) => { p.thr = 1; p.boost = boost && d.sim.pos.z > -52; return d.sim.pos.z > 0 && d.sim.mode === 'ground'; }); return d; };
  ok(!bails(go(false)).length, 'plain run crashed'); ok(go(true).has('gap').some((e) => e.name === 'Over the Sill'), 'boost run missed the gap');
});
test('world: a backflip off the Flip Bucket ticks its goal', () => {
  const d = new Driver(0), s = new Session(null); let seen = 0; d.place(V(-1, 22, -60.5), V(0, 0, 1), 6); d.sim.charge = 1; let air = 0;
  d.run(9, (p) => { clearKeys(p); p.thr = 1; p.boost = d.sim.pos.z > -52 && d.sim.mode === 'ground'; if (d.sim.mode === 'air') { air += DT; p.bflip = air > 0.1 && air < 0.2; } for (; seen < d.events.length; seen++) s.event(d.events[seen].e, d.sim); return d.sim.pos.z > 0 && d.sim.mode === 'ground'; });
  for (; seen < d.events.length; seen++) s.event(d.events[seen].e, d.sim); ok(!bails(d).length, bails(d)[0]); ok(s.goals.find((g) => g.id === 'bucket')!.done, `events ${d.events.map((x) => x.e.k)}`);
});
test('world: the penstock carries you from the powerhouse to the crest', () => {
  const d = new Driver(1); d.place(V(74, 0, 25.4), V(1, 0, 0), 10); let top = 0; d.run(14, (p) => { p.thr = 1; top = Math.max(top, d.sim.pos.y); return d.sim.pos.y > 21.5 && d.sim.mode === 'ground'; }); ok(top > 21.5 && !bails(d).length, `got to ${top.toFixed(1)} m: ${d.at} ${bails(d)}`); ok(d.has('coil').length >= 3, `${d.has('coil').length} coils fired`);
});
/** Centre line of a winding route, worked out from the rail along its side. */
const beside = (name: string, off: number, back = false) => { const r = level.rails.filter((x) => x.name === name).map((x) => offsetPath(x.pts, off)); const p = r.find((q) => q[0].distanceTo(q[q.length - 1]) > 1)!.filter((_, i) => i % 5 === 0); return back ? p.reverse() : p; };
test('world: the snake run and the service road lead back to the crest', () => {
  const d = new Driver(1); d.place(V(0, 0, 40), V(0, 0, 1), 10);
  const snake = level.rails.filter((x) => x.name === 'Snake Run Coping').map((x) => x.pts).find((q) => q[0].z < q[q.length - 1].z || q[0].x > q[q.length - 1].x)!, path = offsetPath(snake, -7).filter((_, i) => i % 5 === 0).map((q) => q.setY(0));
  let k = 0; d.run(40, (p) => { const s = d.sim, q = path[k]; if (!q) return true; p.steer = d.steerTo(V(q.x, s.pos.y, q.z)); p.thr = s.speed < 11 ? 1 : 0; if (Math.hypot(q.x - s.pos.x, q.z - s.pos.z) < 5) k++; });
  ok(k === path.length, `stopped in the snake run at ${k}/${path.length}: ${d.at} ${bails(d)}`);
  d.run(3, (p) => { p.thr = 1; p.steer = 0; return d.sim.mode === 'ground' && Math.abs(d.sim.pos.y - 5) < 0.1; }); ok(Math.abs(d.sim.pos.y - 5) < 0.2, `not in the yard: ${d.at}`);
  const road = [V(-78, 5, 40.6), V(-90, 5, 40.6), ...beside('Service Road Guard', 5.2, true)]; let j = 0;
  d.run(60, (p) => { const s = d.sim, q = road[j]; if (!q) return true; p.steer = d.steerTo(V(q.x, s.pos.y, q.z)); p.thr = s.speed < 12 ? 1 : 0; if (Math.hypot(q.x - s.pos.x, q.z - s.pos.z) < 6) j++; });
  ok(j === road.length && d.sim.pos.y > 20, `stopped on the service road at ${j}/${road.length}: ${d.at} ${bails(d)}`); ok(!bails(d).length, `${bails(d)}`);
});
test('goals: all five battery cells can be collected', () => {
  const got = new Set<number>(), take = (d: Driver) => d.sim.cells.forEach((c, i) => { if (c) got.add(i); });
  const cell = (f: (c: Vector3) => boolean) => level.cells.find(f)!;
  { const d = new Driver(0); d.place(V(0, 22, -60.5), V(0, 0, 1), 6); d.run(9, (p) => { p.thr = 1; p.hop = d.sim.mode === 'ground' && d.sim.pos.z > -40 && d.sim.pos.z < -21.5; return d.sim.pos.z > 20; }); take(d); }                       // hop at the lip of the Flip Bucket
  { const c = cell((q) => q.y > 23), d = new Driver(0); d.place(V(-74, 22, -41.2), V(c.x + 74, 0, c.z + 41.2), 12); d.run(3, (p) => { const r = Math.hypot(d.sim.pos.x, 90 - d.sim.pos.z); p.thr = 1; p.steer = d.sim.mode === 'ground' ? d.steerTo(c) : 0; p.hop = r > 147.6; }); take(d); }        // leap off the crest
  { const c = cell((q) => q.x === 70), d = new Driver(3); d.place(V(58, 0, 14.8), V(c.x - 58, 0, c.z - 14.8), 15); d.run(3, (p, t) => { p.thr = 1; p.steer = d.sim.mode === 'ground' ? d.steerTo(c) : 0; p.hop = t > 0.8 && t < 1.03; }); take(d); }                                                      // powerhouse
  { const d = new Driver(3); d.place(V(74, 0, 25.4), V(1, 0, 0), 10); d.run(8, (p) => { const s = d.sim; p.thr = 1; p.steer = s.pos.x > 108 && s.pos.z > 0 && s.n.x < -0.35 ? -0.8 : 0; }); take(d); }                                                                                             // low line in the penstock
  { const c = cell((q) => q.z > 100), d = new Driver(2); d.place(V(-23.5, 5, 102.7), V(c.x + 23.5, 0, c.z - 102.7), 10.8); d.run(3, (p, t) => { p.thr = 1; p.steer = d.sim.mode === 'ground' ? d.steerTo(c) : 0; p.hop = t > 0.28 && t < 0.61; }); take(d); }                                             // over the snake run
  ok(got.size === 5, `missing ${level.cells.map((c, i) => (got.has(i) ? '' : `(${c.x.toFixed(0)}, ${c.y.toFixed(0)}, ${c.z.toFixed(0)})`)).join(' ')}`);
  const s = new Session(null), d = new Driver(0); for (let i = 0; i < 5; i++) s.event({ k: 'cell', i, left: 4 - i }, d.sim); ok(s.goals.find((g) => g.id === 'cells')!.done, 'goal not ticked');
});
test('wheelie: swapping straight from held throttle to brake works', () => {
  const d = new Driver(0); d.run(1.5, (p) => { p.thr = 1; }); d.run(0.6, (p) => { p.thr = 1; p.wheelie = true; }); const a = d.sim.bal!.v; d.run(0.35, (p) => { p.thr = 0; p.brk = 1; p.wheelie = true; }); ok(d.sim.bal && d.sim.bal.v < a - 0.5, `front still rising at ${d.sim.bal?.v.toFixed(2)}, was ${a.toFixed(2)}`);
});
test('goals: a wheelie can be held for 150 m along the crest', () => {
  const d = new Driver(0), s = new Session(null), mid = (a: number) => V(149.5 * Math.sin(a), 22, 90 - 149.5 * Math.cos(a)); let far = 0; d.sim.speed = 8;
  d.run(40, (p) => { const b = d.sim.bal, a = Math.atan2(d.sim.pos.x, 90 - d.sim.pos.z); p.wheelie = true; d.balance(p, 0); p.steer = clamp(d.steerTo(mid(a + 0.06)), -0.7, 0.7); far = Math.max(far, b?.dist ?? 0); s.tick(d.sim, DT); return far > 152 || d.sim.mode === 'bail'; });
  ok(far > 150, `held for ${far.toFixed(0)} m: ${d.at} ${bails(d)}`); ok(s.goals.find((g) => g.id === 'wheelie')!.done, 'goal not ticked');
});
test('world: nobody gets through the end wall of the powerhouse', () => {
  for (const vx of [0.2, 0.5, 0.9]) for (const v of [12, 16, 20]) for (const x of [70, 76, 80]) { const d = new Driver(3); d.place(V(x, 0, -6), V(vx, 0, -1), v); d.run(6, (p) => { p.thr = 1; p.hop = d.sim.pos.y > 2.5; }); ok(d.sim.pos.y > -3 && Math.abs(d.sim.pos.x) < 125, `from x ${x} at ${v} m/s: ${d.at}`); }
});
test('world: nothing invisible covers a ramp, bowl or dip', () => {
  const g = level.geo, vis = new Collider({ ...g, cpos: g.pos, cnor: g.nor, cidx: g.idx, csurf: new Array(g.idx.length / 3).fill(0) } as unknown as typeof g), col = new Driver(0).sim.col, h = newHit(), q = newHit(), o = V(), dn = V(0, -1, 0); const lids: string[] = [];
  for (const rail of level.rails) if (rail.o.coping) for (let s = 0.5; s < rail.total; s += 1) for (const inn of [0.4, 1, 2, 3.5]) {
    const lipP = rail.at(s, V()), P = lipP.clone().addScaledVector(rail.inwardAt(s, V()), inn); o.copy(P).setY(lipP.y + 0.6); if (!col.ray(o, dn, 9, h)) continue;
    if (lipP.y - h.p.y < inn * 0.25) lids.push(`${rail.name} ${P.x.toFixed(0)},${P.z.toFixed(0)}: solid ${(lipP.y - h.p.y).toFixed(2)} m under the lip, ${inn} m in${vis.ray(o.setY(h.p.y + 0.3), dn, 0.6, q) ? '' : ' and nothing drawn'}`);
  }
  const bad = lids.filter((l) => l.includes('nothing')); ok(!bad.length, `${bad.length}, first ${bad[0]}`);
});
/** Send a rider over every lip, square and at angles, slow and fast, forwards and backwards. */
test('world: every ramp can be dropped into, either way round', () => {
  let n = 0; const bad: string[] = [];
  for (const rail of level.rails) if (rail.o.coping) for (let s = 3; s < rail.total - 3; s += 5) for (const v of [3, 6, 10]) for (const a of [-0.8, 0, 0.8]) for (const way of [1, -1]) {
    const lipP = rail.at(s, V()), inn = rail.inwardAt(s, V()), t = rail.tan(s, V()), dir = inn.clone().multiplyScalar(Math.cos(a)).addScaledVector(t, Math.sin(a)).setY(0).normalize(), from = lipP.clone().addScaledVector(dir, -3), depth = V(lipP.x + inn.x * 5, lipP.y, lipP.z + inn.z * 5), h = newHit();
    const d = new Driver(0); d.place(from.setY(lipP.y + 0.3), dir.clone().multiplyScalar(way), 0); d.sim.speed = v * way; d.sim.fakie = way < 0; if (Math.abs(d.sim.pos.y - lipP.y) > 0.6 || !d.sim.col.ray(depth, V(0, -1, 0), 12, h) || h.t < 1.5) continue; // no deck to start from, or nothing to drop into
    if (d.sim.col.ray(from.clone().setY(lipP.y + 0.6), dir, 4.5, h) && h.g.y < 0.5) continue; // the dam's buttresses stand on the lip here, in plain sight
    n++; let low = 99; d.run(2.6, (p) => { p.thr = 0.3; low = Math.min(low, d.sim.pos.y); return lipP.y - low > Math.min(2, h.t * 0.75) || d.sim.mode === 'bail'; }); if (lipP.y - low < Math.min(2, h.t * 0.75) && d.sim.mode !== 'bail') bad.push(`${rail.name} at (${lipP.x.toFixed(0)}, ${lipP.z.toFixed(0)}), ${v} m/s, ${a} rad, ${way > 0 ? 'forwards' : 'backwards'}: only got ${(lipP.y - low).toFixed(1)} m down, ended ${d.at}`);
  }
  if (process.env.DROPS) bad.forEach((b) => console.log('      ', b)); ok(bad.length < n * 0.02, `${bad.length} of ${n} did not go in. ${bad.slice(0, 3).join(' | ')}`);
});
test('world: nobody stays stuck with the throttle open', () => {
  const g = new Driver(0); g.place(V(-3.8, 5, 125.3), V(-1, 0, -0.15), -5); g.sim.fakie = true; g.run(6, (p) => { p.thr = 1; p.steer = 0.5; }); ok(g.sim.pos.distanceTo(V(-3.8, 5, 125.3)) > 3, `still in the gap behind the snake run: ${g.at}`);
  for (const seed of [1001, 1012, 1029, 1058]) { const R = rng(seed), d = new Driver((seed - 1000) % 4); let next = 0, st = 0, t0 = 0; const at = V();
    d.run(60, (p, t) => { if (t > next) { next = t + 0.3 + R() * 1.6; st = R() * 2 - 1; clearKeys(p); if (R() < 0.35) p[TRICK_KEYS[Math.floor(R() * TRICK_KEYS.length)]] = true; p.hop = R() < 0.3; } else if (t > next - 0.2) clearKeys(p); p.thr = 1; p.steer = st; if (at.distanceTo(d.sim.pos) > 1.2 || d.sim.mode === 'bail') { at.copy(d.sim.pos); t0 = t; } if (t - t0 > 4) throw new Error(`rider ${seed} went nowhere for four seconds: ${d.at}`); }); }
});
test('world: every spawn is on flat, open ground', () => { level.spawns.forEach((_, i) => { const d = new Driver(i); d.run(1.5, (p) => { p.thr = 1; }); ok(d.sim.mode === 'ground' && d.sim.speed > 8 && !bails(d).length, `spawn ${i}: ${d.at}`); }); });
test('world: a random rider never leaves the map or breaks the numbers', () => {
  const R = rng(41);
  for (let run = 0; run < 8; run++) { const d = new Driver(run % 4); let next = 0, st = 0, key: Key | 'grind' | 'wheelie' = 'flick'; const keys = [...TRICK_KEYS, 'grind', 'wheelie'] as const;
    d.run(45, (p, t) => { if (t > next) { next = t + 0.3 + R() * 1.5; st = R() * 2 - 1; key = keys[Math.floor(R() * keys.length)]; clearKeys(p); p.wheelie = false; p.dx = Math.round(st); p.dy = Math.round(R() * 2 - 1); p.brk = R() < 0.1 ? 1 : 0; p.boost = R() < 0.3; } p.thr = p.brk ? 0 : 1; p.steer = st; p.hop = next - t < 0.2 && st > 0; p[key] = next - t > 0.3; if (d.sim.bal) d.balance(p); const q = d.sim.pos; ok(q.y > -8.1 && Math.abs(q.x) < 151 && q.z < 141, `left the map: ${d.at}`); }); }
});

test('score: points times moves, and repeats pay less', () => { const c = new Combo(); c.add('A', 100); c.add('B', 200); ok(c.value === 600, `${c.value}`); c.add('A', 100); ok(c.value === 375 * 3, `${c.value}`); });
test('score: a crash loses the combo but not the bank', () => { const d = lip(); d.run(3, (p, t) => { clearKeys(p); p.style = t < 0.5; return d.sim.mode === 'ground'; }); d.run(0.6, clearKeys); const s = d.sim.score; ok(s > 0, 'nothing banked'); d.run(0.8, (p) => { p.wheelie = true; d.balance(p); }); (d.sim as any).crash('TEST', V(0, 1, 0)); ok(d.sim.score === s && !d.sim.combo.active, 'score changed'); });
test('run: the clock waits for a combo that is still alive, then ends and saves the score', () => {
  const box = new Map<string, string>(), store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) }, s = new Session(store), d = wheelie(); s.start('run'); let seen = 0, over = false;
  ok(!s.tick(d.sim, RUN_TIME + 1), 'ended with a wheelie still going'); d.run(1.5, (p) => { p.wheelie = false; p.thr = p.brk = 0; for (; seen < d.events.length; seen++) s.event(d.events[seen].e, d.sim); over ||= s.tick(d.sim, DT); return over; }); ok(over && d.sim.score > 0, 'never ended'); ok(new Session(store).rec.score === d.sim.score, 'score not saved');
});
/** Every corner of a mesh. */
const corners = (g: BufferGeometry, f: (x: number, y: number, z: number) => void) => { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) f(p.getX(i), p.getY(i), p.getZ(i)); };
/** Height of a mesh at a spot, looked at from above. */
const above = (g: BufferGeometry, x: number, z: number) => { const p = g.getAttribute('position'), I = g.index!; let best = 0; for (let t = 0; t < I.count; t += 3) { const [a, b, c] = [I.getX(t), I.getX(t + 1), I.getX(t + 2)], bx = p.getX(b) - p.getX(a), bz = p.getZ(b) - p.getZ(a), cx = p.getX(c) - p.getX(a), cz = p.getZ(c) - p.getZ(a), d = bx * cz - cx * bz; if (Math.abs(d) < 1e-12) continue; const qx = x - p.getX(a), qz = z - p.getZ(a), u = (qx * cz - cx * qz) / d, v = (bx * qz - qx * bz) / d; if (u >= 0 && v >= 0 && u + v <= 1) best = Math.max(best, p.getY(a) * (1 - u - v) + p.getY(b) * u + p.getY(c) * v); } return best; };
const parts = (id: string) => { const { dims, make } = assemble(ride(id)), g = measure(dims), s = make(g); return { g, body: s.body.done(), arm: s.arm.done(), fork: s.fork.done(), low: s.low.done(), wf: wheel(g.rf, g.tf, s.f, true), wr: wheel(g.rr, g.tr, s.r, false) }; };
for (const id of BIKES) test(`bikes: ${MODELS[id].name} is sound, fits the tricks and rubs on nothing`, () => {
  const { g, ...P } = parts(id); let tris = 0; for (const [k, m] of Object.entries(P)) { tris += m.index!.count / 3; corners(m, (x, y, z) => { if (!Number.isFinite(x + y + z)) throw new Error(`broken numbers in ${k}`); }); } ok(tris < 90000, `${tris} triangles`);
  const seat = above(P.body, 0.004, -0.22), back = above(P.body, -0.028, -0.295), deck = above(P.body, 0.028, 0.115); ok(seat > 0.840 && seat < 0.868, `seat at ${seat.toFixed(3)}`); ok(back > 0.840 && back < 0.875, `back foot at ${back.toFixed(3)}`); ok(deck > 0.835 && deck < 0.892, `front foot at ${deck.toFixed(3)}`);
  for (const [m, r] of [[P.wf, g.rf], [P.wr, g.rr]] as const) { let lo = 0; corners(m, (_x, y) => { lo = Math.min(lo, y); }); ok(Math.abs(lo + r) < 0.026, `tyre is ${(-lo - r).toFixed(3)} m too big`); }
  // a tyre must keep clear of what is around it, also with the springs pushed in by a landing
  const rub = (what: string, m: BufferGeometry, c: Vector3, R: number, w: number, from: number) => { let n = 0; corners(m, (x, y, z) => { const r = Math.hypot(y - c.y, z - c.z); if (r > from * R && r < R - 0.005 && Math.abs(x) < w - 0.005) n++; }); ok(!n, `${n} corners of the ${what} are inside a tyre`); };
  for (const k of [0, 1]) { const up = 0.075 * k * g.give[1], dive = 0.095 * k * g.give[0]; rub('frame', P.body, g.REAR.clone().setY(g.REAR.y + up), g.rr, g.tr, 0); const F = g.FRONT.clone().addScaledVector(g.AXIS, dive); rub('frame (front)', P.body, F, g.rf, g.tf, 0); rub('bars', P.fork, F, g.rf, g.tf, 0); } rub('fork', P.low, g.FRONT, g.rf, g.tf, 0.62); rub('swingarm', P.arm, g.REAR, g.rr, g.tr, 0.62);
});
test('bikes: each rides its own way, but none of them far from the rest', () => {
  const go = (id: string) => { const d = flat(4); d.sim.tune = tune(id); d.run(3.2, (p) => { p.thr = 1; }); const v = d.sim.speed; let top = 0; const h = flat(8); h.sim.tune = tune(id); h.run(0.5, (p) => { p.hop = true; }); h.run(1.2, (p) => { p.hop = false; top = Math.max(top, h.sim.pos.y); return h.sim.mode === 'ground' && top > 0.2; }); return [v, top]; }, base = go('stray');
  for (const id of BIKES) { const [v, h] = go(id); ok(v > 0 && Math.abs(v / base[0] - 1) < 0.10 && Math.abs(h / base[1] - 1) < 0.16, `${id}: ${v.toFixed(1)} m/s against ${base[0].toFixed(1)}, hops ${h.toFixed(2)} m against ${base[1].toFixed(2)}`); } ok(go('kick')[1] > go('sunday')[1] + 0.05, 'a motocross bike should hop higher than a chopper');
});
test('riders: everybody can be built in whatever they may wear', () => {
  const R = rng(5), was = Math.random; Math.random = R; try { for (const who of Object.keys(WHO)) for (let i = 0; i < 4; i++) { const l = i ? shuffle(who) : dress(who), { geo } = build(l), n = geo.index!.count / 3; ok(n < 110000, `${who}: ${n} triangles`); corners(geo, (x, y, z) => { if (!Number.isFinite(x + y + z)) throw new Error(`${who}: broken numbers in ${JSON.stringify(l)}`); }); for (const s of SLOTS) { const c = choices(who, s); ok(!c.length || c.some((q) => q.id === l[s].id), `${who} got ${s} ${l[s].id}`); } } } finally { Math.random = was; }
});
test('locker: what was picked survives being saved, and rubbish is ignored', () => {
  for (const who of Object.keys(WHO)) { const l = shuffle(who), back = mend(JSON.parse(JSON.stringify(l))); for (const s of SLOTS) if (choices(who, s).length) ok(JSON.stringify(back[s]) === JSON.stringify(l[s]), `${who}: ${s} changed from ${JSON.stringify(l[s])} to ${JSON.stringify(back[s])}`); }
  for (const x of [null, undefined, 7, 'x', {}, { who: 'nobody' }, { who: 'moth', eyes: { id: 'shades' }, hat: 3 }, { who: 'chum', hat: { id: 'night', c: 'red' } }]) { const l = mend(x); ok(WHO[l.who] && SLOTS.every((s) => typeof l[s].id === 'string' && Number.isInteger(l[s].c)), JSON.stringify(x)); } ok(same(mend({}), dress('vesper')), 'an empty save should be Vesper'); ok(mend({ who: 'chum', hat: { id: 'night' } }).hat.id !== 'night', 'a shark does not fit the Nightcap');
  for (const x of [null, 3, {}, { id: 'gone' }, { id: 'china', a: -4, b: 'blue' }]) { const r = mendRide(x); ok(MODELS[r.id] && [r.a, r.b, r.c].every((c) => c >= 0 && c <= 0xffffff), JSON.stringify(x)); } ok(hides(dress('vesper'), 'hair') === 'hat' && !hides(dress('dez'), 'hair'), 'what a helmet hides');
});
test('light: the baked light belongs to this level', () => { const b = readFileSync(new URL('../public/bake.bin', import.meta.url)); ok(b.readUInt32LE(0) === buildStatics(level).hash, 'public/bake.bin is out of date, run `npm run bake`'); });

let failed = 0; const t0 = performance.now(), only = process.argv[2];
for (const [name, fn] of tests) { if (only && !name.includes(only)) continue; try { fn(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${(e as Error).message}`); } }
console.log(`\n${failed ? `${failed} failed` : 'All passed'} in ${((performance.now() - t0) / 1000).toFixed(1)} s`); process.exit(failed ? 1 : 0);
