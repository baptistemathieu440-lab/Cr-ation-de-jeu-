/** Petits effets sonores synthétisés (Web Audio), aucun fichier à charger. */
let ctx: AudioContext | null = null;
let volume = 0.6;

export function setVolume(v: number) {
  volume = v;
}
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, delay = 0, slide = 0) {
  if (!ctx || volume <= 0) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * volume, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, gain = 0.2, freq = 1200, delay = 0) {
  if (!ctx || volume <= 0) return;
  const t = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = gain * volume;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

export function sfx(name: string) {
  switch (name) {
    case 'click':
      return tone(660, 0.06, 'triangle', 0.12);
    case 'select':
      return tone(880, 0.07, 'triangle', 0.1);
    case 'order':
      tone(520, 0.08, 'square', 0.06);
      return tone(780, 0.08, 'square', 0.06, 0.06);
    case 'sifflet':
      tone(2300, 0.12, 'sine', 0.12);
      return tone(2600, 0.18, 'sine', 0.12, 0.13);
    case 'impact':
      return noise(0.12, 0.35, 500);
    case 'interpellation':
      tone(2400, 0.1, 'sine', 0.1);
      return noise(0.06, 0.2, 3000, 0.1);
    case 'vitre':
      noise(0.25, 0.3, 5000);
      return tone(3200, 0.2, 'triangle', 0.05, 0.02, -1500);
    case 'fanfare':
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'sawtooth', 0.06, i * 0.14));
      return;
    case 'pluie':
      return noise(1.5, 0.12, 2500);
    case 'ok':
      tone(784, 0.1, 'triangle', 0.12);
      return tone(1175, 0.16, 'triangle', 0.12, 0.09);
    case 'raté':
      return tone(220, 0.35, 'sawtooth', 0.08, 0, -80);
    case 'victoire':
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.25, 'triangle', 0.1, i * 0.12));
      return;
    case 'defaite':
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.1, i * 0.18));
      return;
    case 'toast':
      return tone(988, 0.08, 'sine', 0.07);
  }
}
