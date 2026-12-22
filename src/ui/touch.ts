/** On-screen controls: drag on the left to steer and aim tricks, buttons on the right. */
import type { Act, Input } from './input';

/** Label, action, then distance from the right and bottom edges and size. The last three sit in a third column, or on top when the phone is upright. */
const B: [string, Act, number, number, number?, number?, number?][] = [['Go', 'thr', 20, 24, 84], ['Stop', 'brk', 118, 16], ['Hop', 'hop', 30, 124, 74], ['Wheelie', 'wheelie', 116, 92, 70], ['Flick', 'flick', 200, 40], ['Style', 'style', 200, 112], ['Grind', 'grind', 130, 172], ['Vamp', 'vamp', 206, 184], ['Boost', 'boost', 44, 210, 56],
  ['Flip', 'bflip', 280, 76, 62, 30, 282], ['Whip', 'whip', 280, 148, 62, 104, 250], ['Turn', 'turn', 280, 4, 62, 178, 262]];

export class Touch {
  constructor(root: HTMLElement, input: Input) {
    const w = document.createElement('div'); w.className = 'touch'; root.prepend(w); root.classList.add('touching'); input.device = 'touch';
    const pad = document.createElement('div'); pad.className = 'pad'; pad.style.cssText = 'left:0;bottom:0;width:44%;height:70%'; w.append(pad); let id = -1, x = 0, y = 0;
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; x = e.clientX; y = e.clientY; pad.setPointerCapture(id); input.device = 'touch'; });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; input.touch.steer = Math.max(-1, Math.min(1, (e.clientX - x) / 58)); const d = (y - e.clientY) / 58; input.touch.dy = Math.abs(d) > 0.45 ? Math.max(-1, Math.min(1, d)) : 0; });
    const end = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; input.touch.steer = input.touch.dy = 0; } }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    const put = () => { const tall = innerHeight > innerWidth; for (const [i, [, , r, b, s = 62, r2, b2]] of B.entries()) { const e = w.querySelectorAll<HTMLElement>('button')[i]; e.style.cssText = `right:${tall && r2 ? r2 : r}px;bottom:${tall && b2 ? b2 : b}px;width:${s}px;height:${s}px`; } };
    for (const [t, act] of B) { const e = document.createElement('button'); let a = act; e.textContent = t; w.append(e); const up = () => { e.classList.remove('on'); input.release(a); }; e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); e.setPointerCapture(ev.pointerId); e.classList.add('on'); a = act === 'bflip' && input.touch.dy > 0 ? 'fflip' : act; input.press(a); }); /* Flip with the thumb pushed up is the front one */ e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); e.addEventListener('contextmenu', (ev) => ev.preventDefault()); }
    const p = document.createElement('button'); p.textContent = 'II'; p.style.cssText = 'right:14px;top:14px;width:46px;height:46px'; p.addEventListener('click', () => input.onAct('pause')); w.append(p); put(); addEventListener('resize', put);
  }
}
