/** The soundtrack: gothic organ over distorted 808s, written as patterns and synthesised live. Opens up as the combo grows. */
import { rng, sat } from '../core/math';

const BPM = 152, STEP = 60 / BPM / 4, ROOT = 30; // F# minor
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Two bars per chord: F#m, D, Bm, C#. */
const BASS = [30, 38, 35, 37], CHORD = [[54, 57, 61, 66], [54, 57, 62, 66], [54, 59, 62, 66], [53, 56, 61, 65]];
const HITS = [[0, 6, 10], [0, 3, 10, 13], [0, 6, 10], [0, 7, 10, 14]];
/** Lead, in semitones above F#3, on a 3-3-2-3-3-2 rhythm. */
const LEAD = [[12, 12, 10, 12, 15, 12], [12, 12, 10, 7, 8, 7], [12, 12, 10, 12, 14, 12], [8, 8, 7, 8, 10, 12], [17, 17, 15, 14, 12, 14], [12, 12, 10, 8, 7, 5], [11, 11, 12, 14, 11, 7], [11, 7, 11, 12, 14, 17]], BEAT = [0, 3, 6, 8, 11, 14];

export class Music {
  readonly out: GainNode;
  /** 0..1: how hot the combo is. */
  heat = 0;
  private duck: GainNode; private lead: BiquadFilterNode; private drive: WaveShaperNode; private drums: GainNode; private bass: GainNode; private organ: PeriodicWave; private smp: Record<'kick' | 'sub' | 'clap' | 'hat' | 'open', AudioBuffer>;
  private step = 0; private at = -1; private r = rng(7);

  constructor(private c: BaseAudioContext) {
    this.out = c.createGain(); this.drums = c.createGain(); this.drums.gain.value = 0.80; this.bass = c.createGain(); this.bass.gain.value = 0.40; this.duck = c.createGain(); this.drums.connect(this.out); this.bass.connect(this.out); this.duck.connect(this.out);
    this.lead = c.createBiquadFilter(); this.lead.type = 'lowpass'; this.lead.Q.value = 3.5; this.lead.frequency.value = 900; const sh = (this.drive = c.createWaveShaper()), cv = new Float32Array(513); for (let i = 0; i < 513; i++) cv[i] = Math.tanh(((i - 256) / 256) * 2.6) * 0.8; sh.curve = cv; sh.connect(this.lead);
    const g = c.createGain(); g.gain.value = 0.62; this.lead.connect(g); g.connect(this.duck); const d = c.createDelay(1), fb = c.createGain(), dg = c.createGain(), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 600; d.delayTime.value = STEP * 3; fb.gain.value = 0.36; dg.gain.value = 0.30; g.connect(d); d.connect(hp); hp.connect(fb); fb.connect(d); hp.connect(dg); dg.connect(this.duck);
    const im = new Float32Array(17); [[1, 0.8], [2, 1], [3, 0.55], [4, 0.6], [6, 0.32], [8, 0.38], [12, 0.12], [16, 0.16]].forEach(([k, v]) => (im[k] = v)); this.organ = c.createPeriodicWave(new Float32Array(17), im);
    this.smp = this.render();
  }
  private render() {
    const sr = this.c.sampleRate, r = this.r, make = (len: number, f: (t: number, i: number) => number) => { const b = this.c.createBuffer(1, Math.ceil(len * sr), sr), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = f(i / sr, i) * Math.min(1, (d.length - i) / 200); return b; };
    const nz = () => r() * 2 - 1; let p = 0, q = 0, a = 0, b = 0, l = 0;
    return {
      kick: make(0.30, (t) => { p += ((44 + 170 * Math.exp(-t * 36)) * 2 * Math.PI) / sr; return Math.sin(p) * Math.exp(-t * 10) + nz() * 0.35 * Math.exp(-t * 420); }),
      sub: make(1.5, (t) => { q += ((hz(ROOT) * (1 + 0.8 * Math.exp(-t * 48))) * 2 * Math.PI) / sr; return Math.tanh(4.2 * (Math.sin(q) + 0.22) * Math.min(1, t * 500) * Math.exp(-t * 1.9)) * 0.80 - 0.10 * Math.min(1, t * 500) * Math.exp(-t * 3); }),
      clap: make(0.30, (t) => { const e = [0, 0.011, 0.023].reduce((s, o) => s + (t >= o ? Math.exp(-(t - o) * 210) : 0), 0) * 0.55 + (t > 0.03 ? Math.exp(-(t - 0.03) * 19) * 0.6 : 0), n = nz(); a += (n - a) * 0.42; b += (a - b) * 0.09; return (a - b) * e * 2.0; }),
      hat: make(0.07, (t) => { const n = nz(), o = n - l; l = n; return o * 0.70 * Math.exp(-t * 80); }), open: make(0.34, (t) => { const n = nz(), o = n - l; l = n; return o * 0.55 * Math.exp(-t * 13); }),
    };
  }
  private hit(b: AudioBuffer, t: number, vol: number, to: AudioNode, rate = 1, len = 0, slide = 0) {
    const s = this.c.createBufferSource(), g = this.c.createGain(); s.buffer = b; s.playbackRate.setValueAtTime(rate, t); if (slide) { s.playbackRate.setValueAtTime(rate, t + len * 0.45); s.playbackRate.exponentialRampToValueAtTime(rate * slide, t + len * 0.75); }
    g.gain.setValueAtTime(vol, t); if (len) { g.gain.setValueAtTime(vol, t + len - 0.03); g.gain.linearRampToValueAtTime(0, t + len); } s.connect(g); g.connect(to); s.start(t); if (len) s.stop(t + len + 0.01);
  }
  private tone(m: number, t: number, len: number, vol: number, to: AudioNode, wave: OscillatorType | PeriodicWave, det = 0, att = 0.004, rel = 0.05) {
    const o = this.c.createOscillator(), g = this.c.createGain(); if (wave instanceof PeriodicWave) o.setPeriodicWave(wave); else o.type = wave; o.frequency.value = hz(m); o.detune.value = det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.setValueAtTime(vol, Math.max(t + att, t + len - rel)); g.gain.linearRampToValueAtTime(0, t + len); o.connect(g); g.connect(to); o.start(t); o.stop(t + len + 0.02);
  }
  /** Queue everything that should sound before `until`. */
  schedule(now: number, until: number) {
    if (this.at < now) { this.at = Math.max(this.at + STEP, now + 0.05); if (this.at < now + 0.05) this.at = now + 0.05; }
    this.lead.frequency.setTargetAtTime(650 + 7600 * sat(this.heat) ** 1.3, now, 0.25);
    while (this.at < until) { this.play(this.step, this.at); this.step++; this.at += STEP; }
  }
  private play(n: number, t: number) {
    const st = n % 16, bar = Math.floor(n / 16), sec = Math.floor(bar / 8) % 4, b8 = bar % 8, ch = b8 >> 1, full = sec === 1 || sec === 2, r = this.r;
    // ---- drums and bass
    const hits = HITS[bar % 4], k = hits.indexOf(st), rest = sec === 3 && b8 < 4;
    if (k >= 0 && !rest) { const next = hits[k + 1] ?? 16, last = k === hits.length - 1; this.hit(this.smp.sub, t, 0.9, this.bass, 2 ** ((BASS[ch] - ROOT) / 12), (next - st) * STEP * 0.98, last && bar % 4 === 3 ? 2 : 0); this.hit(this.smp.kick, t, 0.85, this.drums); const g = this.duck.gain; g.setValueAtTime(0.42, t); g.linearRampToValueAtTime(1, t + 0.19); }
    if (st === 8 && sec !== 0) this.hit(this.smp.clap, t, 0.95, this.drums); if (sec === 0 && st === 8 && b8 >= 4) this.hit(this.smp.clap, t, 0.62, this.drums);
    if (b8 === 7 && st >= 12) this.hit(this.smp.clap, t, 0.22 + (st - 12) * 0.10, this.drums, 1 + (st - 12) * 0.08);
    if (st % 2 === 0 && !(sec === 0 && b8 < 2)) this.hit(this.smp.hat, t, st % 4 === 0 ? 0.62 : 0.40, this.drums, 0.96 + r() * 0.08); if (full && (st === 5 || st === 11) && r() < 0.6) this.hit(this.smp.hat, t, 0.28, this.drums);
    if (st >= 14 && bar % 2 === 1) for (let i = 0; i < 3; i++) this.hit(this.smp.hat, t + (i * STEP) / 3, 0.30 + 0.09 * i, this.drums, 1.05); if (st === 14 && bar % 4 === 2) this.hit(this.smp.open, t, 0.34, this.drums);
    // ---- organ: held chords, thinner when the lead is busy
    if (st === 0 && bar % 2 === 0) for (const [i, m] of CHORD[ch].entries()) { const v = (full ? 0.050 : 0.105) * (i ? 1 : 1.2); this.tone(m, t, STEP * 32, v, this.duck, this.organ, i * 3 - 4, 0.05, 0.25); if (!full) this.tone(m - 12, t, STEP * 32, v * 0.6, this.duck, this.organ, 5, 0.08, 0.3); }
    if (st === 0 && b8 === 0) { this.tone(78, t, 2.6, 0.045, this.duck, 'sine', 0, 0.003, 2.5); this.tone(78 + 14.8, t, 1.6, 0.020, this.duck, 'sine', 0, 0.003, 1.5); this.tone(78 + 21.1, t, 0.9, 0.012, this.duck, 'sine', 0, 0.003, 0.8); } // a bell tolls
    // ---- lead
    const i = BEAT.indexOf(st); if (i >= 0 && (full || (sec === 3 && b8 >= 2) || (sec === 0 && b8 >= 6))) { const m = 54 + LEAD[b8][i], len = STEP * (i === 2 || i === 5 ? 1.7 : 2.6); this.tone(m, t, len, 0.30, this.drive, 'sawtooth', -9); this.tone(m, t, len, 0.30, this.drive, 'sawtooth', 9); if (sec === 2) this.tone(m + 12, t, len * 0.8, 0.13, this.drive, 'square', 3); }
  }
}
