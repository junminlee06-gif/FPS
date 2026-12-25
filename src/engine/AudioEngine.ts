/**
 * Procedural Web Audio AAA Sound & Dark Victorian Soundscape Engine.
 * Zero external audio files required — synthesizes crisp revolver mechanics,
 * silver sabre unsheathe/parry harmonics, rain ambience, and dark baroque tension.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.72;
  private ambienceStarted = false;
  private bossMusicTimer = 0;
  private bossMusicActive = false;
  private bossNoteStep = 0;
  private bulletTimeFilter: BiquadFilterNode | null = null;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.bulletTimeFilter = this.ctx.createBiquadFilter();
      this.bulletTimeFilter.type = 'lowpass';
      this.bulletTimeFilter.frequency.value = 18000;
      this.bulletTimeFilter.Q.value = 0.7;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.bulletTimeFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.createNoiseBuffer();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.ambienceStarted) {
      this.startVictorianRainAmbience();
      this.ambienceStarted = true;
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public setBulletTime(active: boolean): void {
    if (!this.bulletTimeFilter || !this.ctx) return;
    const targetFreq = active ? 1350 : 18000;
    this.bulletTimeFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.08);
  }

  public setBossMusic(active: boolean): void {
    this.bossMusicActive = active;
    if (!active) this.bossNoteStep = 0;
  }

  public update(dt: number): void {
    if (!this.bossMusicActive || !this.ctx || this.ctx.state !== 'running') return;
    this.bossMusicTimer -= dt;
    if (this.bossMusicTimer <= 0) {
      this.bossMusicTimer = 0.24;
      this.playBaroquePulseNote(this.bossNoteStep++);
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private getOutput(): AudioNode | null {
    return this.bulletTimeFilter;
  }

  private startVictorianRainAmbience(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.value = 0.14;
    this.ambienceGain.connect(this.masterGain);

    // Rain hiss loop
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.65;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4200;

    src.connect(bp);
    bp.connect(lp);
    lp.connect(this.ambienceGain);
    src.start();

    // Deep Victorian dark cello drone (D minor harmonic anchor)
    const droneOsc = this.ctx.createOscillator();
    const droneOsc2 = this.ctx.createOscillator();
    const droneFilter = this.ctx.createBiquadFilter();
    const droneGain = this.ctx.createGain();

    droneOsc.type = 'sawtooth';
    droneOsc.frequency.value = 73.42; // D2
    droneOsc2.type = 'triangle';
    droneOsc2.frequency.value = 110.0; // A2

    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 210;
    droneGain.gain.value = 0.085;

    droneOsc.connect(droneFilter);
    droneOsc2.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(this.masterGain);
    droneOsc.start();
    droneOsc2.start();
  }

  private playBaroquePulseNote(step: number): void {
    if (!this.ctx || !this.masterGain) return;
    // D harmonic minor baroque arpeggio (harpsichord + dark cello)
    const scale = [146.83, 174.61, 220.0, 293.66, 277.18, 220.0, 174.61, 164.81, 146.83, 220.0, 261.63, 329.63, 293.66, 220.0, 196.0, 138.59];
    const freq = scale[step % scale.length];
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.Q.value = 1.6;

    const accent = step % 4 === 0 ? 0.075 : 0.042;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(accent, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.21);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playRevolverShot(overcharged: boolean, fanning = false): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;

    // 1. Heavy sub-bass barrel punch
    const punch = this.ctx.createOscillator();
    const punchGain = this.ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(overcharged ? 210 : 175, now);
    punch.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    punchGain.gain.setValueAtTime(fanning ? 0.55 : 0.68, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    punch.connect(punchGain);
    punchGain.connect(out);
    punch.start(now);
    punch.stop(now + 0.18);

    // 2. Sharp gunpowder crack + Victorian street echo tail
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(overcharged ? 1850 : 1350, now);
    hp.frequency.exponentialRampToValueAtTime(420, now + 0.36);
    hp.Q.value = 0.8;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(fanning ? 0.45 : 0.58, now);
    nGain.gain.exponentialRampToValueAtTime(0.08, now + 0.07);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.46);

    // 3. Mechanical hammer / steel barrel ring
    const ring = this.ctx.createOscillator();
    const ringGain = this.ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(overcharged ? 2850 : 1920, now);
    ring.frequency.exponentialRampToValueAtTime(overcharged ? 1420 : 880, now + 0.16);
    ringGain.gain.setValueAtTime(overcharged ? 0.18 : 0.09, now);
    ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    ring.connect(ringGain);
    ringGain.connect(out);
    ring.start(now);
    ring.stop(now + 0.2);

    // 4. Overcharged Silverium crystalline harmonic tail
    if (overcharged) {
      const crystal = this.ctx.createOscillator();
      const cGain = this.ctx.createGain();
      crystal.type = 'sine';
      crystal.frequency.setValueAtTime(1760, now);
      crystal.frequency.exponentialRampToValueAtTime(2640, now + 0.22);
      cGain.gain.setValueAtTime(0.14, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      crystal.connect(cGain);
      cGain.connect(out);
      crystal.start(now);
      crystal.stop(now + 0.3);
    }
  }

  public playDryClick(): void {
    if (!this.ctx) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.025);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playCylinderSpin(clicks = 5): void {
    if (!this.ctx) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < clicks; i++) {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2200 + i * 110, t);
      osc.frequency.exponentialRampToValueAtTime(900, t + 0.025);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.035);
    }
  }

  public playActiveReloadChime(perfect: boolean): void {
    if (!this.ctx) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;
    const notes = perfect ? [880, 1318.5, 1760] : [260, 210];
    notes.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = perfect ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      g.gain.setValueAtTime(perfect ? 0.18 : 0.1, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + (perfect ? 0.36 : 0.14));
      osc.connect(g);
      g.connect(out);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.38);
    });
  }

  public playSabreSlash(heavy = false): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;

    // Air swoosh
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 1100 : 1800, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + (heavy ? 0.28 : 0.17));
    bp.Q.value = 2.0;

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.exponentialRampToValueAtTime(heavy ? 0.42 : 0.28, now + 0.03);
    ng.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.3 : 0.19));

    noise.connect(bp);
    bp.connect(ng);
    ng.connect(out);
    noise.start(now);
    noise.stop(now + 0.32);

    // Metallic silver-steel unsheathe ring ("SHING")
    const ring = this.ctx.createOscillator();
    const rg = this.ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(heavy ? 2480 : 3200, now);
    ring.frequency.exponentialRampToValueAtTime(heavy ? 1620 : 2100, now + 0.24);
    rg.gain.setValueAtTime(0.14, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    ring.connect(rg);
    rg.connect(out);
    ring.start(now);
    ring.stop(now + 0.28);
  }

  public playParryClang(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Iconic Sekiro / Silver Palace resonant bell-steel parry clang (bypasses bullet-time filter for crisp impact)
    const freqs = [1174.6, 2349.3, 3520, 4435];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.52);
      g.gain.setValueAtTime(0.24 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.58);
    });

    // Sub impact drop
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.26);
    sg.gain.setValueAtTime(0.45, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.3);
  }

  public playExecutionBoom(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    this.playSabreSlash(true);
    setTimeout(() => this.playSabreSlash(true), 85);

    const bass = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    bass.type = 'sine';
    bass.frequency.setValueAtTime(130, now);
    bass.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    bg.gain.setValueAtTime(0.55, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    bass.connect(bg);
    bg.connect(this.masterGain);
    bass.start(now);
    bass.stop(now + 0.5);

    // Silverium crystal chord
    [587.33, 880, 1174.66, 1760].forEach((f, i) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + 0.08 + i * 0.025);
      g.gain.setValueAtTime(0.11, now + 0.08 + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(now + 0.08 + i * 0.025);
      o.stop(now + 0.75);
    });
  }

  public playHitConfirm(crit: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = crit ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(crit ? 2250 : 920, now);
    osc.frequency.exponentialRampToValueAtTime(crit ? 3100 : 540, now + 0.065);
    g.gain.setValueAtTime(crit ? 0.2 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playClocktowerBell(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Deep Victorian bronze midnight chime
    [146.83, 293.66, 352.0, 587.33, 879.0].forEach((f, idx) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(0.22 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 2.8);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(now);
      o.stop(now + 2.9);
    });
  }

  public playDash(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(650, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 0.18);
  }

  public playPlayerHurt(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(125, now);
    o.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.22);
  }

  public playEnemyShot(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    bp.frequency.exponentialRampToValueAtTime(300, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 0.2);
  }

  public playSilveriumExplosion(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Deep sub-bass detonation
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.65);
    sg.gain.setValueAtTime(0.65, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.72);

    // Filtered blast roar
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.72);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.55, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.78);

    // Shattering crystal-silver shimmer chord
    [1318.5, 1760, 2349.3, 3135.9].forEach((f, idx) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + idx * 0.02);
      g.gain.setValueAtTime(0.11, now + idx * 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(now + idx * 0.02);
      o.stop(now + 0.58);
    });
  }

  public playMonocleSonar(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Ethereal Victorian crystal-chime sweep for Detective Monocle Scan
    [523.25, 783.99, 1046.5, 1567.98].forEach((f, idx) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + idx * 0.055);
      o.frequency.exponentialRampToValueAtTime(f * 1.03, now + 0.8);
      g.gain.setValueAtTime(0.001, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.13, now + idx * 0.055 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 0.95);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(now + idx * 0.055);
      o.stop(now + 0.98);
    });
  }

  public playClueDiscovered(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Silver Palace mystery-deduction harp arpeggio (D minor 9)
    [587.33, 698.46, 880, 1174.66, 1318.51].forEach((f, idx) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, now + idx * 0.065);
      g.gain.setValueAtTime(0.15, now + idx * 0.065);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.065 + 0.72);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(now + idx * 0.065);
      o.stop(now + idx * 0.065 + 0.75);
    });
  }

  public playDistantThunder(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, now);
    lp.frequency.exponentialRampToValueAtTime(65, now + 1.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.95);
  }

  public playBladeWave(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.playSabreSlash(true);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.36);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1200;
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }
}
