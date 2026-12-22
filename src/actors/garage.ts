/**
 * The bikes, as data: names, measurements, colours and how each one rides. `models.ts` builds them, `livery.ts` paints what
 * is printed on them. All of them are this game's own designs.
 *
 * Every seat is at the same height, so one set of tricks fits them all. Hands and feet follow each bike's own grips and pegs.
 */
import { lum } from '../core/color';
import type { Tune } from '../game/sim';
import type { Dims } from './bike';

export interface Model {
  name: string; line: string; dims: Dims;
  /** What it comes in: main colour, second colour, accent. The first set is the one on the poster. */
  paints: [number, number, number][];
  /** -2 to 2 in each: top speed, height of a hop, spin in the air, calm at the balance point. */
  top: number; hop: number; spin: number; hold: number;
  /** Start number, and the lettering its name is set in (a label id from `look.ts`). */
  num: string; font: string;
  /** What the lamps and other glowing parts shine in. */
  glow: number;
}
const M: Record<string, Model> = {
  stray: { name: 'Stray', line: 'Followed someone home once', dims: { wb: 1.27, rf: 0.335 }, paints: [[0xd42a1e, 0xefe7d5, 0x18181c], [0x2b6fd6, 0xefe7d5, 0xf2b632], [0x1d1d22, 0xd9d2c0, 0xd42a1e], [0x4fae4a, 0x1c1c20, 0xefe7d5]], top: 0, hop: 0, spin: 0, hold: 0, num: '50', font: '', glow: 0xfff2d0 },
  kick: { name: 'Kickback', line: 'Mostly plastic, entirely serious', dims: { wb: 1.34, rr: 0.325, tr: 0.050, rf: 0.350, tf: 0.038, rake: 26, off: 0.040, leg: 0.665, grip: [0.350, 1.100, 0.255], peg: [0.130, 0.360, -0.110], pivot: [-0.17, 0.42] }, paints: [[0x12b3a4, 0xf6f1e6, 0xff3d8a], [0xf6c315, 0x1b2a6b, 0xf6f1e6], [0xf0ece2, 0x17171b, 0xff5a1f], [0x7a3fe0, 0xf6f1e6, 0xc6f135]], top: 0, hop: 2, spin: 0, hold: -2, num: '88', font: 'loop', glow: 0xf4f8ff },
  hack: { name: 'Hacksaw', line: 'Folded, not welded', dims: { wb: 1.25, rr: 0.300, tr: 0.055, rf: 0.300, tf: 0.048, rake: 24, leg: 0.63, grip: [0.335, 1.060, 0.275], pivot: [-0.16, 0.41] }, paints: [[0xff5a1f, 0x24272d, 0xf3efe4], [0xf3efe4, 0x24272d, 0xe3322d], [0x24272d, 0x3a3f47, 0xc6f135], [0xf2c31a, 0x1a1a1e, 0xf3efe4]], top: 2, hop: -1, spin: 1, hold: -2, num: '451', font: 'drain', glow: 0xffffff },
  pip: { name: 'Pipsqueak', line: 'Big bike energy, 90 centimetres', dims: { wb: 1.08, rr: 0.240, tr: 0.062, rf: 0.240, tf: 0.056, rake: 22, off: 0.040, leg: 0.67, grip: [0.310, 1.070, 0.210], peg: [0.130, 0.340, -0.090], pivot: [-0.14, 0.38] }, paints: [[0xff8fbf, 0xfff3dd, 0x35c9c0], [0x8fd46a, 0xfff3dd, 0xff6a4d], [0x7ab8f5, 0xfff3dd, 0xf2c31a], [0xb79bf0, 0x2a2438, 0xffb3d1]], top: -2, hop: 1, spin: 2, hold: -1, num: '2', font: 'carp', glow: 0xfff0c0 },
  route: { name: 'Paper Route', line: 'Two hundred houses before school', dims: { wb: 1.12, rr: 0.285, tr: 0.034, rf: 0.285, tf: 0.034, rake: 18, off: 0.035, leg: 0.60, fx: 0.060, grip: [0.345, 1.120, 0.235], peg: [0.130, 0.335, -0.085], pivot: [-0.045, 0.335], give: [0.12, 0.10] }, paints: [[0xf3c21b, 0x1f1f24, 0xe3322d], [0xd8dadd, 0x2b52c8, 0xf3c21b], [0xe3322d, 0xf5f0e4, 0x1f1f24], [0x35c9a0, 0x1f1f24, 0xff7ab0]], top: -2, hop: 2, spin: 2, hold: -2, num: '7', font: 'crev', glow: 0xfff2d0 },
  sunday: { name: 'Slow Sunday', line: 'Arrives when it arrives', dims: { wb: 1.56, rr: 0.315, tr: 0.068, rf: 0.335, tf: 0.030, rake: 40, off: 0.040, leg: 0.735, fx: 0.075, grip: [0.370, 1.200, 0.100], peg: [0.150, 0.350, 0.070], pivot: [-0.19, 0.36], give: [1, 0.35] }, paints: [[0x5d1553, 0xf4ead2, 0xf2a01e], [0x141417, 0x8f1c1c, 0xf4ead2], [0x0f5e5a, 0xf4ead2, 0xe06a3a], [0xb5121b, 0x141417, 0xf2c31a]], top: 0, hop: -2, spin: -2, hold: 2, num: '1', font: 'nox', glow: 0xffe6b0 },
  china: { name: 'Good China', line: 'For guests only', dims: { wb: 1.28, rr: 0.318, tr: 0.046, rf: 0.325, tf: 0.040, leg: 0.61, grip: [0.325, 1.015, 0.300], pivot: [-0.17, 0.40] }, paints: [[0xf3f1ea, 0x24479f, 0xd1a03a], [0xf3f1ea, 0xb23a3a, 0xd1a03a], [0xe3efe6, 0x24624c, 0xd1a03a], [0x20242e, 0xe8c56a, 0xd1a03a]], top: 1, hop: -1, spin: 0, hold: 0, num: '12', font: 'volt', glow: 0xfff0cc },
  night: { name: 'Nightshift', line: 'Clocks in when the lamps do', dims: { wb: 1.38, rr: 0.335, tr: 0.060, rf: 0.335, tf: 0.052, rake: 26, off: 0.030, leg: 0.60, grip: [0.320, 1.040, 0.260], pivot: [-0.16, 0.42] }, paints: [[0xe9ebef, 0x2a2e38, 0xff4bd0], [0x1d1c1f, 0x3a342e, 0xffd08a], [0x1c1428, 0x33214d, 0xb6ff3a], [0x2a0d10, 0x17191f, 0xff3b28]], top: 2, hop: -2, spin: -1, hold: 1, num: '3', font: 'crev', glow: 0xffe2b0 },
  loud: { name: 'Loudmouth', line: 'Four hundred watts of opinion', dims: { wb: 1.30, tr: 0.046, tf: 0.042 }, paints: [[0xb9bec6, 0x1a1a1e, 0xff4b2b], [0x8a5230, 0x1a1a1e, 0xe8c56a], [0x1a1a1e, 0xd8dadd, 0xf2c31a], [0xf2b8cf, 0x2a2438, 0x35c9c0]], top: -1, hop: 0, spin: -1, hold: 2, num: '11', font: 'loop', glow: 0x6dff8a },
  marrow: { name: 'Marrow', line: 'Had a longer life before', dims: { wb: 1.34, rf: 0.340, tf: 0.036, rake: 28, leg: 0.67, grip: [0.350, 1.110, 0.220], pivot: [-0.17, 0.43], give: [1, 0.8] }, paints: [[0xe9e0c8, 0x2a2420, 0xff4a22], [0xcfc7b2, 0x1a1a22, 0x7dff5a], [0x2b2a2e, 0x141417, 0xb04bff], [0xf4efe2, 0x5a1414, 0x35e0ff]], top: 0, hop: 0, spin: 1, hold: -1, num: '13', font: 'nox', glow: 0xff5a2a },
  loco: { name: 'Rococo Loco', line: 'Previously a ceiling', dims: { wb: 1.32, rr: 0.330, tr: 0.040, rf: 0.345, tf: 0.034, rake: 28, leg: 0.64, grip: [0.335, 1.080, 0.225], pivot: [-0.17, 0.41] }, paints: [[0xd9a531, 0xf4d9d4, 0x176d64], [0xd8dadd, 0xcfe3ef, 0x7a2348], [0xd9a531, 0x1c1c22, 0x8f1420], [0xc98a6a, 0xf5f0e4, 0x34508f]], top: -1, hop: -1, spin: 1, hold: 1, num: '14', font: 'volt', glow: 0xffd98a },
  furrow: { name: 'Furrow', line: 'Pulls a plough, pulls a crowd', dims: { wb: 1.30, rr: 0.370, tr: 0.080, rf: 0.285, tf: 0.046, rake: 22, leg: 0.62, grip: [0.335, 1.090, 0.235], peg: [0.150, 0.360, -0.070], pivot: [-0.15, 0.43], give: [1, 0.5] }, paints: [[0xb8321f, 0xe9e0c4, 0x2b2f33], [0x2f6db0, 0xe9e0c4, 0x2b2f33], [0xe0a21c, 0x2b2f33, 0xe9e0c4], [0x6f7d72, 0xd9772a, 0x2b2f33]], top: -2, hop: 0, spin: -2, hold: 2, num: '4', font: 'harrow', glow: 0xffe9b8 },
  dorsal: { name: 'Dorsal', line: 'Smells one drop of battery acid', dims: { wb: 1.30, rf: 0.330 }, paints: [[0x5c7d95, 0xf0eee6, 0xd8402f], [0x2c3a4a, 0xc9d3d8, 0xf2a01e], [0xe88a3a, 0xf6efdf, 0x28708f], [0x4a8a7a, 0xf3e6c8, 0xe2475a]], top: 1, hop: 1, spin: 0, hold: -1, num: '32', font: 'cinder', glow: 0xf4f8ff },
  rocket: { name: 'Bottle Rocket', line: 'The future, as promised', dims: { wb: 1.36, rake: 28, leg: 0.63, grip: [0.340, 1.075, 0.240], pivot: [-0.17, 0.41] }, paints: [[0xefe9dc, 0xd7261e, 0x2a6fb0], [0x7cc9bf, 0xefe9dc, 0xe0672a], [0xd8dadd, 0x1c2a4a, 0xf2c31a], [0xf2b01e, 0xefe9dc, 0x8f1c1c]], top: 2, hop: 1, spin: -2, hold: -1, num: '60', font: 'carp', glow: 0xff8a2a },
  fathom: { name: 'Fathom', line: 'Tested to forty metres, by accident', dims: { wb: 1.30, tr: 0.050, tf: 0.044, leg: 0.63, grip: [0.335, 1.075, 0.260], pivot: [-0.17, 0.42] }, paints: [[0xb98a3c, 0x2f6f66, 0xe9dfc4], [0xb5643c, 0x26303a, 0xe9dfc4], [0x8f959c, 0xc4531f, 0xe9dfc4], [0x3d5a52, 0xc79a3c, 0xe9dfc4]], top: -1, hop: -2, spin: 1, hold: 2, num: '40', font: 'harrow', glow: 0x7df0d8 },
  twig: { name: 'Twig', line: 'Water twice a week', dims: { wb: 1.30, tr: 0.044, tf: 0.038, rake: 26, leg: 0.65, grip: [0.340, 1.100, 0.225], pivot: [-0.16, 0.42], give: [0.45, 0.6] }, paints: [[0x7d5230, 0xcf9f62, 0x62a83c], [0xd9d3c4, 0xb98a5a, 0xe08a2a], [0x3f2c22, 0xa8703c, 0xf29ac0], [0x6a5a48, 0xc9a878, 0xc9302a]], top: -1, hop: 2, spin: 0, hold: 0, num: '9', font: 'cinder', glow: 0xd8ff6a },
  gad: { name: 'Gadfly', line: 'Lives a week, wastes none of it', dims: { wb: 1.28, rake: 24, leg: 0.64, grip: [0.330, 1.085, 0.265], pivot: [-0.17, 0.44] }, paints: [[0x1d1d22, 0xf4bf20, 0x3fd0a8], [0x2b3a6a, 0xe8e4da, 0xe2475a], [0x5a1f1a, 0xf2a01e, 0x9fd0ff], [0xe8e4da, 0x1d1d22, 0xb04bff]], top: 1, hop: 1, spin: 2, hold: -2, num: '24', font: 'crev', glow: 0xd8fff0 },
  slab: { name: 'Slab', line: 'Poured on a Tuesday', dims: { wb: 1.32, tr: 0.060, tf: 0.052, rake: 24, leg: 0.63, grip: [0.330, 1.070, 0.270], pivot: [-0.17, 0.42] }, paints: [[0xa5a49e, 0xd9d3c6, 0xffc400], [0xc98f78, 0xe8dccb, 0x2f6f8f], [0x3a3c40, 0x8d8f92, 0xff4b2b], [0xe6e2d8, 0xa5a49e, 0x1d1d22]], top: 0, hop: -2, spin: -2, hold: 2, num: '00', font: '', glow: 0xffd23a },
};
export const MODELS: Readonly<Record<string, Model>> = M;
export const BIKES = Object.keys(M);

/** Somebody's bike: which one, and its three colours. */
export interface Ride { id: string; a: number; b: number; c: number }
export const ride = (id: string, paint = 0): Ride => { const m = M[id] ?? M.stray, [a, b, c] = m.paints[paint % m.paints.length]; return { id: M[id] ? id : 'stray', a, b, c }; };
export const sameRide = (p: Ride, q: Ride) => p.id === q.id && p.a === q.a && p.b === q.b && p.c === q.c;
/** Read a saved bike, whatever state it is in. */
export function mendRide(raw: unknown): Ride { const o = (raw ?? {}) as Partial<Ride>, d = ride(typeof o.id === 'string' ? o.id : 'stray'), c = (v: unknown, e: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffff ? v : e); return { id: d.id, a: c(o.a, d.a), b: c(o.b, d.b), c: c(o.c, d.c) }; }
/** Which of its own sets of colours a bike wears, or -1. */
export const paintOf = (r: Ride) => M[r.id].paints.findIndex(([a, b, c]) => a === r.a && b === r.b && c === r.c);

/** What a bike changes in the way it rides. */
export const tune = (id: string): Tune => { const m = M[id] ?? M.stray; return { top: 1 + m.top * 0.025, hop: 1 + m.hop * 0.025, spin: 1 + m.spin * 0.055, hold: 1 - m.hold * 0.085 }; };
/** Black or white, whichever can be read on a colour. */
export const onto = (c: number) => (lum(c) > 0.42 ? 0x17171b : 0xf4efe2);
