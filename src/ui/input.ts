/** Keyboard, gamepad and touch, all reduced to the simulation's `Pad`. */
import { clamp } from '../core/math';
import { newPad, type Pad } from '../game/sim';
import { TRICK_KEYS, type Key } from '../game/tricks';

export type Act = 'thr' | 'brk' | 'left' | 'right' | 'hop' | 'wheelie' | 'grind' | 'boost' | Key | 'pause' | 'reset' | 'mute' | 'full' | 'ok' | 'back';
const KEYS: Record<string, Act> = {
  KeyW: 'thr', ArrowUp: 'thr', KeyS: 'brk', ArrowDown: 'brk', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'hop', ShiftLeft: 'wheelie', ShiftRight: 'wheelie',
  // every trick within reach of WASD
  KeyQ: 'bflip', KeyE: 'fflip', KeyR: 'whip', KeyF: 'grind', KeyZ: 'flick', KeyX: 'style', KeyC: 'turn', KeyV: 'vamp', KeyG: 'boost', KeyB: 'boost',
  // and the main ones again for the right hand
  KeyJ: 'flick', KeyK: 'style', KeyL: 'grind', KeyI: 'vamp', KeyU: 'boost',
  // number pad, laid out the way THUG PRO players already know it
  Numpad2: 'hop', Numpad4: 'flick', Numpad6: 'style', Numpad8: 'grind', Numpad5: 'vamp', Numpad0: 'wheelie', Numpad9: 'boost', Numpad7: 'bflip', Numpad1: 'turn', Numpad3: 'whip',
  Enter: 'ok', NumpadEnter: 'ok', Escape: 'pause', KeyP: 'pause', KeyT: 'reset', KeyM: 'mute', KeyO: 'full',
};
const HELD: Act[] = ['hop', 'wheelie', 'grind', 'boost', ...TRICK_KEYS];

export class Input {
  readonly pad: Pad = newPad();
  /** Last thing touched, so hints can name the right buttons. */
  device: 'keys' | 'pad' | 'touch' = 'keys';
  onAct: (a: Act) => void = () => {};
  /** The same key still down: only lists that are scrolled through care. */
  onHold: (a: Act) => void = () => {};
  onAny: () => void = () => {};
  private down = new Map<string, number>(); private tap = new Set<Act>(); private mark = 0; private last = new Set<number>(); private eaten = new Set<number>(); private tilt = 0; private flushed = false;
  /** Set by the touch controls. */
  readonly touch = { steer: 0, dy: 0, held: new Set<Act>() };

  constructor(el: Window = window) {
    el.addEventListener('keydown', (e) => {
      if (e.altKey && e.code === 'Enter') { e.preventDefault(); if (!e.repeat) this.onAct('full'); return; }
      const a = KEYS[e.code]; if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (a) e.preventDefault(); if (e.repeat) { if (a) this.onHold(a); return; }
      this.device = 'keys'; this.down.set(e.code, performance.now()); this.onAny();
      if (a) { this.tap.add(a); this.onAct(a); }
    }, { passive: false });
    el.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    el.addEventListener('blur', () => { this.down.clear(); this.touch.held.clear(); this.touch.steer = 0; });
  }
  press(a: Act) { this.device = 'touch'; this.touch.held.add(a); this.tap.add(a); this.onAct(a); }
  release(a: Act) { this.touch.held.delete(a); }
  /** Forget everything held, so the press that picked a menu item doesn't also hop the bike. */
  flush() { this.down.clear(); this.tap.clear(); this.touch.held.clear(); this.last.forEach((i) => this.eaten.add(i)); this.flushed = true; }
  /** Call on takeoff and when a wheelie starts: throttle and brake held from before no longer count as a trick direction. */
  newPhrase() { this.mark = performance.now(); }
  private held(a: Act, since = -1) { for (const [c, t] of this.down) if (KEYS[c] === a && t > since) return true; return this.touch.held.has(a); }

  read(): Pad {
    const p = this.pad, on = (a: Act) => (this.held(a) || this.tap.has(a) ? 1 : 0), s = this.mark - 60;
    p.thr = on('thr'); p.brk = on('brk'); p.steer = clamp(on('right') - on('left') + this.touch.steer, -1, 1);
    p.dx = p.steer; p.dy = clamp((this.held('thr', s) ? 1 : 0) - (this.held('brk', s) ? 1 : 0) + this.touch.dy, -1, 1); if (this.touch.held.size && this.device === 'touch') p.dy = this.touch.dy;
    for (const k of HELD) (p as unknown as Record<string, boolean>)[k] = !!on(k);
    this.gamepad(p); p.tied = this.device === 'keys';
    this.tap.clear();
    return p;
  }
  private gamepad(p: Pad) {
    let g: Gamepad | null | undefined; try { g = navigator.getGamepads?.().find((x) => x && x.connected && x.buttons.length >= 12); } catch { return; } // embedded pages may not be allowed to ask
    if (!g) return; const pads = g.buttons; for (const i of this.eaten) if (!pads[i]?.pressed) this.eaten.delete(i);
    const b = (i: number) => (pads[i]?.pressed ?? false) && !this.eaten.has(i), v = (i: number) => pads[i]?.value ?? 0, dz = (x: number) => (Math.abs(x) < 0.16 ? 0 : (Math.abs(x) - 0.16) / 0.84 * Math.sign(x));
    const x = dz(g.axes[0] ?? 0) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0), stick = -dz(g.axes[1] ?? 0), y = stick + (b(12) ? 1 : 0) - (b(13) ? 1 : 0), now = new Set<number>(); pads.forEach((q, i) => { if (q.pressed) now.add(i); });
    if (now.size || Math.abs(x) > 0.3) this.device = 'pad'; if (this.device !== 'pad') return;
    p.steer = clamp(p.steer + Math.sign(x) * Math.abs(x) ** 1.35, -1, 1); p.dx = clamp(p.dx + x, -1, 1); p.dy = clamp(p.dy + y, -1, 1); p.thr = Math.max(p.thr, v(7)); p.brk = Math.max(p.brk, v(6));
    p.hop ||= b(0); p.style ||= b(1); p.flick ||= b(2); p.grind ||= b(3); p.wheelie ||= b(4); p.vamp ||= b(5); p.boost ||= b(10) || b(11);
    const rx = g.axes[2] ?? 0, ry = g.axes[3] ?? 0; if (Math.hypot(rx, ry) > 0.62) { this.device = 'pad'; if (Math.abs(ry) > Math.abs(rx)) { if (ry < 0) p.fflip = true; else p.bflip = true; } else if (rx < 0) p.whip = true; else p.turn = true; } // right stick: push for a frontflip, pull for a backflip
    const map: Record<number, Act> = { 9: 'pause', 8: 'reset', 0: 'ok', 1: 'back', 12: 'thr', 13: 'brk', 14: 'left', 15: 'right' }, lx = dz(g.axes[0] ?? 0), tilt = Math.max(Math.abs(stick), Math.abs(lx)) < 0.55 ? 0 : Math.abs(stick) > Math.abs(lx) ? Math.sign(stick) : 2 * Math.sign(lx);
    if (tilt && tilt !== this.tilt) this.onAct(tilt === 1 ? 'thr' : tilt === -1 ? 'brk' : tilt === 2 ? 'right' : 'left'); this.tilt = tilt; // the stick moves through menus too
    const was = this.last; this.last = now; this.flushed = false; // `last` first, so a flush inside onAct also swallows the button that caused it
    for (const i of now) if (!was.has(i)) { this.onAny(); if (map[i]) this.onAct(map[i]); }
    if (this.flushed) for (const k of HELD) (p as unknown as Record<string, boolean>)[k] = false;
  }
}
