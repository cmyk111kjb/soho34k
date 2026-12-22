/** Colours as 0xRRGGBB numbers. */
import { lerp } from './math';

const ch = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const css = (c: number, a = 1) => { const [r, g, b] = ch(c); return `rgba(${r},${g},${b},${a})`; };
export const mix = (a: number, b: number, t: number) => { const p = ch(a), q = ch(b); return (Math.round(lerp(p[0], q[0], t)) << 16) | (Math.round(lerp(p[1], q[1], t)) << 8) | Math.round(lerp(p[2], q[2], t)); };
export const lum = (c: number) => { const [r, g, b] = ch(c); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
/** An ink that shows up on this cloth. */
export const pop = (ink: number, on: number) => (Math.abs(lum(ink) - lum(on)) > 0.2 ? ink : lum(on) > 0.42 ? mix(ink, 0x101014, 0.82) : mix(ink, 0xf4efe2, 0.82));
export const dark = (c: number, t: number) => mix(c, 0x000000, t), light = (c: number, t: number) => mix(c, 0xffffff, t);
/** Too much alike to tell apart. */
export const near = (a: number, b: number) => Math.hypot(((a >> 16) - (b >> 16)) / 255, (((a >> 8) & 255) - ((b >> 8) & 255)) / 255, ((a & 255) - (b & 255)) / 255) < 0.42;
