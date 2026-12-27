export type HitConfirmKind = 'normal' | 'crit' | 'kill' | 'armor';
export type ReloadFoleyStage = 'open' | 'eject' | 'insert' | 'close';

/**
 * Procedural Web Audio AAA Sound & Dark Victorian Soundscape Engine.
 * Zero external audio files required — synthesizes Call of Duty-grade waveshaped
 * revolver cracks with courtyard stone slapback echoes, 4-state hitconfirm SFX,
 * wet cobblestone foley, 4-stage mechanical reload foley, silver sabre harmonics,
 * rain ambience, and dark baroque tension.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private ambienceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private crackCurve: Float32Array<ArrayBuffer> | null = null;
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

      // CoD-style punchy bus compressor prevents digital clipping while keeping gunshots massive
      this.masterCompressor = this.ctx.createDynamicsCompressor();
      this.masterCompressor.threshold.value = -10;
      this.masterCompressor.knee.value = 12;
      this.masterCompressor.ratio.value = 5.5;
      this.masterCompressor.attack.value = 0.0025;
      this.masterCompressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.bulletTimeFilter.connect(this.masterCompressor);
      this.masterCompressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.createNoiseBuffer();
      this.createCrackCurve();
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

  private createCrackCurve(): void {
    const samples = 512;
    const curve = new Float32Array(samples);
    const drive = 4.2;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive);
    }
    this.crackCurve = curve;
  }

  private getOutput(): AudioNode | null {
    return this.bulletTimeFilter;
  }

  private getDryBus(): AudioNode | null {
    return this.masterCompressor ?? this.masterGain;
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
    const pitchJitter = 0.96 + Math.random() * 0.08;

    // 1. CoD Waveshaper-Saturated 3ms Supersonic Muzzle Crack Transient!
    const crackSrc = this.ctx.createBufferSource();
    crackSrc.buffer = this.noiseBuffer;
    const crackHp = this.ctx.createBiquadFilter();
    crackHp.type = 'highpass';
    crackHp.frequency.setValueAtTime((overcharged ? 2600 : 1950) * pitchJitter, now);

    const shaper = this.ctx.createWaveShaper();
    if (this.crackCurve) shaper.curve = this.crackCurve;

    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(fanning ? 0.65 : 0.85, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    crackSrc.connect(crackHp);
    crackHp.connect(shaper);
    shaper.connect(crackGain);
    crackGain.connect(out);
    crackSrc.start(now, Math.random() * 0.5, 0.04);

    // 2. Heavy Sub-Bass Cannon Chest-Punch (MW2019 .357 / .44 Magnum weight)
    const punch = this.ctx.createOscillator();
    const punchGain = this.ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime((overcharged ? 235 : 190) * pitchJitter, now);
    punch.frequency.exponentialRampToValueAtTime(34, now + 0.155);
    punchGain.gain.setValueAtTime(fanning ? 0.62 : 0.78, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.185);
    punch.connect(punchGain);
    punchGain.connect(out);
    punch.start(now);
    punch.stop(now + 0.2);

    // 3. Chamber Blast Roar
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime((overcharged ? 1950 : 1420) * pitchJitter, now);
    hp.frequency.exponentialRampToValueAtTime(380, now + 0.28);
    hp.Q.value = 0.75;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(fanning ? 0.46 : 0.6, now);
    nGain.gain.exponentialRampToValueAtTime(0.08, now + 0.065);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(out);
    noise.start(now, Math.random() * 0.4, 0.36);

    // 4. Dual-Tap Victorian Stone Courtyard Slapback Echo (+68ms & +152ms reflections!)
    const echoTaps = fanning
      ? [{ delay: 0.072, freq: 880, vol: 0.14, dur: 0.24 }]
      : [
          { delay: 0.068, freq: 980, vol: 0.22, dur: 0.3 },
          { delay: 0.152, freq: 560, vol: 0.14, dur: 0.38 },
        ];
    for (const tap of echoTaps) {
      const eSrc = this.ctx.createBufferSource();
      eSrc.buffer = this.noiseBuffer;
      const eBp = this.ctx.createBiquadFilter();
      eBp.type = 'bandpass';
      eBp.frequency.setValueAtTime(tap.freq * pitchJitter, now + tap.delay);
      eBp.frequency.exponentialRampToValueAtTime(260, now + tap.delay + tap.dur);
      eBp.Q.value = 0.9;

      const eGain = this.ctx.createGain();
      eGain.gain.setValueAtTime(0.001, now + tap.delay);
      eGain.gain.linearRampToValueAtTime(tap.vol, now + tap.delay + 0.012);
      eGain.gain.exponentialRampToValueAtTime(0.001, now + tap.delay + tap.dur);

      eSrc.connect(eBp);
      eBp.connect(eGain);
      eGain.connect(out);
      eSrc.start(now + tap.delay, Math.random() * 0.5, tap.dur + 0.03);
    }

    // 5. Mechanical Hammer / Steel Action Ring
    const ring = this.ctx.createOscillator();
    const ringGain = this.ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime((overcharged ? 2950 : 2040) * pitchJitter, now);
    ring.frequency.exponentialRampToValueAtTime(overcharged ? 1480 : 920, now + 0.14);
    ringGain.gain.setValueAtTime(overcharged ? 0.19 : 0.1, now);
    ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    ring.connect(ringGain);
    ringGain.connect(out);
    ring.start(now);
    ring.stop(now + 0.18);

    // 6. Overcharged Silverium Crystalline Harmonic Tail
    if (overcharged) {
      const crystal = this.ctx.createOscillator();
      const cGain = this.ctx.createGain();
      crystal.type = 'sine';
      crystal.frequency.setValueAtTime(1760, now);
      crystal.frequency.exponentialRampToValueAtTime(2640, now + 0.22);
      cGain.gain.setValueAtTime(0.15, now);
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

  public playReloadFoley(stage: ReloadFoleyStage): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;

    if (stage === 'open') {
      // Thumb latch click + steel crane swing-out
      const click = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(1950, now);
      click.frequency.exponentialRampToValueAtTime(640, now + 0.035);
      cg.gain.setValueAtTime(0.16, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
      click.connect(cg);
      cg.connect(out);
      click.start(now);
      click.stop(now + 0.045);

      const swing = this.ctx.createBufferSource();
      swing.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, now + 0.03);
      bp.frequency.exponentialRampToValueAtTime(2200, now + 0.14);
      bp.Q.value = 2.4;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.001, now + 0.03);
      sg.gain.linearRampToValueAtTime(0.11, now + 0.06);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      swing.connect(bp);
      bp.connect(sg);
      sg.connect(out);
      swing.start(now + 0.03, 0, 0.14);
    } else if (stage === 'eject') {
      // Ejector rod spring snap + cascading brass shell casings hitting wet cobblestones!
      const rod = this.ctx.createOscillator();
      const rg = this.ctx.createGain();
      rod.type = 'sawtooth';
      rod.frequency.setValueAtTime(1180, now);
      rod.frequency.exponentialRampToValueAtTime(380, now + 0.045);
      rg.gain.setValueAtTime(0.12, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      rod.connect(rg);
      rg.connect(out);
      rod.start(now);
      rod.stop(now + 0.055);

      const clinkTimes = [0.06, 0.115, 0.17, 0.235];
      clinkTimes.forEach((dt, i) => {
        const t = now + dt;
        const f = 3500 + i * 380 + Math.random() * 240;
        const o = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 0.91, t + 0.055);
        g.gain.setValueAtTime(0.055, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.065);
        o.connect(g);
        g.connect(out);
        o.start(t);
        o.stop(t + 0.07);
      });
    } else if (stage === 'insert') {
      // Heavy speedloader brass seating thunk + crisp star-clip release
      const thunk = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thunk.type = 'triangle';
      thunk.frequency.setValueAtTime(360, now);
      thunk.frequency.exponentialRampToValueAtTime(115, now + 0.07);
      tg.gain.setValueAtTime(0.24, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      thunk.connect(tg);
      tg.connect(out);
      thunk.start(now);
      thunk.stop(now + 0.09);

      const seat = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      seat.type = 'sine';
      seat.frequency.setValueAtTime(2480, now + 0.035);
      seat.frequency.exponentialRampToValueAtTime(1650, now + 0.085);
      sg.gain.setValueAtTime(0.11, now + 0.035);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      seat.connect(sg);
      sg.connect(out);
      seat.start(now + 0.035);
      seat.stop(now + 0.1);
    } else if (stage === 'close') {
      // Iconic heavy steel cylinder wrist-flick snap lock!
      const snap = this.ctx.createOscillator();
      const ng = this.ctx.createGain();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(1550, now);
      snap.frequency.exponentialRampToValueAtTime(340, now + 0.055);
      ng.gain.setValueAtTime(0.26, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      snap.connect(ng);
      ng.connect(out);
      snap.start(now);
      snap.stop(now + 0.07);

      const lockPing = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      lockPing.type = 'sine';
      lockPing.frequency.setValueAtTime(3120, now + 0.015);
      lockPing.frequency.exponentialRampToValueAtTime(2280, now + 0.12);
      lg.gain.setValueAtTime(0.12, now + 0.015);
      lg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      lockPing.connect(lg);
      lg.connect(out);
      lockPing.start(now + 0.015);
      lockPing.stop(now + 0.14);
    }
  }

  public playWeaponDraw(stance: 'revolver' | 'dual' | 'sabre'): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;

    if (stance === 'sabre') {
      // Singing silver steel scabbard draw
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(3600, now + 0.22);
      bp.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(now, 0, 0.25);

      const ring = this.ctx.createOscillator();
      const rg = this.ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(2960, now + 0.03);
      ring.frequency.exponentialRampToValueAtTime(2200, now + 0.28);
      rg.gain.setValueAtTime(0.11, now + 0.03);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      ring.connect(rg);
      rg.connect(out);
      ring.start(now + 0.03);
      ring.stop(now + 0.32);
      return;
    }

    // Leather holster rustle + crisp single-action hammer cock click(s)
    const leather = this.ctx.createBufferSource();
    leather.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(750, now);
    lp.frequency.exponentialRampToValueAtTime(1600, now + 0.14);
    lp.Q.value = 1.4;
    const lg = this.ctx.createGain();
    lg.gain.setValueAtTime(0.14, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    leather.connect(lp);
    lp.connect(lg);
    lg.connect(out);
    leather.start(now, 0, 0.16);

    const cockDelays = stance === 'dual' ? [0.09, 0.15] : [0.11];
    cockDelays.forEach((d, idx) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(2350 + idx * 240, now + d);
      o.frequency.exponentialRampToValueAtTime(980, now + d + 0.025);
      g.gain.setValueAtTime(0.13, now + d);
      g.gain.exponentialRampToValueAtTime(0.001, now + d + 0.03);
      o.connect(g);
      g.connect(out);
      o.start(now + d);
      o.stop(now + d + 0.035);
    });
  }

  public playFootstep(sprinting: boolean, crouching = false): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;
    const v = crouching ? 0.34 : sprinting ? 1.0 : 0.65;
    const jitter = 0.88 + Math.random() * 0.24;

    // 1. Leather boot heel impact on stone flagstone
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime((sprinting ? 175 : 135) * jitter, now);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.055);
    tg.gain.setValueAtTime(0.16 * v, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    thud.connect(tg);
    tg.connect(out);
    thud.start(now);
    thud.stop(now + 0.07);

    // 2. Wet cobblestone puddle splash & grit scrape
    const splash = this.ctx.createBufferSource();
    splash.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((sprinting ? 2650 : 1950) * jitter, now);
    bp.Q.value = 1.1;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.12 * v, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + (sprinting ? 0.085 : 0.06));
    splash.connect(bp);
    bp.connect(sg);
    sg.connect(out);
    splash.start(now, Math.random() * 0.8, 0.095);
  }

  public playSlide(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = this.getOutput();
    if (!out) return;
    const now = this.ctx.currentTime;

    // Wet granite tactical slide scrape + rainwater spray whoosh!
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2450, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.44);
    bp.Q.value = 0.85;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 0.4, 0.48);

    // Initial knee-drop low thump
    const drop = this.ctx.createOscillator();
    const dg = this.ctx.createGain();
    drop.type = 'sine';
    drop.frequency.setValueAtTime(145, now);
    drop.frequency.exponentialRampToValueAtTime(44, now + 0.14);
    dg.gain.setValueAtTime(0.24, now);
    dg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    drop.connect(dg);
    dg.connect(out);
    drop.start(now);
    drop.stop(now + 0.17);
  }

  public playBreathSteady(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dry = this.getDryBus();
    if (!dry) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(560, now);
    bp.frequency.exponentialRampToValueAtTime(320, now + 0.28);
    bp.Q.value = 1.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    src.connect(bp);
    bp.connect(g);
    g.connect(dry);
    src.start(now, 0, 0.32);
  }

  public playMedalChime(): void {
    if (!this.ctx) return;
    const dry = this.getDryBus();
    if (!dry) return;
    const now = this.ctx.currentTime;
    // Crisp CoD × Silver Palace brass-chime fanfare (D5 - A5 - D6)
    [587.33, 880.0, 1174.66].forEach((f, idx) => {
      const t = now + idx * 0.048;
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = idx === 2 ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.12 - idx * 0.015, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
      o.connect(g);
      g.connect(dry);
      o.start(t);
      o.stop(t + 0.45);
    });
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
    if (!this.ctx) return;
    const dry = this.getDryBus();
    if (!dry) return;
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
      g.connect(dry);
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
    sg.connect(dry);
    sub.start(now);
    sub.stop(now + 0.3);
  }

  public playExecutionBoom(): void {
    if (!this.ctx) return;
    const dry = this.getDryBus();
    if (!dry) return;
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
    bg.connect(dry);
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
      g.connect(dry);
      o.start(now + 0.08 + i * 0.025);
      o.stop(now + 0.75);
    });
  }

  public playHitConfirm(kind: boolean | HitConfirmKind): void {
    if (!this.ctx) return;
    const dry = this.getDryBus();
    if (!dry) return;
    const resolved: HitConfirmKind = typeof kind === 'boolean' ? (kind ? 'crit' : 'normal') : kind;
    const now = this.ctx.currentTime;

    if (resolved === 'crit') {
      // Iconic MW2019 Headshot Crunch + High Metallic Ding!
      if (this.noiseBuffer) {
        const crunch = this.ctx.createBufferSource();
        crunch.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2950, now);
        bp.Q.value = 1.6;
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.24, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
        crunch.connect(bp);
        bp.connect(cg);
        cg.connect(dry);
        crunch.start(now, 0, 0.055);
      }
      [2680, 4020].forEach((f, idx) => {
        const ding = this.ctx!.createOscillator();
        const dg = this.ctx!.createGain();
        ding.type = 'sine';
        ding.frequency.setValueAtTime(f, now + idx * 0.008);
        ding.frequency.exponentialRampToValueAtTime(f * 1.06, now + 0.09);
        dg.gain.setValueAtTime(idx === 0 ? 0.22 : 0.14, now + idx * 0.008);
        dg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        ding.connect(dg);
        dg.connect(dry);
        ding.start(now + idx * 0.008);
        ding.stop(now + 0.12);
      });
      return;
    }

    if (resolved === 'kill') {
      // Punchy CoD Kill-Confirm Low Drop + Double Crisp Tick!
      const thump = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(175, now);
      thump.frequency.exponentialRampToValueAtTime(52, now + 0.12);
      tg.gain.setValueAtTime(0.32, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      thump.connect(tg);
      tg.connect(dry);
      thump.start(now);
      thump.stop(now + 0.15);

      [0, 0.042].forEach((delay, idx) => {
        const tick = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        tick.type = 'triangle';
        tick.frequency.setValueAtTime(idx === 0 ? 1850 : 2450, now + delay);
        tick.frequency.exponentialRampToValueAtTime(idx === 0 ? 1150 : 1650, now + delay + 0.045);
        g.gain.setValueAtTime(0.18, now + delay);
        g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.055);
        tick.connect(g);
        g.connect(dry);
        tick.start(now + delay);
        tick.stop(now + delay + 0.06);
      });
      return;
    }

    if (resolved === 'armor') {
      // Metallic Armor Plate Deflection Clink
      [1680, 2490].forEach((f, idx) => {
        const clink = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        clink.type = idx === 0 ? 'square' : 'sine';
        clink.frequency.setValueAtTime(f, now);
        clink.frequency.exponentialRampToValueAtTime(f * 0.88, now + 0.08);
        g.gain.setValueAtTime(idx === 0 ? 0.09 : 0.15, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        clink.connect(g);
        g.connect(dry);
        clink.start(now);
        clink.stop(now + 0.1);
      });
      return;
    }

    // Standard CoD Body Hitmarker: crisp fleshy thwip-tick
    if (this.noiseBuffer) {
      const thwip = this.ctx.createBufferSource();
      thwip.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100, now);
      bp.Q.value = 2.0;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.15, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      thwip.connect(bp);
      bp.connect(ng);
      ng.connect(dry);
      thwip.start(now, 0, 0.03);
    }
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1080, now);
    osc.frequency.exponentialRampToValueAtTime(590, now + 0.055);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(dry);
    osc.start(now);
    osc.stop(now + 0.075);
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
    if (!this.ctx) return;
    const dry = this.getDryBus();
    if (!dry) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(125, now);
    o.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    o.connect(g);
    g.connect(dry);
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
    bp.frequency.setValueAtTime(1220, now);
    bp.frequency.exponentialRampToValueAtTime(290, now + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 0.22);
  }

  public playSilveriumExplosion(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dry = this.getDryBus();
    if (!dry) return;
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
    sg.connect(dry);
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
    ng.connect(dry);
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
      g.connect(dry);
      o.start(now + idx * 0.02);
      o.stop(now + 0.58);
    });
  }

  public playMonocleSonar(): void {
    if (!this.ctx) return;
    const dry = this.getDryBus();
    if (!dry) return;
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
      g.connect(dry);
      o.start(now + idx * 0.055);
      o.stop(now + 0.98);
    });
  }

  public playClueDiscovered(): void {
    if (!this.ctx) return;
    const dry = this.getDryBus();
    if (!dry) return;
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
      g.connect(dry);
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
    if (!this.ctx) return;
    const dry = this.getDryBus();
    if (!dry) return;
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
    g.connect(dry);
    osc.start(now);
    osc.stop(now + 0.4);
  }
}
