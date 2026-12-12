// Процедурный саунд-дизайн на WebAudio: слоистые, тактильные звуки без файлов.
import { S } from '../state';
/** V10: виброотклик (Android/Chrome — Samsung S24). */
export function haptic(ms: number) { try { if (S.settings?.haptics && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* нет API */ } }
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let bus: GainNode | null = null;
let verb: ConvolverNode | null = null;
let muted = false;
let noiseBuf: AudioBuffer | null = null;
const lastPlay: Record<string, number> = {};

function impulse(c: AudioContext, sec: number, decay: number) {
  const len = Math.floor(c.sampleRate * sec); const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return b;
}

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return;
  ctx = new AC() as AudioContext;
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
  master.connect(comp); comp.connect(ctx.destination);
  bus = ctx.createGain(); bus.gain.value = 1; bus.connect(master);
  verb = ctx.createConvolver(); verb.buffer = impulse(ctx, 1.4, 3);
  const vg = ctx.createGain(); vg.gain.value = 0.22; verb.connect(vg); vg.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.0, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function setMuted(m: boolean) {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.03);
}

function throttle(key: string, ms: number): boolean {
  const now = performance.now();
  if (lastPlay[key] && now - lastPlay[key] < ms) return false;
  lastPlay[key] = now; return true;
}
function out(wet: boolean) { return wet && verb ? [bus!, verb] : [bus!]; }

function tone(freq: number, dur: number, type: OscillatorType, vol: number, o: { slide?: number; delay?: number; wet?: boolean; attack?: number; detune?: number; lp?: number } = {}) {
  if (!ctx || !bus || muted) return;
  const t = ctx.currentTime + (o.delay || 0);
  const osc = ctx.createOscillator(); const g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (o.detune) osc.detune.value = o.detune;
  if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t + dur);
  const a = o.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node: AudioNode = osc;
  if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); node = f; }
  node.connect(g); for (const d of out(!!o.wet)) g.connect(d);
  osc.start(t); osc.stop(t + dur + 0.03);
}
function noise(dur: number, vol: number, freq: number, o: { q?: number; delay?: number; type?: BiquadFilterType; sweep?: number; wet?: boolean } = {}) {
  if (!ctx || !bus || !noiseBuf || muted) return;
  const t = ctx.currentTime + (o.delay || 0);
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = o.q ?? 0.8;
  if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); for (const d of out(!!o.wet)) g.connect(d);
  s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.03);
}
/** Глухой саб-удар — основа «дорогих» взрывов. */
function thump(vol: number, from = 150, to = 40, dur = 0.35, delay = 0) { tone(from, dur, 'sine', vol, { slide: to, delay, attack: 0.002 }); }
function click(vol = 0.09, delay = 0) { noise(0.025, vol, 5500, { type: 'highpass', delay }); tone(2400, 0.03, 'square', vol * 0.25, { delay }); }

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
const note = (base: number, step: number) => base * Math.pow(2, SCALE[Math.min(step, SCALE.length - 1)] / 12);

export const sfx = {
  merge(tier: number) {
    click(0.12);
    const base = 261.6 * Math.pow(2, Math.min(tier - 1, 14) / 12 * 1.5);
    // мажорная триада + октава, плавно растёт с тиром
    [1, 1.26, 1.5, 2].forEach((m, i) => { tone(base * m, 0.5, 'triangle', 0.11, { delay: i * 0.045, wet: true }); tone(base * m * 2, 0.3, 'sine', 0.035, { delay: i * 0.045 + 0.01 }); });
    tone(base * 3, 0.7, 'sine', 0.04, { slide: base * 4, delay: 0.16, wet: true });
    thump(0.18, 180, 55, 0.22);
    if (tier >= 6) noise(0.5, 0.05, 2000, { type: 'bandpass', sweep: 9000, wet: true, q: 2 });
  },
  spawn() { if (!throttle('spawn', 50)) return; click(0.08); tone(440, 0.16, 'sine', 0.09, { slide: 990 }); tone(660, 0.18, 'triangle', 0.04, { slide: 1320, delay: 0.03, wet: true }); },
  shot(kind: string) {
    if (!throttle('shot' + kind, 75)) return;
    switch (kind) {
      case 'bolt': noise(0.05, 0.05, 3500, { type: 'bandpass', q: 3 }); tone(1100, 0.05, 'triangle', 0.025, { slide: 500 }); break;
      case 'shell': case 'mech': thump(0.1, 200, 60, 0.12); noise(0.1, 0.07, 1400, { sweep: 300 }); break;
      case 'flame': noise(0.28, 0.06, 900, { sweep: 2600, q: 0.5 }); break;
      case 'frost': tone(1800, 0.18, 'sine', 0.04, { slide: 3200, wet: true }); noise(0.1, 0.03, 6000, { type: 'highpass' }); break;
      case 'tesla': sfx.zap(); break;
      case 'rocket': noise(0.38, 0.07, 500, { sweep: 2200 }); tone(300, 0.3, 'sawtooth', 0.02, { slide: 900, lp: 1200 }); break;
      case 'rail': tone(2200, 0.3, 'sawtooth', 0.035, { slide: 180, lp: 4000, wet: true }); thump(0.08, 120, 50, 0.2); break;
      case 'archon': tone(880, 0.35, 'sawtooth', 0.025, { slide: 1760, lp: 3000, wet: true }); tone(1320, 0.35, 'triangle', 0.03, { wet: true }); break;
      case 'mortar': thump(0.16, 110, 35, 0.35); noise(0.15, 0.05, 600); break;
      case 'solar': tone(520, 0.5, 'triangle', 0.05, { slide: 1300, wet: true }); noise(0.4, 0.04, 3000, { type: 'bandpass', sweep: 800 }); break;
      case 'nova': tone(180, 0.6, 'sine', 0.1, { slide: 1100, wet: true }); noise(0.5, 0.05, 4000, { type: 'bandpass', sweep: 600, q: 2 }); break;
      case 'cannon': thump(0.24, 160, 38, 0.4); noise(0.22, 0.12, 1200, { sweep: 250 }); click(0.1); break;
    }
  },
  zap() { for (let i = 0; i < 4; i++) noise(0.035, 0.07, 3000 + Math.random() * 4000, { type: 'bandpass', q: 6, delay: i * 0.028 }); tone(95, 0.18, 'sawtooth', 0.04, { lp: 900 }); },
  shatter() { if (!throttle('shatter', 80)) return; for (let i = 0; i < 5; i++) tone(2000 + Math.random() * 3500, 0.12 + Math.random() * 0.15, 'sine', 0.03, { delay: i * 0.02, wet: true }); noise(0.18, 0.06, 7000, { type: 'highpass' }); },
  hit() { if (!throttle('hit', 40)) return; click(0.05); noise(0.05, 0.04, 2400); },
  boom(big = false) {
    if (!throttle('boom', big ? 60 : 100)) return;
    thump(big ? 0.42 : 0.2, big ? 130 : 170, big ? 28 : 45, big ? 0.8 : 0.35);
    noise(big ? 0.9 : 0.35, big ? 0.28 : 0.12, big ? 1800 : 2200, { sweep: big ? 120 : 300, wet: big });
    if (big) noise(1.2, 0.08, 400, { delay: 0.05, wet: true });
  },
  coin() { if (!throttle('coin', 45)) return; const b = 1568 * (1 + Math.random() * 0.06); tone(b, 0.07, 'square', 0.02, { lp: 6000 }); tone(b * 1.5, 0.14, 'triangle', 0.03, { delay: 0.04, wet: true }); },
  coinCascade(n = 6) { for (let i = 0; i < n; i++) tone(note(1046, i % 8), 0.12, 'triangle', 0.035, { delay: i * 0.045, wet: true }); },
  tap() { click(0.08); tone(620, 0.06, 'triangle', 0.05, { slide: 1000 }); },
  click() { click(0.07); },
  roar() { tone(110, 0.9, 'sawtooth', 0.09, { slide: 55, lp: 900 }); tone(82, 1.0, 'square', 0.05, { slide: 41, lp: 600, delay: 0.05 }); noise(0.9, 0.12, 700, { type: 'lowpass' }); thump(0.45, 70, 25, 0.9); },
  critBreak() { thump(0.35, 160, 40, 0.8); for (let i = 0; i < 6; i++) tone(900 + i * 220, 0.18, 'triangle', 0.05, { delay: i * 0.04, wet: true }); noise(0.25, 0.08, 5000, { type: 'highpass' }); },
  alarm() { for (let i = 0; i < 3; i++) { tone(440, 0.24, 'sawtooth', 0.06, { slide: 310, delay: i * 0.3, lp: 2000 }); tone(220, 0.24, 'square', 0.03, { delay: i * 0.3, lp: 900 }); } thump(0.3, 90, 30, 0.6); },
  fanfare() {
    // «медная» фанфара: пилообразные аккорды через фильтр
    const chords = [[392, 494, 587], [523, 659, 784], [587, 740, 880], [784, 988, 1175]];
    chords.forEach((ch, i) => ch.forEach(f => { tone(f, 0.42, 'sawtooth', 0.035, { delay: i * 0.12, lp: 2600, attack: 0.02, wet: true }); tone(f / 2, 0.42, 'triangle', 0.03, { delay: i * 0.12 }); }));
    thump(0.2, 140, 50, 0.3, 0.36);
  },
  error() { tone(220, 0.12, 'square', 0.04, { slide: 150, lp: 1500 }); click(0.05); },
  reward() { [0, 2, 4, 5, 7].forEach((s, i) => tone(note(784, s), 0.35, 'triangle', 0.07, { delay: i * 0.06, wet: true })); sfx.coinCascade(5); },
  whoosh() { noise(0.35, 0.08, 400, { type: 'bandpass', sweep: 4000, q: 1.5 }); },
  cardFlip(i: number) { click(0.1, i * 0.12); tone(note(523, i * 2), 0.25, 'triangle', 0.06, { delay: i * 0.12, wet: true }); noise(0.12, 0.04, 2000, { type: 'bandpass', sweep: 6000, delay: i * 0.12 }); },
  perkPick(r: number) { sfx.fanfare(); for (let i = 0; i <= r + 2; i++) tone(note(1046, i * 2), 0.4, 'sine', 0.04, { delay: 0.3 + i * 0.05, wet: true }); },
  fever() { tone(110, 1.0, 'sawtooth', 0.05, { slide: 440, lp: 1800, wet: true }); noise(0.8, 0.08, 300, { type: 'bandpass', sweep: 5000 }); thump(0.3, 120, 40, 0.5, 0.6); },
  chime() { [0, 4, 7, 12, 16, 19].forEach((s2, i) => tone(note(1046, s2), 0.55, 'sine', 0.06, { delay: i * 0.055, wet: true })); tone(523, 0.9, 'triangle', 0.05, { slide: 1046, wet: true }); thump(0.25, 140, 50, 0.5); },
  wheelTick(k = 1) { if (!throttle('wtick', 25)) return; click(0.06 + 0.04 * k); tone(1800 + 900 * k, 0.035, 'square', 0.025 + 0.02 * k, { lp: 5000 }); },
  jackpot() { sfx.fanfare(); [0, 4, 7, 12, 16, 19, 24].forEach((s2, i) => tone(note(784, s2), 0.5, 'triangle', 0.07, { delay: 0.25 + i * 0.07, wet: true })); sfx.coinCascade(12); thump(0.4, 120, 40, 0.8, 0.2); },
  pop() { if (!throttle('pop', 45)) return; tone(520, 0.12, 'triangle', 0.09, { slide: 1100 }); tone(300, 0.1, 'square', 0.04, { slide: 140, lp: 1800 }); noise(0.1, 0.06, 3000, { type: 'bandpass', q: 2 }); },
  shell() { thump(0.3, 150, 40, 0.5); noise(0.3, 0.14, 4500, { type: 'highpass' }); for (let i = 0; i < 4; i++) tone(700 + i * 260, 0.14, 'triangle', 0.05, { delay: i * 0.03, wet: true }); tone(120, 0.5, 'sawtooth', 0.06, { slide: 260, lp: 1200 }); },
  arena(kind: string) {
    if (kind === 'caravan') { sfx.coinCascade(10); [0, 4, 7, 12].forEach((s2, i) => tone(note(659, s2), 0.3, 'square', 0.03, { delay: 0.1 + i * 0.08, lp: 4000, wet: true })); }
    else if (kind === 'meteor') { tone(1400, 1.1, 'sawtooth', 0.04, { slide: 80, lp: 2500, wet: true }); noise(1.2, 0.1, 3000, { sweep: 200, wet: true }); thump(0.35, 90, 30, 0.9, 0.9); }
    else if (kind === 'surge') { tone(220, 0.9, 'sawtooth', 0.05, { slide: 880, lp: 3000, wet: true }); [0, 4, 7, 12, 16].forEach((s2, i) => tone(note(523, s2), 0.4, 'triangle', 0.05, { delay: 0.3 + i * 0.05, wet: true })); }
    else { sfx.chime(); thump(0.3, 120, 40, 0.6, 0.1); for (let i = 0; i < 3; i++) click(0.1, 0.15 + i * 0.12); }
  },
  shield() { tone(660, 0.4, 'sine', 0.06, { slide: 1320, wet: true }); tone(990, 0.4, 'triangle', 0.03, { delay: 0.05, wet: true }); },
};
