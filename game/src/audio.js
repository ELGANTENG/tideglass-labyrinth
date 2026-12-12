// Tiny WebAudio synth: no audio files, everything is generated.
// A soft tide pad under bright plucks for keys, steps and the beacon.

let ctx = null;
let muted = false;
let padNodes = null;

export function setMuted(value) { muted = value; return muted; }
export function isMuted() { return muted; }

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, when = 0, slideTo = null) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const t = ac.currentTime + when;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(gain, t + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t); osc.stop(t + dur + 0.05);
}

export function startTidePad() {
  if (muted || padNodes) return;
  const ac = ensureContext();
  if (!ac) return;
  const gain = ac.createGain();
  gain.gain.value = 0.028;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 520;
  const oscs = [110, 164.8, 220].map((f) => {
    const o = ac.createOscillator();
    o.type = 'triangle'; o.frequency.value = f;
    o.connect(filter); o.start();
    return o;
  });
  const lfo = ac.createOscillator();
  const lfoGain = ac.createGain();
  lfo.frequency.value = 0.09; lfoGain.gain.value = 190;
  lfo.connect(lfoGain).connect(filter.frequency); lfo.start();
  filter.connect(gain).connect(ac.destination);
  padNodes = { oscs, lfo, gain };
}

export const sfx = {
  step() { tone(320 + Math.random() * 60, 0.07, 'sine', 0.025); },
  bump() { tone(140, 0.12, 'square', 0.05, 0, 90); },
  key(n) { [660, 880, 1174].slice(0, n + 1).forEach((f, i) => tone(f, 0.32, 'triangle', 0.14, i * 0.09)); },
  unlock() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, 'triangle', 0.15, i * 0.11)); },
  hurt() { tone(300, 0.3, 'sawtooth', 0.1, 0, 120); },
  compass() { tone(990, 0.5, 'sine', 0.09, 0, 1480); },
  dash() { tone(420, 0.22, 'sine', 0.08, 0, 900); },
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.55, 'triangle', 0.16, i * 0.13)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, 'triangle', 0.13, i * 0.16)); },
};
