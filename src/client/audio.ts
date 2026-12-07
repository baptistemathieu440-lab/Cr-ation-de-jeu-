/** Petits bruitages synthétisés (aucun fichier son). */
let ctx: AudioContext | null = null;
let vol = 0.6;
export function setVolume(v: number) {
  vol = v;
}
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}
function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.25, slide = 0, delay = 0) {
  if (!ctx || vol <= 0) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(gain * vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function noise(dur: number, gain = 0.3, delay = 0) {
  if (!ctx || vol <= 0) return;
  const t = ctx.currentTime + delay;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = ctx.createBufferSource();
  const g = ctx.createGain();
  g.gain.value = gain * vol;
  s.buffer = buf;
  s.connect(g).connect(ctx.destination);
  s.start(t);
}
export function sfx(name: string) {
  switch (name) {
    case 'click':
      return tone(660, 0.06, 'square', 0.08);
    case 'ok':
      tone(660, 0.1, 'triangle', 0.2);
      return tone(990, 0.15, 'triangle', 0.2, 0, 0.09);
    case 'bad':
      return tone(220, 0.25, 'sawtooth', 0.15, -80);
    case 'bonk':
      tone(140, 0.25, 'square', 0.3, -90);
      return noise(0.12, 0.35);
    case 'splat':
      noise(0.25, 0.4);
      return tone(90, 0.3, 'sine', 0.35, -40);
    case 'bell':
      for (let i = 0; i < 3; i++) tone(880, 0.5, 'triangle', 0.25, 0, i * 0.25);
      return;
    case 'alarm':
      for (let i = 0; i < 4; i++) tone(i % 2 ? 520 : 780, 0.18, 'square', 0.12, 0, i * 0.2);
      return;
    case 'vote':
      return tone(520, 0.12, 'triangle', 0.2, 200);
    case 'eject':
      return tone(700, 1.2, 'sine', 0.25, -600);
    case 'win':
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.22, 0, i * 0.14));
      return;
    case 'lose':
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.22, 0, i * 0.18));
      return;
    case 'vent':
      return noise(0.3, 0.2);
    case 'step':
      return tone(180, 0.04, 'sine', 0.05);
  }
}
