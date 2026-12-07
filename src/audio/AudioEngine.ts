/**
 * Moteur audio 100 % procédural (Web Audio API) : ambiance urbaine, circulation, foule
 * (rumeur, slogans, sifflets, tambours), sirènes deux tons, radio, alertes, pluie, feu,
 * musique de menu générative. Aucune ressource externe.
 */
export interface AudioMix {
  master: number;
  music: number;
  sfx: number;
  ambience: number;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private ambBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private pinkBuf!: AudioBuffer;
  private cityGain!: GainNode;
  private crowdGain!: GainNode;
  private crowdFilter!: BiquadFilterNode;
  private chantGain!: GainNode;
  private rainGain!: GainNode;
  private fireGain!: GainNode;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain!: GainNode;
  private sirenTimer = 0;
  private sirenHigh = false;
  private musicNodes: AudioNode[] = [];
  private musicTimer: number | null = null;
  private chantTimer = 0;
  private nextCar = 2;
  private nextWhistle = 3;
  private nextDrum = 0;
  voice = true;
  private mix: AudioMix = { master: 0.8, music: 0.5, sfx: 0.8, ambience: 0.7 };
  private started = false;

  /** À appeler suite à une interaction utilisateur (politique d’autoplay) */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.connect(this.master);
    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.ambBus = ctx.createGain();
    this.musicBus.connect(comp);
    this.sfxBus.connect(comp);
    this.ambBus.connect(comp);
    // bruits
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.pinkBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const p = this.pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      p[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
    this.applyMix();
    this.buildLoops();
    this.started = true;
  }

  setMix(m: AudioMix) {
    this.mix = m;
    this.applyMix();
  }

  private applyMix() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.mix.master, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.mix.music * 0.5, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.mix.sfx, t, 0.05);
    this.ambBus.gain.setTargetAtTime(this.mix.ambience, t, 0.05);
  }

  private noiseSource(pink = false): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = pink ? this.pinkBuf : this.noiseBuf;
    s.loop = true;
    s.start(0, Math.random() * 1.5);
    return s;
  }

  private buildLoops() {
    const ctx = this.ctx!;
    // rumeur urbaine
    const city = this.noiseSource(true);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    this.cityGain = ctx.createGain();
    this.cityGain.gain.value = 0;
    city.connect(lp).connect(this.cityGain).connect(this.ambBus);
    // foule (deux formants)
    const crowd = this.noiseSource(true);
    this.crowdFilter = ctx.createBiquadFilter();
    this.crowdFilter.type = 'bandpass';
    this.crowdFilter.frequency.value = 650;
    this.crowdFilter.Q.value = 0.8;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'peaking';
    f2.frequency.value = 1400;
    f2.gain.value = 6;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0;
    crowd.connect(this.crowdFilter).connect(f2).connect(this.crowdGain).connect(this.ambBus);
    // slogans scandés (modulation rythmique d’une foule filtrée)
    const chant = this.noiseSource(true);
    const cf = ctx.createBiquadFilter();
    cf.type = 'bandpass';
    cf.frequency.value = 520;
    cf.Q.value = 2.2;
    this.chantGain = ctx.createGain();
    this.chantGain.gain.value = 0;
    chant.connect(cf).connect(this.chantGain).connect(this.ambBus);
    // pluie
    const rain = this.noiseSource();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rain.connect(hp).connect(this.rainGain).connect(this.ambBus);
    // feu (crépitement)
    const fire = this.noiseSource();
    const fb = ctx.createBiquadFilter();
    fb.type = 'bandpass';
    fb.frequency.value = 900;
    this.fireGain = ctx.createGain();
    this.fireGain.gain.value = 0;
    fire.connect(fb).connect(this.fireGain).connect(this.ambBus);
    // sirène
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    const sf = ctx.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 2200;
    this.sirenGain.connect(sf).connect(this.sfxBus);
  }

  /**
   * Mise à jour continue (appelée chaque image) à partir de l’état de jeu.
   */
  update(dt: number, s: { crowdNear: number; chanting: number; tension: number; rain: boolean; fireNear: number; sirenNear: number; night: number; inGame: boolean }) {
    if (!this.ctx || !this.started) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.cityGain.gain.setTargetAtTime(s.inGame ? 0.22 * (1 - s.night * 0.4) : 0.06, t, 0.5);
    const crowdLevel = Math.min(1, s.crowdNear / 80);
    this.crowdGain.gain.setTargetAtTime(crowdLevel * (0.25 + s.tension / 220), t, 0.4);
    this.crowdFilter.frequency.setTargetAtTime(550 + s.tension * 6, t, 0.5);
    this.rainGain.gain.setTargetAtTime(s.rain ? 0.12 : 0, t, 1);
    this.fireGain.gain.setTargetAtTime(Math.min(0.15, s.fireNear * 0.12) * (0.6 + Math.random() * 0.8), t, 0.05);
    // slogans
    this.chantTimer += dt;
    const beat = 0.55;
    if (s.chanting > 0.05 && this.chantTimer > beat) {
      this.chantTimer = 0;
      const g = this.chantGain.gain;
      const lvl = Math.min(0.5, s.chanting * crowdLevel * 0.9);
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(lvl, t + 0.05);
      g.linearRampToValueAtTime(lvl * 0.2, t + 0.35);
    }
    // sifflets et tambours dans les manifestations
    this.nextWhistle -= dt;
    if (s.inGame && crowdLevel > 0.2 && this.nextWhistle <= 0) {
      this.nextWhistle = 1.5 + Math.random() * 5;
      this.whistle(crowdLevel);
    }
    this.nextDrum -= dt;
    if (s.inGame && s.chanting > 0.15 && crowdLevel > 0.3 && this.nextDrum <= 0) {
      this.nextDrum = 0.5;
      this.drum(crowdLevel * 0.5);
    }
    // circulation lointaine
    this.nextCar -= dt;
    if (s.inGame && this.nextCar <= 0) {
      this.nextCar = 3 + Math.random() * 8;
      this.carPass();
    }
    // sirène deux tons (la-si)
    if (s.sirenNear > 0.01) {
      if (!this.sirenOsc) {
        this.sirenOsc = ctx.createOscillator();
        this.sirenOsc.type = 'square';
        this.sirenOsc.frequency.value = 435;
        this.sirenOsc.connect(this.sirenGain);
        this.sirenOsc.start();
      }
      this.sirenTimer += dt;
      if (this.sirenTimer > 0.6) {
        this.sirenTimer = 0;
        this.sirenHigh = !this.sirenHigh;
        this.sirenOsc.frequency.setTargetAtTime(this.sirenHigh ? 488 : 435, t, 0.01);
      }
      this.sirenGain.gain.setTargetAtTime(0.05 * s.sirenNear, t, 0.2);
    } else if (this.sirenOsc) {
      this.sirenGain.gain.setTargetAtTime(0, t, 0.2);
      if (this.sirenGain.gain.value < 0.002) {
        this.sirenOsc.stop();
        this.sirenOsc.disconnect();
        this.sirenOsc = null;
      }
    }
  }

  private env(node: AudioNode, gain: number, attack: number, decay: number, bus: GainNode = this.sfxBus) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    node.connect(g).connect(bus);
    return t + attack + decay + 0.05;
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', bus?: GainNode, delay = 0) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const end = this.env(o, gain, 0.01, dur, bus);
    o.start(this.ctx.currentTime + delay);
    o.stop(end + delay);
  }

  private burst(filterType: BiquadFilterType, freq: number, dur: number, gain: number, q = 1) {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    s.connect(f);
    const end = this.env(f, gain, 0.005, dur);
    s.start(0, Math.random());
    s.stop(end);
  }

  private whistle(level: number) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    const t = this.ctx.currentTime;
    const f = 2300 + Math.random() * 700;
    o.frequency.setValueAtTime(f, t);
    o.frequency.linearRampToValueAtTime(f * 1.02, t + 0.25);
    const end = this.env(o, 0.03 * level, 0.02, 0.35, this.ambBus);
    o.start();
    o.stop(end);
  }

  private drum(level: number) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const t = this.ctx.currentTime;
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.15);
    const end = this.env(o, 0.12 * level, 0.005, 0.22, this.ambBus);
    o.start();
    o.stop(end);
  }

  private carPass() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = this.pinkBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    const t = ctx.currentTime;
    f.frequency.setValueAtTime(300, t);
    f.frequency.linearRampToValueAtTime(900, t + 1.5);
    f.frequency.linearRampToValueAtTime(250, t + 3.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 1.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(-0.8, t);
    pan.pan.linearRampToValueAtTime(0.8, t + 3.5);
    s.connect(f).connect(g).connect(pan).connect(this.ambBus);
    s.start(0, Math.random());
    s.stop(t + 3.7);
  }

  // ───────────── effets ponctuels
  click() {
    this.tone(1800, 0.04, 0.05, 'triangle');
  }
  select() {
    this.tone(880, 0.05, 0.05, 'sine');
    this.tone(1320, 0.06, 0.04, 'sine', undefined, 0.04);
  }
  order() {
    this.tone(620, 0.05, 0.06, 'square');
    this.tone(930, 0.07, 0.05, 'square', undefined, 0.05);
  }
  alert(level: 'warn' | 'alert' | 'good') {
    if (level === 'alert') {
      this.tone(880, 0.12, 0.09, 'sawtooth');
      this.tone(660, 0.16, 0.09, 'sawtooth', undefined, 0.15);
    } else if (level === 'warn') this.tone(740, 0.12, 0.06, 'triangle');
    else {
      this.tone(660, 0.1, 0.05, 'sine');
      this.tone(990, 0.18, 0.05, 'sine', undefined, 0.1);
    }
  }
  hit(shield: boolean) {
    this.burst('lowpass', 500, 0.12, 0.25);
    if (shield) this.tone(1900 + Math.random() * 300, 0.12, 0.05, 'triangle');
  }
  gas() {
    this.burst('highpass', 3000, 1.4, 0.12, 0.5);
    this.tone(180, 0.1, 0.12, 'square');
  }
  water() {
    this.burst('bandpass', 1200, 5.5, 0.18, 0.4);
  }
  arrest() {
    this.tone(1200, 0.03, 0.04, 'square');
    this.tone(1500, 0.03, 0.04, 'square', undefined, 0.06);
  }

  /** message radio : squelch + (option) synthèse vocale française */
  radio(text: string) {
    if (!this.ctx) return;
    this.burst('bandpass', 1600, 0.18, 0.08, 3);
    this.tone(1250, 0.06, 0.04, 'sine', undefined, 0.2);
    if (this.voice && 'speechSynthesis' in window && this.mix.sfx > 0.05) {
      try {
        if (window.speechSynthesis.speaking) return; // pas d’empilement
        const u = new SpeechSynthesisUtterance(text.replace(/[«»]/g, ''));
        u.lang = 'fr-FR';
        u.rate = 1.18;
        u.pitch = 0.9;
        u.volume = Math.min(1, this.mix.master * this.mix.sfx * 0.9);
        const v = window.speechSynthesis.getVoices().find((vv) => vv.lang.startsWith('fr'));
        if (v) u.voice = v;
        window.speechSynthesis.speak(u);
      } catch {
        /* synthèse indisponible */
      }
    }
  }

  megaphone(text: string) {
    this.burst('bandpass', 900, 0.3, 0.1, 2);
    if (this.voice && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text.replace(/[«»]/g, ''));
        u.lang = 'fr-FR';
        u.rate = 0.95;
        u.pitch = 0.7;
        u.volume = Math.min(1, this.mix.master * this.mix.sfx);
        window.speechSynthesis.speak(u);
      } catch {
        /* ignore */
      }
    }
  }

  // ───────────── musique de menu générative
  startMusic() {
    if (!this.ctx || this.musicTimer !== null) return;
    const ctx = this.ctx;
    const chords = [
      [220, 261.63, 329.63],
      [174.61, 220, 261.63],
      [261.63, 329.63, 392],
      [196, 246.94, 293.66],
    ];
    let i = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(this.musicBus);
    this.musicNodes.push(lp);
    const play = () => {
      const t = ctx.currentTime;
      const ch = chords[i % chords.length];
      i++;
      for (const f of [...ch, ch[0] / 2]) {
        for (const det of [-6, 6]) {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = f;
          o.detune.value = det;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.025, t + 1.6);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 6.2);
          o.connect(g).connect(lp);
          o.start(t);
          o.stop(t + 6.3);
        }
      }
      // pulsation discrète
      for (let k = 0; k < 8; k++) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = ch[k % 3] * 2;
        const g = ctx.createGain();
        const tt = t + k * 0.75;
        g.gain.setValueAtTime(0.0001, tt);
        g.gain.exponentialRampToValueAtTime(0.012, tt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.6);
        o.connect(g).connect(lp);
        o.start(tt);
        o.stop(tt + 0.65);
      }
    };
    play();
    this.musicTimer = window.setInterval(play, 6000);
  }

  stopMusic() {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    for (const n of this.musicNodes) n.disconnect();
    this.musicNodes = [];
  }

  stopVoices() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }
}

export const audio = new AudioEngine();
