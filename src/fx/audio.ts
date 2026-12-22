/** All sound effects, made from oscillators and noise. Nothing is loaded. */
import { clamp, lerp, sat } from '../core/math';
import type { Ev, Sim } from '../game/sim';
import { S } from '../world/geo';
import { Music } from './music';

/** Something that sounds all the time, turned up and down by the simulation. */
interface Loop { g: GainNode; f?: BiquadFilterNode; o?: OscillatorNode }

export class Sound {
  music = true;
  private c: BaseAudioContext | null = null; private out!: GainNode; private fx!: GainNode; private mf!: BiquadFilterNode; private mg!: GainNode; private song!: Music; private white!: AudioBuffer;
  private l: Record<string, Loop> = {}; private muffle = 0; private kn = 0; private pitch = 0;

  /** Browsers only allow sound after the player has touched something. */
  unlock() { if (!this.c) { try { this.attach(new AudioContext({ latencyHint: 'interactive' })); } catch { return; } } const c = this.c as AudioContext; if (c.state === 'suspended') void c.resume(); }
  attach(c: BaseAudioContext) {
    this.c = c;
    // Soft clip instead of a compressor: leaves normal levels and every transient alone, and rounds off pile-ups.
    const lim = c.createWaveShaper(), cv = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = ((i - 1024) / 1024) * 3, m = Math.abs(x); cv[i] = Math.sign(x) * (m < 0.6 ? m : 0.6 + 0.38 * Math.tanh((m - 0.6) / 0.38)); } lim.curve = cv; lim.connect(c.destination); this.out = c.createGain(); this.out.gain.value = 0.8 / 3; this.out.connect(lim);
    this.fx = c.createGain(); this.fx.connect(this.out); this.mf = c.createBiquadFilter(); this.mf.type = 'lowpass'; this.mf.frequency.value = 18000; this.mg = c.createGain(); this.mg.gain.value = this.music ? 0.55 : 0; this.mf.connect(this.mg); this.mg.connect(this.out); this.song = new Music(c); this.song.out.connect(this.mf);
    this.white = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.white.getChannelData(0); let s = 1; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
    const osc = (type: OscillatorType, to: AudioNode): OscillatorNode => { const o = c.createOscillator(); o.type = type; o.connect(to); o.start(); return o; }, gain = () => { const g = c.createGain(); g.gain.value = 0; g.connect(this.fx); return g; };
    const noise = (type: BiquadFilterType, fr: number, q: number): Loop => { const n = c.createBufferSource(), f = c.createBiquadFilter(), g = gain(); n.buffer = this.white; n.loop = true; f.type = type; f.frequency.value = fr; f.Q.value = q; n.connect(f); f.connect(g); n.start(0, Math.random()); return { g, f }; };
    const g1 = gain(), g3 = gain(), f2 = c.createBiquadFilter(), g2 = gain(); f2.type = 'bandpass'; f2.Q.value = 1.4; f2.connect(g2); const g4 = gain(), f4 = c.createBiquadFilter(); f4.type = 'lowpass'; f4.frequency.value = 420; f4.connect(g4);
    this.l = { hum: { g: g1, o: osc('triangle', g1) }, buzz: { g: g2, f: f2, o: osc('sawtooth', f2) }, whine: { g: g3, o: osc('sine', g3) }, knob: { g: g4, o: osc('sawtooth', f4) }, tyre: noise('bandpass', 900, 0.7), wind: noise('lowpass', 500, 0.3), skid: noise('bandpass', 1150, 5), skid2: noise('bandpass', 1730, 8), gr1: noise('bandpass', 1900, 9), gr2: noise('bandpass', 3500, 12), gr3: noise('bandpass', 700, 1.2) };
  }
  toggleMusic() { this.music = !this.music; if (this.c) this.mg.gain.setTargetAtTime(this.music ? 0.55 : 0, this.c.currentTime, 0.05); }

  frame(s: Sim, live: boolean, dt: number) {
    const c = this.c; if (!c) return; const t = c.currentTime, set = (p: AudioParam, v: number, k = 0.03) => p.setTargetAtTime(v, t, k), l = this.l, on = live && s.mode !== 'bail' ? 1 : 0;
    const v = Math.abs(s.speed), ground = s.mode === 'ground', air = s.mode === 'air' || s.mode === 'vert', load = s.load * on, dirt = s.surf === S.DIRT;
    // An electric motor sings with wheel speed, and louder when it pulls.
    this.pitch = lerp(this.pitch, v + (air ? load * 9 : 0), 1 - Math.exp(-(air ? 5 : 18) * dt)); const f = 62 + this.pitch * 33, a = on * sat(this.pitch / 2.5) * (0.22 + 0.78 * load);
    set(l.hum.o!.frequency, f); set(l.hum.g.gain, a * 0.10); set(l.buzz.o!.frequency, f * 2.01); set(l.buzz.f!.frequency, f * 4.2); set(l.buzz.g.gain, a * 0.085); set(l.whine.o!.frequency, Math.min(7000, f * 5.93)); set(l.whine.g.gain, a * 0.016 * (s.boosting ? 2.4 : 1));
    set(l.knob.o!.frequency, 8 + v * 13); set(l.knob.g.gain, on * (ground ? 1 : 0) * (dirt ? 0.015 : 0.05) * sat(v / 9)); set(l.tyre.f!.frequency, dirt ? 420 : 760 + v * 34); set(l.tyre.g.gain, on * (ground ? 1 : 0) * sat(v / 22) * (dirt ? 0.30 : 0.13));
    const av = air ? s.vel.length() : v; set(l.wind.f!.frequency, 260 + av * 42, 0.1); set(l.wind.g.gain, live ? sat(av / 27) ** 2 * 0.34 : 0, 0.1);
    const sk = on * (ground ? 1 : 0) * sat(v / 7) * Math.max(s.slide > 0.3 ? s.slide : 0, s.prev.brk > 0.5 && v > 5 && !s.bal ? 0.35 : 0) * (dirt ? 0.25 : 1); set(l.skid.g.gain, sk * 0.42); set(l.skid2.g.gain, sk * 0.20); set(l.skid.f!.frequency, 1000 + v * 12 + Math.random() * 60);
    const g = s.grind, m = g?.rail.o.metal ? 1 : 0, q = g ? on * (0.5 + 0.5 * sat(v / 18)) : 0; set(l.gr1.g.gain, q * (m ? 0.62 : 0.10)); set(l.gr2.g.gain, q * (m ? 0.42 : 0.04)); set(l.gr3.g.gain, q * (m ? 0.12 : 0.42)); set(l.gr1.f!.frequency, 1500 + v * 34 + Math.random() * 120);
    // Music: hotter with the combo, under water after a crash and in menus.
    this.muffle = Math.max(0, this.muffle - dt); this.song.heat = live ? sat(0.16 + s.combo.mult / 13) : 0.12; set(this.mf.frequency, this.muffle > 0 ? 380 : live ? 18000 : 900, this.muffle > 0 ? 0.03 : 0.25); if (this.music) this.song.schedule(t, t + 0.16); this.kn -= dt;
  }
  /** Offline checks need the music without a running game. */
  prerender(sec: number, heat: number) { this.song.heat = heat; this.song.schedule(0, sec); }

  // ------------------------------------------------------------------ one-shots
  private env(vol: number, t: number, len: number, att = 0.002) { const g = this.c!.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0005, t + len); g.connect(this.fx); return g; }
  private tone(f0: number, f1: number, len: number, vol: number, type: OscillatorType = 'sine', at = 0) { const c = this.c!, t = c.currentTime + at, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.8); o.connect(this.env(vol, t, len)); o.start(t); o.stop(t + len + 0.02); }
  private hiss(f0: number, f1: number, len: number, vol: number, q = 1, type: BiquadFilterType = 'bandpass', at = 0, att = 0.004) { const c = this.c!, t = c.currentTime + at, n = c.createBufferSource(), f = c.createBiquadFilter(); n.buffer = this.white; n.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len * 0.85); n.connect(f); f.connect(this.env(vol, t, len, att)); n.start(t, Math.random() * 1.5); n.stop(t + len + 0.02); }
  private bell(m: number, at: number, vol: number, len = 0.5) { const f = 440 * 2 ** ((m - 69) / 12); this.tone(f, f, len, vol, 'triangle', at); this.tone(f * 2.76, f * 2.76, len * 0.5, vol * 0.35, 'sine', at); }
  private stab(ms: number[], len: number, vol: number, at = 0) { const c = this.c!, t = c.currentTime + at, f = c.createBiquadFilter(), g = this.env(vol, t, len, 0.006); f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(3800, t); f.frequency.exponentialRampToValueAtTime(420, t + len); f.connect(g); for (const m of ms) for (const d of [-8, 8]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 440 * 2 ** ((m - 69) / 12); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + len + 0.02); } }
  private thump(k: number) { this.tone(105 + 40 * k, 42, 0.20, 0.55 * k, 'sine'); this.hiss(700, 220, 0.12, 0.45 * k, 0.6, 'lowpass'); }
  knock(v: number) { if (!this.c || this.kn > 0) return; this.kn = 0.05; const k = sat(v / 13); this.thump(0.35 + 0.65 * k); if (k > 0.35) this.hiss(2600, 900, 0.10, 0.20 * k, 2); if (k > 0.5) for (const f of [612, 1043, 1711]) this.tone(f, f * 0.98, 0.22, 0.05 * k, 'square'); }

  play(n: 'goal' | 'start' | 'buzzer' | 'tick') {
    if (!this.c) return;
    if (n === 'tick') this.tone(1500, 900, 0.035, 0.10, 'square'); if (n === 'buzzer') { this.tone(196, 196, 1.0, 0.20, 'square'); this.tone(207, 207, 1.0, 0.18, 'sawtooth'); }
    if (n === 'start') { this.stab([42, 49, 54, 57], 0.9, 0.30); this.hiss(300, 5200, 0.5, 0.18, 0.8); } if (n === 'goal') [66, 69, 73, 78].forEach((m, i) => { this.bell(m, i * 0.085, 0.17, 0.6); this.stab([m - 24], 0.25, 0.10, i * 0.085); });
  }
  event(e: Ev, s: Sim) {
    if (!this.c) return;
    switch (e.k) {
      case 'hop': this.hiss(260, 1300, 0.16, 0.60 + 0.45 * e.power, 0.8); this.tone(140, 290, 0.11, 0.26 + 0.10 * e.power); break;
      case 'lip': this.hiss(420, 1700, 0.30, 0.60, 0.7); break;
      case 'land': this.thump(clamp(e.impact / 12, 0.16, 1)); if (e.surf === S.METAL) for (const f of [231, 397, 655]) this.tone(f, f, 0.35, 0.05); break;
      case 'revert': this.hiss(1700, 800, 0.28, 1.35, 2.4); break;
      case 'bump': this.thump(sat(e.v / 14)); break;
      case 'trick': if (/Vamp|Moonwalk|Coffin/.test(e.name)) { this.stab([42, 45, 49, 54], 0.8, 0.20); for (let i = 0; i < 9; i++) this.hiss(1400, 700, 0.045, 0.20 - i * 0.017, 1.4, 'bandpass', 0.04 + i * 0.052); } else { this.hiss(380, 2300, 0.24, 1.05, 1.1, 'bandpass', 0, 0.06); this.tone(520, 880, 0.07, 0.11, 'triangle'); } break;
      case 'grind': if (e.metal) for (const f of [523, 871, 1433, 2210, 3170]) this.tone(f, f * 0.995, 0.40, 0.085, 'triangle'); this.hiss(e.metal ? 3200 : 900, 700, 0.14, 0.75, 1.2); break;
      case 'grindEnd': this.hiss(2400, 900, 0.08, 0.16, 2); break;
      case 'bank': { const n = clamp(Math.floor(Math.log10(Math.max(10, e.total)) * 1.6) - 1, 1, 7), sc = [66, 69, 73, 78, 81, 85, 90]; for (let i = 0; i < n; i++) this.bell(sc[i], i * 0.055, 0.13, 0.45); if (e.total > 20000) this.stab([42, 49, 54], 1.0, 0.26); break; }
      case 'gap': this.stab([54, 61, 66], 0.55, 0.26); this.bell(85, 0.05, 0.14, 0.7); break;
      case 'cell': [66, 73, 78, 85, 90].forEach((m, i) => this.bell(m, i * 0.045, 0.15, 0.5)); this.hiss(600, 6000, 0.4, 0.14, 1); break;
      case 'coil': this.tone(2600, 130, 0.24, 0.20, 'sawtooth'); this.tone(100, 100, 0.40, 0.24, 'square'); for (let i = 0; i < 7; i++) this.hiss(5200, 2600, 0.028, 0.30, 0.8, 'highpass', Math.random() * 0.28); break;
      case 'bail': this.muffle = 1.5; this.thump(1); this.hiss(1800, 260, 0.50, 0.42, 0.7); this.tone(310, 58, 0.62, 0.22, 'sawtooth'); break;
      case 'drop': this.stab([40, 41], 0.7, 0.18, 0.12); break;
      case 'splash': this.hiss(3800, 320, 1.1, 0.70, 0.5, 'lowpass'); this.tone(90, 40, 0.4, 0.4); break;
      case 'respawn': this.hiss(5000, 500, 0.22, 0.10, 1); break;
      case 'wheelie': this.hiss(300, 900, 0.15, 1.15, 0.9); break;
      default: void s;
    }
  }
}
