const MUTE_STORAGE_KEY = 'safe-and-stocked-sfx-muted-v1';

class CozyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sharedNoiseBuffer: AudioBuffer | null = null;
  public muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Master Gain + DynamicsCompressor limiter prevents clipping during R-key bursts, thunder, & combat!
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.92;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(12, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(8, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getOutput(ctx: AudioContext): AudioNode {
    return this.masterGain ?? ctx.destination;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.sharedNoiseBuffer && this.sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.sharedNoiseBuffer;
    }
    const sampleCount = Math.floor(ctx.sampleRate * 1.25);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.sharedNoiseBuffer = buffer;
    return buffer;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage failure
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.92, now, 0.015);
    }
    return this.muted;
  }

  public playPop(step = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const scale = [392, 440, 493.88, 523.25, 587.33, 659.25, 783.99, 880];
    const freq = scale[step % scale.length];

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.85, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.075);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playFullChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      const now = ctx.currentTime + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.26);
    });
  }

  public playOpenFridge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playUnbox(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.11);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playBuy(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    [783.99, 1046.5].forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.19);
    });
  }

  public playMeow(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(510, now + 0.25);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playHotpot(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    [330, 440, 554.37, 659.25].forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.25);
    });
  }

  public playBonk(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playAlarm(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, ctx.currentTime);
    filter.connect(out);
    for (let i = 0; i < 4; i++) {
      const now = ctx.currentTime + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 1180 : 940, now);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(filter);
      osc.start(now);
      osc.stop(now + 0.085);
    }
  }

  public playPebbleToss(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    [0, 0.075].forEach((offset, idx) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 390, start);
      osc.frequency.exponentialRampToValueAtTime(220, start + 0.045);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.09 : 0.055, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.06);
    });
  }

  public playMeleeSwing(weapon: 'baseball_bat' | 'fire_crowbar' | 'shock_baton'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Bandpass air whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.setValueAtTime(weapon === 'shock_baton' ? 3.2 : 1.6, now);
    band.frequency.setValueAtTime(weapon === 'fire_crowbar' ? 420 : weapon === 'shock_baton' ? 1850 : 760, now);
    band.frequency.exponentialRampToValueAtTime(weapon === 'shock_baton' ? 620 : 210, now + 0.14);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(weapon === 'shock_baton' ? 0.14 : 0.11, now + 0.02);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    noise.connect(band);
    band.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.16);

    if (weapon === 'baseball_bat') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(86, now + 0.11);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (weapon === 'fire_crowbar') {
      // Heavy forged steel sweep + low resonant ring
      const low = ctx.createOscillator();
      const lowGain = ctx.createGain();
      low.type = 'sawtooth';
      low.frequency.setValueAtTime(175, now);
      low.frequency.exponentialRampToValueAtTime(58, now + 0.16);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, now);
      lowGain.gain.setValueAtTime(0.15, now);
      lowGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      low.connect(lp);
      lp.connect(lowGain);
      lowGain.connect(out);
      low.start(now);
      low.stop(now + 0.18);

      const clang = ctx.createOscillator();
      const clangGain = ctx.createGain();
      clang.type = 'sine';
      clang.frequency.setValueAtTime(640, now + 0.02);
      clang.frequency.exponentialRampToValueAtTime(480, now + 0.18);
      clangGain.gain.setValueAtTime(0.06, now + 0.02);
      clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      clang.connect(clangGain);
      clangGain.connect(out);
      clang.start(now + 0.02);
      clang.stop(now + 0.2);
    } else {
      // High-voltage riot baton plasma crackle
      const arc = ctx.createOscillator();
      const arcFilter = ctx.createBiquadFilter();
      const arcGain = ctx.createGain();
      arc.type = 'sawtooth';
      arc.frequency.setValueAtTime(340, now);
      arc.frequency.linearRampToValueAtTime(780, now + 0.05);
      arc.frequency.exponentialRampToValueAtTime(190, now + 0.15);
      arcFilter.type = 'bandpass';
      arcFilter.frequency.setValueAtTime(1450, now);
      arcFilter.Q.setValueAtTime(2.6, now);
      arcGain.gain.setValueAtTime(0.12, now);
      arcGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      arc.connect(arcFilter);
      arcFilter.connect(arcGain);
      arcGain.connect(out);
      arc.start(now);
      arc.stop(now + 0.17);
    }
  }

  public playZombieHit(isElectric = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (isElectric) {
      this.playElectricZap();
      return;
    }
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.11);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playZombieKO(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Playful cartoon tumble slide + celebratory bright chime
    const slide = ctx.createOscillator();
    const sGain = ctx.createGain();
    slide.type = 'triangle';
    slide.frequency.setValueAtTime(480, now);
    slide.frequency.exponentialRampToValueAtTime(135, now + 0.22);
    sGain.gain.setValueAtTime(0.12, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    slide.connect(sGain);
    sGain.connect(out);
    slide.start(now);
    slide.stop(now + 0.25);

    [587.33, 880].forEach((freq, i) => {
      const start = now + 0.1 + i * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.1, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  }

  public playShieldRaise(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.11);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playArmorBlock(isTesla = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Resonant steel-plate absorb thump
    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(195, now);
    thump.frequency.exponentialRampToValueAtTime(64, now + 0.16);
    tGain.gain.setValueAtTime(0.18, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(tGain);
    tGain.connect(out);
    thump.start(now);
    thump.stop(now + 0.19);

    const ring = ctx.createOscillator();
    const rGain = ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(isTesla ? 920 : 540, now);
    ring.frequency.exponentialRampToValueAtTime(isTesla ? 1280 : 380, now + 0.16);
    rGain.gain.setValueAtTime(0.09, now);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    ring.connect(rGain);
    rGain.connect(out);
    ring.start(now);
    ring.stop(now + 0.19);

    if (isTesla) {
      this.playElectricZap();
    }
  }

  public playParry(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Bright golden harmonic bell ping (A5 + E6 + A6)
    [880, 1318.5, 1760].forEach((freq, idx) => {
      const start = now + idx * 0.02;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14 - idx * 0.03, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  public playScrape(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Mild non-scary scrape brush + descending two-note warning
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, now);
    bp.Q.setValueAtTime(2.0, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.09, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.13);

    [330, 246.94].forEach((freq, i) => {
      const start = now + i * 0.075;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.11, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.13);
    });
  }

  public playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    [587.33, 880].forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  public playHeal(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  }

  public playGearBuy(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Tactile metallic equip click + warm upgrade triad
    const click = ctx.createOscillator();
    const cGain = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(280, now);
    click.frequency.exponentialRampToValueAtTime(520, now + 0.05);
    cGain.gain.setValueAtTime(0.13, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    click.connect(cGain);
    cGain.connect(out);
    click.start(now);
    click.stop(now + 0.08);

    [523.25, 659.25, 1046.5].forEach((freq, idx) => {
      const start = now + 0.05 + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.11, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  public playDecorPlace(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = 'triangle';
    popOsc.frequency.setValueAtTime(185, now);
    popOsc.frequency.exponentialRampToValueAtTime(320, now + 0.055);
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.16, now + 0.01);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    popOsc.connect(popGain);
    popGain.connect(out);
    popOsc.start(now);
    popOsc.stop(now + 0.1);

    [659.25, 987.77].forEach((freq, idx) => {
      const start = now + 0.045 + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  public playElevatorHum(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    const baseOsc = ctx.createOscillator();
    const baseGain = ctx.createGain();
    baseOsc.type = 'sine';
    baseOsc.frequency.setValueAtTime(108, now);
    baseOsc.frequency.exponentialRampToValueAtTime(228, now + 0.19);
    baseOsc.frequency.exponentialRampToValueAtTime(192, now + 0.34);

    baseGain.gain.setValueAtTime(0.001, now);
    baseGain.gain.linearRampToValueAtTime(0.12, now + 0.06);
    baseGain.gain.linearRampToValueAtTime(0.09, now + 0.24);
    baseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    baseOsc.connect(baseGain);
    baseGain.connect(out);
    baseOsc.start(now);
    baseOsc.stop(now + 0.38);

    const shimmerOsc = ctx.createOscillator();
    const shimmerGain = ctx.createGain();
    shimmerOsc.type = 'triangle';
    shimmerOsc.frequency.setValueAtTime(320, now);
    shimmerOsc.frequency.exponentialRampToValueAtTime(580, now + 0.24);
    shimmerOsc.frequency.exponentialRampToValueAtTime(520, now + 0.34);

    shimmerGain.gain.setValueAtTime(0.001, now);
    shimmerGain.gain.linearRampToValueAtTime(0.045, now + 0.07);
    shimmerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    shimmerOsc.connect(shimmerGain);
    shimmerGain.connect(out);
    shimmerOsc.start(now);
    shimmerOsc.stop(now + 0.37);
  }

  public playFireplaceToggle(on: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    if (on) {
      const glowOsc = ctx.createOscillator();
      const glowGain = ctx.createGain();
      glowOsc.type = 'triangle';
      glowOsc.frequency.setValueAtTime(150, now);
      glowOsc.frequency.exponentialRampToValueAtTime(280, now + 0.13);
      glowGain.gain.setValueAtTime(0.001, now);
      glowGain.gain.linearRampToValueAtTime(0.1, now + 0.03);
      glowGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      glowOsc.connect(glowGain);
      glowGain.connect(out);
      glowOsc.start(now);
      glowOsc.stop(now + 0.22);

      [0.04, 0.11, 0.17].forEach((offset, idx) => {
        const start = now + offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1250 + idx * 280, start);
        osc.frequency.exponentialRampToValueAtTime(420, start + 0.025);
        gain.gain.setValueAtTime(0.055, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.032);
        osc.connect(gain);
        gain.connect(out);
        osc.start(start);
        osc.stop(start + 0.035);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(125, now + 0.16);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.19);
    }
  }

  public playArcadeBleep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const notes = [523.25, 659.25, 1046.5];
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.058;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.06, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.085);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.095);
    });
  }

  public playVinylChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const chord = [261.63, 329.63, 392.0, 493.88];
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, ctx.currentTime);
    filter.connect(out);

    chord.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.042;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2.002, start);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.18, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.085, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.52);

      osc.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(filter);

      osc.start(start);
      overtone.start(start);
      osc.stop(start + 0.55);
      overtone.stop(start + 0.55);
    });
  }

  public playThunder(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    const duration = 1.15;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(68, now + duration);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.22, now + 0.04);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(out);
    noise.start(now);
    noise.stop(now + duration);

    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(92, now);
    subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.85);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.18, now + 0.03);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(now);
    subOsc.stop(now + 0.9);
  }

  public playWeatherAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const notes = [880, 1046.5, 880];
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.13;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.095, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.12);
    });
  }

  public playDoorThud(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    [0, 0.22].forEach((offset, idx) => {
      const start = now + offset;
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(idx === 0 ? 128 : 112, start);
      thump.frequency.exponentialRampToValueAtTime(38, start + 0.18);

      thumpGain.gain.setValueAtTime(0.001, start);
      thumpGain.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.18, start + 0.012);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, start + 0.21);

      thump.connect(thumpGain);
      thumpGain.connect(out);
      thump.start(start);
      thump.stop(start + 0.22);

      const steel = ctx.createOscillator();
      const steelFilter = ctx.createBiquadFilter();
      const steelGain = ctx.createGain();
      steel.type = 'sawtooth';
      steel.frequency.setValueAtTime(240, start);
      steel.frequency.exponentialRampToValueAtTime(165, start + 0.12);
      steelFilter.type = 'lowpass';
      steelFilter.frequency.setValueAtTime(420, start);
      steelGain.gain.setValueAtTime(0.055, start);
      steelGain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);

      steel.connect(steelFilter);
      steelFilter.connect(steelGain);
      steelGain.connect(out);
      steel.start(start);
      steel.stop(start + 0.14);
    });
  }

  public playDisasterVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    const arpeggio = [523.25, 659.25, 783.99, 1046.5];
    arpeggio.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.115, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.3);
    });

    const chordStart = now + 0.32;
    [261.63, 329.63, 392.0, 523.25, 659.25].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, chordStart);
      gain.gain.setValueAtTime(0.001, chordStart);
      gain.gain.linearRampToValueAtTime(0.068, chordStart + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, chordStart + 0.72);
      osc.connect(gain);
      gain.connect(out);
      osc.start(chordStart);
      osc.stop(chordStart + 0.75);
    });
  }

  public playElectricZap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    const duration = 0.16;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.setValueAtTime(4.2, now);
    band.frequency.setValueAtTime(2800, now);
    band.frequency.exponentialRampToValueAtTime(1050, now + duration);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.16, now + 0.008);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(band);
    band.connect(noiseGain);
    noiseGain.connect(out);
    noise.start(now);
    noise.stop(now + duration);

    const buzz = ctx.createOscillator();
    const buzzFilter = ctx.createBiquadFilter();
    const buzzGain = ctx.createGain();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(210, now);
    buzz.frequency.linearRampToValueAtTime(440, now + 0.045);
    buzz.frequency.exponentialRampToValueAtTime(145, now + 0.13);

    buzzFilter.type = 'bandpass';
    buzzFilter.frequency.setValueAtTime(1100, now);
    buzzFilter.Q.setValueAtTime(2.4, now);

    buzzGain.gain.setValueAtTime(0.001, now);
    buzzGain.gain.linearRampToValueAtTime(0.08, now + 0.01);
    buzzGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    buzz.connect(buzzFilter);
    buzzFilter.connect(buzzGain);
    buzzGain.connect(out);
    buzz.start(now);
    buzz.stop(now + 0.15);

    const snap = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(1920, now);
    snap.frequency.exponentialRampToValueAtTime(560, now + 0.042);
    snapGain.gain.setValueAtTime(0.055, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    snap.connect(snapGain);
    snapGain.connect(out);
    snap.start(now);
    snap.stop(now + 0.052);
  }

  public playDogBark(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Cheerful warm two-syllable toy Shiba "woof-woof!"
    const syllables = [
      { offset: 0, startFreq: 340, peakFreq: 475, endFreq: 220, filterFreq: 690, vol: 0.125 },
      { offset: 0.118, startFreq: 385, peakFreq: 535, endFreq: 250, filterFreq: 760, vol: 0.135 },
    ];

    for (const s of syllables) {
      const start = now + s.offset;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.15, start);
      bp.frequency.setValueAtTime(s.filterFreq, start);
      bp.frequency.exponentialRampToValueAtTime(s.filterFreq * 0.68, start + 0.095);
      bp.connect(out);

      // Warm main triangle chirp with cute upward bark attack scoop
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(s.startFreq, start);
      bodyOsc.frequency.exponentialRampToValueAtTime(s.peakFreq, start + 0.02);
      bodyOsc.frequency.exponentialRampToValueAtTime(s.endFreq, start + 0.095);

      bodyGain.gain.setValueAtTime(0.001, start);
      bodyGain.gain.linearRampToValueAtTime(s.vol, start + 0.014);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, start + 0.1);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(bp);
      bodyOsc.start(start);
      bodyOsc.stop(start + 0.11);

      // Subtle filtered sawtooth warmth for playful furry timbre (never harsh)
      const gritOsc = ctx.createOscillator();
      const gritGain = ctx.createGain();
      gritOsc.type = 'sawtooth';
      gritOsc.frequency.setValueAtTime(s.startFreq, start);
      gritOsc.frequency.exponentialRampToValueAtTime(s.peakFreq, start + 0.02);
      gritOsc.frequency.exponentialRampToValueAtTime(s.endFreq, start + 0.082);

      gritGain.gain.setValueAtTime(0.001, start);
      gritGain.gain.linearRampToValueAtTime(s.vol * 0.28, start + 0.012);
      gritGain.gain.exponentialRampToValueAtTime(0.001, start + 0.085);

      gritOsc.connect(gritGain);
      gritGain.connect(bp);
      gritOsc.start(start);
      gritOsc.stop(start + 0.095);
    }
  }

  public playWaterSplash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Refreshing watering-can sprinkle spray (band-passed white noise)
    const sprayDur = 0.2;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(2.2, now);
    bp.frequency.setValueAtTime(1750, now);
    bp.frequency.exponentialRampToValueAtTime(2850, now + 0.065);
    bp.frequency.exponentialRampToValueAtTime(1400, now + sprayDur);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.085, now + 0.022);
    nGain.gain.linearRampToValueAtTime(0.058, now + 0.11);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + sprayDur);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    noise.start(now, Math.random() * 0.45, sprayDur + 0.02);

    // 2. Three delicate bubbly sine water droplets (upward bubble-pop chirps)
    const drips = [
      { offset: 0.028, f0: 560, f1: 1120, dur: 0.055, vol: 0.085 },
      { offset: 0.092, f0: 740, f1: 1420, dur: 0.052, vol: 0.095 },
      { offset: 0.152, f0: 920, f1: 1680, dur: 0.048, vol: 0.075 },
    ];
    for (const d of drips) {
      const start = now + d.offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(d.f0, start);
      osc.frequency.exponentialRampToValueAtTime(d.f1, start + d.dur * 0.82);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(d.vol, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + d.dur);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + d.dur + 0.01);
    }
  }

  public playPlantSeed(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Cozy soft earthy soil pat
    const patOsc = ctx.createOscillator();
    const patFilter = ctx.createBiquadFilter();
    const patGain = ctx.createGain();
    patOsc.type = 'triangle';
    patOsc.frequency.setValueAtTime(175, now);
    patOsc.frequency.exponentialRampToValueAtTime(80, now + 0.075);

    patFilter.type = 'lowpass';
    patFilter.frequency.setValueAtTime(520, now);

    patGain.gain.setValueAtTime(0.001, now);
    patGain.gain.linearRampToValueAtTime(0.125, now + 0.01);
    patGain.gain.exponentialRampToValueAtTime(0.001, now + 0.088);

    patOsc.connect(patFilter);
    patFilter.connect(patGain);
    patGain.connect(out);
    patOsc.start(now);
    patOsc.stop(now + 0.095);

    // Subtle soft soil sprinkle brush
    const soilNoise = ctx.createBufferSource();
    soilNoise.buffer = this.getNoiseBuffer(ctx);
    const soilBp = ctx.createBiquadFilter();
    soilBp.type = 'bandpass';
    soilBp.frequency.setValueAtTime(920, now);
    soilBp.Q.setValueAtTime(1.5, now);
    const soilGain = ctx.createGain();
    soilGain.gain.setValueAtTime(0.001, now);
    soilGain.gain.linearRampToValueAtTime(0.05, now + 0.012);
    soilGain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);

    soilNoise.connect(soilBp);
    soilBp.connect(soilGain);
    soilGain.connect(out);
    soilNoise.start(now, Math.random() * 0.5, 0.075);

    // 2. Uplifting tiny two-note sprout chime (C5 -> G5)
    [523.25, 783.99].forEach((freq, idx) => {
      const start = now + 0.062 + idx * 0.068;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.96, start);
      osc.frequency.exponentialRampToValueAtTime(freq, start + 0.02);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.095, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.195);
    });
  }

  public playCastLine(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Light whistling bamboo rod cast whoosh
    const whooshDur = 0.19;
    const whooshNoise = ctx.createBufferSource();
    whooshNoise.buffer = this.getNoiseBuffer(ctx);

    const whooshBp = ctx.createBiquadFilter();
    whooshBp.type = 'bandpass';
    whooshBp.Q.setValueAtTime(3.2, now);
    whooshBp.frequency.setValueAtTime(680, now);
    whooshBp.frequency.exponentialRampToValueAtTime(2250, now + 0.085);
    whooshBp.frequency.exponentialRampToValueAtTime(1120, now + whooshDur);

    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.001, now);
    whooshGain.gain.linearRampToValueAtTime(0.085, now + 0.045);
    whooshGain.gain.exponentialRampToValueAtTime(0.001, now + whooshDur);

    whooshNoise.connect(whooshBp);
    whooshBp.connect(whooshGain);
    whooshGain.connect(out);
    whooshNoise.start(now, Math.random() * 0.45, whooshDur + 0.02);

    // Subtle airy whistling harmonic trailing the cast arc
    const whistle = ctx.createOscillator();
    const whistleGain = ctx.createGain();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(520, now);
    whistle.frequency.exponentialRampToValueAtTime(1380, now + 0.095);
    whistle.frequency.exponentialRampToValueAtTime(960, now + 0.15);

    whistleGain.gain.setValueAtTime(0.001, now);
    whistleGain.gain.linearRampToValueAtTime(0.032, now + 0.055);
    whistleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.155);

    whistle.connect(whistleGain);
    whistleGain.connect(out);
    whistle.start(now);
    whistle.stop(now + 0.165);

    // 2. Gentle water "plop" as bobber lands on the mountain spring surface
    const plopStart = now + 0.21;

    // Soft surface touch dip
    const dipOsc = ctx.createOscillator();
    const dipGain = ctx.createGain();
    dipOsc.type = 'sine';
    dipOsc.frequency.setValueAtTime(290, plopStart);
    dipOsc.frequency.exponentialRampToValueAtTime(185, plopStart + 0.032);
    dipGain.gain.setValueAtTime(0.001, plopStart);
    dipGain.gain.linearRampToValueAtTime(0.082, plopStart + 0.007);
    dipGain.gain.exponentialRampToValueAtTime(0.001, plopStart + 0.04);
    dipOsc.connect(dipGain);
    dipGain.connect(out);
    dipOsc.start(plopStart);
    dipOsc.stop(plopStart + 0.045);

    // Classic cozy upward bubble "plop"
    const bubbleStart = plopStart + 0.018;
    const bubbleOsc = ctx.createOscillator();
    const bubbleGain = ctx.createGain();
    bubbleOsc.type = 'sine';
    bubbleOsc.frequency.setValueAtTime(360, bubbleStart);
    bubbleOsc.frequency.exponentialRampToValueAtTime(880, bubbleStart + 0.072);
    bubbleGain.gain.setValueAtTime(0.001, bubbleStart);
    bubbleGain.gain.linearRampToValueAtTime(0.125, bubbleStart + 0.012);
    bubbleGain.gain.exponentialRampToValueAtTime(0.001, bubbleStart + 0.086);
    bubbleOsc.connect(bubbleGain);
    bubbleGain.connect(out);
    bubbleOsc.start(bubbleStart);
    bubbleOsc.stop(bubbleStart + 0.095);

    // Tiny ripple droplet + mist tail
    const rippleStart = plopStart + 0.075;
    const rippleOsc = ctx.createOscillator();
    const rippleGain = ctx.createGain();
    rippleOsc.type = 'sine';
    rippleOsc.frequency.setValueAtTime(680, rippleStart);
    rippleOsc.frequency.exponentialRampToValueAtTime(1160, rippleStart + 0.048);
    rippleGain.gain.setValueAtTime(0.001, rippleStart);
    rippleGain.gain.linearRampToValueAtTime(0.048, rippleStart + 0.008);
    rippleGain.gain.exponentialRampToValueAtTime(0.001, rippleStart + 0.056);
    rippleOsc.connect(rippleGain);
    rippleGain.connect(out);
    rippleOsc.start(rippleStart);
    rippleOsc.stop(rippleStart + 0.062);

    const mistNoise = ctx.createBufferSource();
    mistNoise.buffer = this.getNoiseBuffer(ctx);
    const mistBp = ctx.createBiquadFilter();
    mistBp.type = 'bandpass';
    mistBp.Q.setValueAtTime(2.0, plopStart);
    mistBp.frequency.setValueAtTime(1950, plopStart);
    mistBp.frequency.exponentialRampToValueAtTime(1180, plopStart + 0.075);
    const mistGain = ctx.createGain();
    mistGain.gain.setValueAtTime(0.001, plopStart);
    mistGain.gain.linearRampToValueAtTime(0.042, plopStart + 0.01);
    mistGain.gain.exponentialRampToValueAtTime(0.001, plopStart + 0.078);
    mistNoise.connect(mistBp);
    mistBp.connect(mistGain);
    mistGain.connect(out);
    mistNoise.start(plopStart, Math.random() * 0.45, 0.09);
  }

  public playFishBite(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Exciting clear double water splash as the bobber plunges!
    const splashes = [
      { offset: 0, dur: 0.115, vol: 0.125, bpStart: 1350, bpPeak: 2650, dropF0: 440, dropF1: 980, tugF0: 185 },
      { offset: 0.115, dur: 0.135, vol: 0.148, bpStart: 1620, bpPeak: 3250, dropF0: 540, dropF1: 1260, tugF0: 215 },
    ];

    for (const s of splashes) {
      const start = now + s.offset;

      const spray = ctx.createBufferSource();
      spray.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.65, start);
      bp.frequency.setValueAtTime(s.bpStart, start);
      bp.frequency.exponentialRampToValueAtTime(s.bpPeak, start + 0.032);
      bp.frequency.exponentialRampToValueAtTime(1150, start + s.dur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, start);
      nGain.gain.linearRampToValueAtTime(s.vol, start + 0.012);
      nGain.gain.exponentialRampToValueAtTime(0.001, start + s.dur);

      spray.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      spray.start(start, Math.random() * 0.45, s.dur + 0.02);

      // Bubbly splash chirp
      const bubble = ctx.createOscillator();
      const bGain = ctx.createGain();
      bubble.type = 'sine';
      bubble.frequency.setValueAtTime(s.dropF0, start + 0.01);
      bubble.frequency.exponentialRampToValueAtTime(s.dropF1, start + 0.072);
      bGain.gain.setValueAtTime(0.001, start + 0.01);
      bGain.gain.linearRampToValueAtTime(0.095, start + 0.02);
      bGain.gain.exponentialRampToValueAtTime(0.001, start + 0.085);
      bubble.connect(bGain);
      bGain.connect(out);
      bubble.start(start + 0.01);
      bubble.stop(start + 0.092);

      // Tactile bobber-plunge tug
      const tug = ctx.createOscillator();
      const tugGain = ctx.createGain();
      tug.type = 'triangle';
      tug.frequency.setValueAtTime(s.tugF0, start);
      tug.frequency.exponentialRampToValueAtTime(92, start + 0.065);
      tugGain.gain.setValueAtTime(0.001, start);
      tugGain.gain.linearRampToValueAtTime(0.095, start + 0.008);
      tugGain.gain.exponentialRampToValueAtTime(0.001, start + 0.072);
      tug.connect(tugGain);
      tugGain.connect(out);
      tug.start(start);
      tug.stop(start + 0.08);
    }

    // 2. Bright metallic fishing-bell double chime (unmistakable reel-in cue!)
    const bellStrikes = [
      { offset: 0.052, freq: 1318.51, tail: 0.36, vol: 0.115 }, // E6
      { offset: 0.168, freq: 1760.0, tail: 0.48, vol: 0.125 }, // A6
    ];

    for (const strike of bellStrikes) {
      const start = now + strike.offset;

      // Fundamental singing bell body
      const fund = ctx.createOscillator();
      const fundGain = ctx.createGain();
      fund.type = 'sine';
      fund.frequency.setValueAtTime(strike.freq, start);
      fundGain.gain.setValueAtTime(0.001, start);
      fundGain.gain.linearRampToValueAtTime(strike.vol, start + 0.005);
      fundGain.gain.exponentialRampToValueAtTime(0.001, start + strike.tail);
      fund.connect(fundGain);
      fundGain.connect(out);
      fund.start(start);
      fund.stop(start + strike.tail + 0.02);

      // Bright octave shimmer partial
      const shimmer = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(strike.freq * 2.004, start);
      shimmerGain.gain.setValueAtTime(0.001, start);
      shimmerGain.gain.linearRampToValueAtTime(strike.vol * 0.34, start + 0.004);
      shimmerGain.gain.exponentialRampToValueAtTime(0.001, start + strike.tail * 0.62);
      shimmer.connect(shimmerGain);
      shimmerGain.connect(out);
      shimmer.start(start);
      shimmer.stop(start + strike.tail * 0.65);

      // Crisp metallic brass bell overtone (2.756x partial)
      const metal = ctx.createOscillator();
      const metalGain = ctx.createGain();
      metal.type = 'sine';
      metal.frequency.setValueAtTime(strike.freq * 2.756, start);
      metalGain.gain.setValueAtTime(0.001, start);
      metalGain.gain.linearRampToValueAtTime(strike.vol * 0.22, start + 0.003);
      metalGain.gain.exponentialRampToValueAtTime(0.001, start + strike.tail * 0.38);
      metal.connect(metalGain);
      metalGain.connect(out);
      metal.start(start);
      metal.stop(start + strike.tail * 0.42);
    }
  }

  public playFishCatch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Crisp celebratory water lift-out splash
    const splashDur = 0.18;
    const splashNoise = ctx.createBufferSource();
    splashNoise.buffer = this.getNoiseBuffer(ctx);

    const splashBp = ctx.createBiquadFilter();
    splashBp.type = 'bandpass';
    splashBp.Q.setValueAtTime(1.85, now);
    splashBp.frequency.setValueAtTime(1500, now);
    splashBp.frequency.exponentialRampToValueAtTime(3350, now + 0.045);
    splashBp.frequency.exponentialRampToValueAtTime(1550, now + splashDur);

    const splashGain = ctx.createGain();
    splashGain.gain.setValueAtTime(0.001, now);
    splashGain.gain.linearRampToValueAtTime(0.125, now + 0.014);
    splashGain.gain.exponentialRampToValueAtTime(0.001, now + splashDur);

    splashNoise.connect(splashBp);
    splashBp.connect(splashGain);
    splashGain.connect(out);
    splashNoise.start(now, Math.random() * 0.45, splashDur + 0.02);

    // Pair of lively upward water droplets
    [
      { offset: 0.01, f0: 520, f1: 1180, dur: 0.06, vol: 0.085 },
      { offset: 0.062, f0: 760, f1: 1620, dur: 0.055, vol: 0.075 },
    ].forEach((d) => {
      const start = now + d.offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(d.f0, start);
      osc.frequency.exponentialRampToValueAtTime(d.f1, start + d.dur * 0.85);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(d.vol, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + d.dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + d.dur + 0.01);
    });

    // 2. Uplifting sparkling harp & marimba arpeggio (C5 -> E5 -> G5 -> B5 -> C6 -> E6)
    const harpFilter = ctx.createBiquadFilter();
    harpFilter.type = 'lowpass';
    harpFilter.frequency.setValueAtTime(5400, now);
    harpFilter.connect(out);

    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      const start = now + 0.058 + idx * 0.056;
      const isFinal = idx === notes.length - 1;
      const tail = isFinal ? 0.48 : 0.26;

      // Warm marimba-like wooden triangle pluck
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(freq * 1.014, start);
      body.frequency.exponentialRampToValueAtTime(freq, start + 0.014);

      bodyGain.gain.setValueAtTime(0.001, start);
      bodyGain.gain.linearRampToValueAtTime(isFinal ? 0.125 : 0.1, start + 0.008);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, start + tail);

      body.connect(bodyGain);
      bodyGain.connect(harpFilter);
      body.start(start);
      body.stop(start + tail + 0.02);

      // Sparkling harp octave harmonic shimmer
      const sparkle = ctx.createOscillator();
      const sparkleGain = ctx.createGain();
      sparkle.type = 'sine';
      sparkle.frequency.setValueAtTime(freq * 2, start);

      sparkleGain.gain.setValueAtTime(0.001, start);
      sparkleGain.gain.linearRampToValueAtTime(isFinal ? 0.055 : 0.036, start + 0.006);
      sparkleGain.gain.exponentialRampToValueAtTime(0.001, start + tail * 0.85);

      sparkle.connect(sparkleGain);
      sparkleGain.connect(harpFilter);
      sparkle.start(start);
      sparkle.stop(start + tail * 0.9);
    });

    // Final gleaming high fifth sparkle (G6) crowning the catch
    const crownStart = now + 0.058 + (notes.length - 1) * 0.056 + 0.035;
    const crown = ctx.createOscillator();
    const crownGain = ctx.createGain();
    crown.type = 'sine';
    crown.frequency.setValueAtTime(1567.98, crownStart);
    crownGain.gain.setValueAtTime(0.001, crownStart);
    crownGain.gain.linearRampToValueAtTime(0.048, crownStart + 0.01);
    crownGain.gain.exponentialRampToValueAtTime(0.001, crownStart + 0.42);
    crown.connect(crownGain);
    crownGain.connect(harpFilter);
    crown.start(crownStart);
    crown.stop(crownStart + 0.45);
  }

  public playTrimFlower(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Gentle crisp garden-shears snip (metallic blade glide + clean stem clip)
    const snipDur = 0.068;
    const shearNoise = ctx.createBufferSource();
    shearNoise.buffer = this.getNoiseBuffer(ctx);

    const shearBp = ctx.createBiquadFilter();
    shearBp.type = 'bandpass';
    shearBp.Q.setValueAtTime(3.6, now);
    shearBp.frequency.setValueAtTime(3300, now);
    shearBp.frequency.exponentialRampToValueAtTime(5200, now + 0.032);
    shearBp.frequency.exponentialRampToValueAtTime(2600, now + snipDur);

    const shearGain = ctx.createGain();
    shearGain.gain.setValueAtTime(0.001, now);
    shearGain.gain.linearRampToValueAtTime(0.11, now + 0.007);
    shearGain.gain.exponentialRampToValueAtTime(0.001, now + snipDur);

    shearNoise.connect(shearBp);
    shearBp.connect(shearGain);
    shearGain.connect(out);
    shearNoise.start(now, Math.random() * 0.45, snipDur + 0.015);

    // Crisp tiny steel shear click
    const bladeStart = now + 0.014;
    const blade = ctx.createOscillator();
    const bladeGain = ctx.createGain();
    blade.type = 'triangle';
    blade.frequency.setValueAtTime(2480, bladeStart);
    blade.frequency.exponentialRampToValueAtTime(1180, bladeStart + 0.024);
    bladeGain.gain.setValueAtTime(0.001, bladeStart);
    bladeGain.gain.linearRampToValueAtTime(0.072, bladeStart + 0.003);
    bladeGain.gain.exponentialRampToValueAtTime(0.001, bladeStart + 0.03);
    blade.connect(bladeGain);
    bladeGain.connect(out);
    blade.start(bladeStart);
    blade.stop(bladeStart + 0.035);

    // Soft organic stem pop
    const stemStart = now + 0.01;
    const stem = ctx.createOscillator();
    const stemGain = ctx.createGain();
    stem.type = 'sine';
    stem.frequency.setValueAtTime(620, stemStart);
    stem.frequency.exponentialRampToValueAtTime(280, stemStart + 0.022);
    stemGain.gain.setValueAtTime(0.001, stemStart);
    stemGain.gain.linearRampToValueAtTime(0.052, stemStart + 0.004);
    stemGain.gain.exponentialRampToValueAtTime(0.001, stemStart + 0.028);
    stem.connect(stemGain);
    stemGain.connect(out);
    stem.start(stemStart);
    stem.stop(stemStart + 0.032);

    // 2. Delicate warm blossom chime (D5 -> F#5 -> A5 -> D6 dreamy garden bloom)
    const chimeFilter = ctx.createBiquadFilter();
    chimeFilter.type = 'lowpass';
    chimeFilter.frequency.setValueAtTime(3200, now);
    chimeFilter.connect(out);

    const bloomNotes = [587.33, 739.99, 880.0, 1174.66];
    bloomNotes.forEach((freq, idx) => {
      const start = now + 0.075 + idx * 0.06;
      const isLast = idx === bloomNotes.length - 1;
      const tail = isLast ? 0.44 : 0.3;

      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const overtoneGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2.002, start);
      overtoneGain.gain.setValueAtTime(0.16, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(isLast ? 0.088 : 0.076, start + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.001, start + tail);

      osc.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(chimeFilter);

      osc.start(start);
      overtone.start(start);
      osc.stop(start + tail + 0.025);
      overtone.stop(start + tail + 0.025);
    });
  }

  public playMountainTravel(direction: 'downhill' | 'uphill'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Soft alpine canyon wind swell (~1.05s bandpass sweep across valley elevation change)
    const windDur = 1.05;
    const windNoise = ctx.createBufferSource();
    windNoise.buffer = this.getNoiseBuffer(ctx);
    windNoise.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.Q.setValueAtTime(2.2, now);
    windFilter.frequency.setValueAtTime(direction === 'downhill' ? 980 : 380, now);
    windFilter.frequency.exponentialRampToValueAtTime(direction === 'downhill' ? 360 : 1080, now + windDur);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.0008, now);
    windGain.gain.linearRampToValueAtTime(0.075, now + 0.44);
    windGain.gain.linearRampToValueAtTime(0.052, now + 0.72);
    windGain.gain.exponentialRampToValueAtTime(0.0008, now + windDur);

    windNoise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(out);
    windNoise.start(now, Math.random() * 0.25);
    windNoise.stop(now + windDur + 0.04);

    // 2. Subtle cozy Nintendo wooden-chime / cableway bell accent (descending downhill, ascending uphill)
    const chimeFilter = ctx.createBiquadFilter();
    chimeFilter.type = 'lowpass';
    chimeFilter.frequency.setValueAtTime(2600, now);
    chimeFilter.connect(out);

    const notes = direction === 'downhill' ? [783.99, 659.25, 523.25] : [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const start = now + 0.09 + idx * 0.135;
      const isLast = idx === notes.length - 1;
      const tail = isLast ? 0.46 : 0.3;

      const bodyOsc = ctx.createOscillator();
      const bellOsc = ctx.createOscillator();
      const bellGain = ctx.createGain();
      const noteGain = ctx.createGain();

      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(freq, start);

      bellOsc.type = 'sine';
      bellOsc.frequency.setValueAtTime(freq * 2, start);
      bellGain.gain.setValueAtTime(0.22, start);

      noteGain.gain.setValueAtTime(0.0008, start);
      noteGain.gain.linearRampToValueAtTime(isLast ? 0.068 : 0.056, start + 0.014);
      noteGain.gain.exponentialRampToValueAtTime(0.0008, start + tail);

      bodyOsc.connect(noteGain);
      bellOsc.connect(bellGain);
      bellGain.connect(noteGain);
      noteGain.connect(chimeFilter);

      bodyOsc.start(start);
      bellOsc.start(start);
      bodyOsc.stop(start + tail + 0.03);
      bellOsc.stop(start + tail + 0.03);
    });
  }

  public playWaterSluice(opening = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Crisp brass valve wheel detent clicks (paired metallic turn + soft housing thump)
    const wheelClicks = opening
      ? [
          { offset: 0, f0: 840, f1: 1320, vol: 0.095 },
          { offset: 0.062, f0: 1080, f1: 1580, vol: 0.085 },
        ]
      : [
          { offset: 0, f0: 1280, f1: 760, vol: 0.095 },
          { offset: 0.058, f0: 940, f1: 520, vol: 0.082 },
        ];
    wheelClicks.forEach((click) => {
      const start = now + click.offset;
      const brass = ctx.createOscillator();
      const brassGain = ctx.createGain();
      brass.type = 'triangle';
      brass.frequency.setValueAtTime(click.f0, start);
      brass.frequency.exponentialRampToValueAtTime(click.f1, start + 0.036);
      brassGain.gain.setValueAtTime(0.001, start);
      brassGain.gain.linearRampToValueAtTime(click.vol, start + 0.004);
      brassGain.gain.exponentialRampToValueAtTime(0.001, start + 0.052);
      brass.connect(brassGain);
      brassGain.connect(out);
      brass.start(start);
      brass.stop(start + 0.06);

      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(click.f1 * 1.45, start);
      pingGain.gain.setValueAtTime(0.001, start);
      pingGain.gain.linearRampToValueAtTime(click.vol * 0.42, start + 0.003);
      pingGain.gain.exponentialRampToValueAtTime(0.001, start + 0.068);
      ping.connect(pingGain);
      pingGain.connect(out);
      ping.start(start);
      ping.stop(start + 0.075);
    });

    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(opening ? 175 : 150, now);
    thump.frequency.exponentialRampToValueAtTime(82, now + 0.055);
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.085, now + 0.006);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    thump.connect(thumpGain);
    thumpGain.connect(out);
    thump.start(now);
    thump.stop(now + 0.07);

    // 2. Soft rushing mountain-spring water bandpass noise
    const waterStart = now + 0.045;
    const waterDur = opening ? 0.52 : 0.34;
    const waterNoise = ctx.createBufferSource();
    waterNoise.buffer = this.getNoiseBuffer(ctx);
    waterNoise.loop = true;

    const waterBp = ctx.createBiquadFilter();
    waterBp.type = 'bandpass';
    waterBp.Q.setValueAtTime(opening ? 1.55 : 1.9, waterStart);
    if (opening) {
      waterBp.frequency.setValueAtTime(520, waterStart);
      waterBp.frequency.exponentialRampToValueAtTime(1680, waterStart + 0.19);
      waterBp.frequency.exponentialRampToValueAtTime(1120, waterStart + waterDur);
    } else {
      waterBp.frequency.setValueAtTime(1380, waterStart);
      waterBp.frequency.exponentialRampToValueAtTime(420, waterStart + waterDur);
    }

    const waterGain = ctx.createGain();
    waterGain.gain.setValueAtTime(0.0008, waterStart);
    waterGain.gain.linearRampToValueAtTime(opening ? 0.115 : 0.08, waterStart + (opening ? 0.11 : 0.045));
    waterGain.gain.linearRampToValueAtTime(opening ? 0.082 : 0.032, waterStart + waterDur * 0.65);
    waterGain.gain.exponentialRampToValueAtTime(0.0008, waterStart + waterDur);

    waterNoise.connect(waterBp);
    waterBp.connect(waterGain);
    waterGain.connect(out);
    waterNoise.start(waterStart, Math.random() * 0.35);
    waterNoise.stop(waterStart + waterDur + 0.04);

    // 3. Sparkling clear mountain-spring droplets when opening the sluice
    if (opening) {
      [
        { offset: 0.16, f0: 660, f1: 1260, dur: 0.068, vol: 0.062 },
        { offset: 0.27, f0: 880, f1: 1640, dur: 0.062, vol: 0.056 },
      ].forEach((drop) => {
        const start = now + drop.offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(drop.f0, start);
        osc.frequency.exponentialRampToValueAtTime(drop.f1, start + drop.dur * 0.85);
        gain.gain.setValueAtTime(0.0008, start);
        gain.gain.linearRampToValueAtTime(drop.vol, start + 0.009);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + drop.dur);
        osc.connect(gain);
        gain.connect(out);
        osc.start(start);
        osc.stop(start + drop.dur + 0.015);
      });
    }
  }

  public playTreasureDiscover(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Cozy clay-bottle uncork / earth-dig pop onset
    const pop = ctx.createOscillator();
    const popGain = ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(310, now);
    pop.frequency.exponentialRampToValueAtTime(680, now + 0.042);
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.078, now + 0.008);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);
    pop.connect(popGain);
    popGain.connect(out);
    pop.start(now);
    pop.stop(now + 0.065);

    // 2. Warm sparkling ascending Nintendo clay chime (C5 -> E5 -> G5 -> B5 -> D6 -> G6)
    const warmFilter = ctx.createBiquadFilter();
    warmFilter.type = 'lowpass';
    warmFilter.frequency.setValueAtTime(4600, now);
    warmFilter.connect(out);

    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      const start = now + 0.042 + idx * 0.056;
      const isCrown = idx === notes.length - 1;
      const tail = isCrown ? 0.56 : 0.28;

      // Matte clay marimba fundamental
      const clay = ctx.createOscillator();
      const clayGain = ctx.createGain();
      clay.type = 'triangle';
      clay.frequency.setValueAtTime(freq * 1.012, start);
      clay.frequency.exponentialRampToValueAtTime(freq, start + 0.014);

      clayGain.gain.setValueAtTime(0.0008, start);
      clayGain.gain.linearRampToValueAtTime(isCrown ? 0.12 : 0.095, start + 0.009);
      clayGain.gain.exponentialRampToValueAtTime(0.0008, start + tail);

      clay.connect(clayGain);
      clayGain.connect(warmFilter);
      clay.start(start);
      clay.stop(start + tail + 0.025);

      // Warm celesta octave sparkle
      const shimmer = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(freq * 2, start);

      shimmerGain.gain.setValueAtTime(0.0008, start);
      shimmerGain.gain.linearRampToValueAtTime(isCrown ? 0.052 : 0.034, start + 0.007);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0008, start + tail * 0.85);

      shimmer.connect(shimmerGain);
      shimmerGain.connect(warmFilter);
      shimmer.start(start);
      shimmer.stop(start + tail * 0.9);
    });

    // Warm supportive harmonic bloom under the crowning G6 (C6 + E6)
    [1046.5, 1318.51].forEach((freq) => {
      const chordStart = now + 0.042 + (notes.length - 1) * 0.056 + 0.012;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, chordStart);
      g.gain.setValueAtTime(0.0008, chordStart);
      g.gain.linearRampToValueAtTime(0.044, chordStart + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0008, chordStart + 0.5);
      osc.connect(g);
      g.connect(warmFilter);
      osc.start(chordStart);
      osc.stop(chordStart + 0.54);
    });
  }

  public playFeastFanfare(tier: 1 | 2): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const isGrand = tier === 2;

    // 1. Gentle warm hotpot steam shimmer + comforting low chord bed
    const steamDur = isGrand ? 0.62 : 0.46;
    const steamNoise = ctx.createBufferSource();
    steamNoise.buffer = this.getNoiseBuffer(ctx);
    steamNoise.loop = true;

    const steamBp = ctx.createBiquadFilter();
    steamBp.type = 'bandpass';
    steamBp.Q.setValueAtTime(1.8, now);
    steamBp.frequency.setValueAtTime(1150, now);
    steamBp.frequency.exponentialRampToValueAtTime(isGrand ? 2350 : 1850, now + steamDur);

    const steamGain = ctx.createGain();
    steamGain.gain.setValueAtTime(0.0008, now);
    steamGain.gain.linearRampToValueAtTime(isGrand ? 0.042 : 0.032, now + 0.08);
    steamGain.gain.exponentialRampToValueAtTime(0.0008, now + steamDur);

    steamNoise.connect(steamBp);
    steamBp.connect(steamGain);
    steamGain.connect(out);
    steamNoise.start(now, Math.random() * 0.25);
    steamNoise.stop(now + steamDur + 0.04);

    // Warm resonant lowpass bus for Nintendo matte clay celesta/marimba blend
    const warmFilter = ctx.createBiquadFilter();
    warmFilter.type = 'lowpass';
    warmFilter.frequency.setValueAtTime(isGrand ? 4900 : 3900, now);
    warmFilter.connect(out);

    const bedNotes = isGrand ? [261.63, 329.63, 392.0] : [261.63, 392.0];
    bedNotes.forEach((freq) => {
      const pad = ctx.createOscillator();
      const padGain = ctx.createGain();
      pad.type = 'sine';
      pad.frequency.setValueAtTime(freq, now);
      padGain.gain.setValueAtTime(0.0008, now);
      padGain.gain.linearRampToValueAtTime(isGrand ? 0.036 : 0.03, now + 0.06);
      padGain.gain.exponentialRampToValueAtTime(0.0008, now + (isGrand ? 0.92 : 0.72));
      pad.connect(padGain);
      padGain.connect(warmFilter);
      pad.start(now);
      pad.stop(now + (isGrand ? 0.96 : 0.76));
    });

    // 2. Cozy jubilant major chord arpeggio (brighter & richer Cmaj9 flourish for Tier 2)
    const arpeggio = isGrand
      ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98]
      : [523.25, 659.25, 783.99, 880.0, 1046.5];
    const stepSec = isGrand ? 0.058 : 0.068;

    arpeggio.forEach((freq, idx) => {
      const start = now + 0.035 + idx * stepSec;
      const isCrown = idx === arpeggio.length - 1;
      const tail = isCrown ? (isGrand ? 0.64 : 0.5) : 0.28;

      // Clay marimba fundamental
      const marimba = ctx.createOscillator();
      const mGain = ctx.createGain();
      marimba.type = 'triangle';
      marimba.frequency.setValueAtTime(freq * 1.012, start);
      marimba.frequency.exponentialRampToValueAtTime(freq, start + 0.014);
      mGain.gain.setValueAtTime(0.0008, start);
      mGain.gain.linearRampToValueAtTime(isCrown ? 0.125 : 0.095, start + 0.009);
      mGain.gain.exponentialRampToValueAtTime(0.0008, start + tail);
      marimba.connect(mGain);
      mGain.connect(warmFilter);
      marimba.start(start);
      marimba.stop(start + tail + 0.025);

      // Celesta bell octave overtone
      const celesta = ctx.createOscillator();
      const cGain = ctx.createGain();
      celesta.type = 'sine';
      celesta.frequency.setValueAtTime(freq * 2, start);
      cGain.gain.setValueAtTime(0.0008, start);
      cGain.gain.linearRampToValueAtTime(
        isCrown ? (isGrand ? 0.062 : 0.046) : isGrand ? 0.042 : 0.03,
        start + 0.007
      );
      cGain.gain.exponentialRampToValueAtTime(0.0008, start + tail * 0.85);
      celesta.connect(cGain);
      cGain.connect(warmFilter);
      celesta.start(start);
      celesta.stop(start + tail * 0.9);
    });

    // 3. Crowning festive chord bloom
    const crownStart = now + 0.035 + (arpeggio.length - 1) * stepSec + 0.012;
    const crownNotes = isGrand ? [1046.5, 1318.51, 1567.98, 2093.0] : [783.99, 1046.5];
    crownNotes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, crownStart);
      g.gain.setValueAtTime(0.0008, crownStart);
      g.gain.linearRampToValueAtTime(isGrand ? (idx === 3 ? 0.032 : 0.046) : 0.042, crownStart + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0008, crownStart + (isGrand ? 0.58 : 0.44));
      osc.connect(g);
      g.connect(warmFilter);
      osc.start(crownStart);
      osc.stop(crownStart + (isGrand ? 0.62 : 0.48));
    });
  }

  public playFeverCombo(comboCount: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    const clamped = Math.max(1, Math.min(Math.trunc(Number.isFinite(comboCount) ? comboCount : 1), 10));
    const isFever = clamped >= 3;
    // Escalating 2-octave C-major pentatonic ladder for combo 1..10
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];
    const freq = pentatonic[clamped - 1];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isFever ? 5400 : 4200, now);
    filter.connect(out);

    // 1. Crisp escalating pentatonic clay chime
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(freq * 1.015, now);
    body.frequency.exponentialRampToValueAtTime(freq, now + 0.01);
    bodyGain.gain.setValueAtTime(0.0008, now);
    bodyGain.gain.linearRampToValueAtTime(isFever ? 0.115 : 0.1, now + 0.007);
    bodyGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);
    body.connect(bodyGain);
    bodyGain.connect(filter);
    body.start(now);
    body.stop(now + 0.21);

    const overtone = ctx.createOscillator();
    const oGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(Math.min(freq * 2, 3135.96), now);
    oGain.gain.setValueAtTime(0.0008, now);
    oGain.gain.linearRampToValueAtTime(isFever ? 0.048 : 0.036, now + 0.006);
    oGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.15);
    overtone.connect(oGain);
    oGain.connect(filter);
    overtone.start(now);
    overtone.stop(now + 0.17);

    // 2. Sparkly double-bell accent when comboCount >= 3 (FEVER!)
    if (isFever) {
      const bonusHit = clamped % 3 === 0;
      const bellFreqs = [Math.min(freq * 1.5, 2637.02), Math.min(freq * 2, 3135.96)];
      bellFreqs.forEach((bFreq, idx) => {
        const start = now + 0.044 + idx * 0.05;
        const tail = bonusHit && idx === 1 ? 0.28 : 0.2;

        const bell = ctx.createOscillator();
        const bellGain = ctx.createGain();
        bell.type = 'sine';
        bell.frequency.setValueAtTime(bFreq, start);
        bellGain.gain.setValueAtTime(0.0008, start);
        bellGain.gain.linearRampToValueAtTime(bonusHit ? 0.068 : 0.056, start + 0.006);
        bellGain.gain.exponentialRampToValueAtTime(0.0008, start + tail);
        bell.connect(bellGain);
        bellGain.connect(filter);
        bell.start(start);
        bell.stop(start + tail + 0.02);

        const sparkle = ctx.createOscillator();
        const sparkleGain = ctx.createGain();
        sparkle.type = 'triangle';
        sparkle.frequency.setValueAtTime(bFreq * 0.5, start);
        sparkleGain.gain.setValueAtTime(0.0008, start);
        sparkleGain.gain.linearRampToValueAtTime(0.038, start + 0.006);
        sparkleGain.gain.exponentialRampToValueAtTime(0.0008, start + tail * 0.8);
        sparkle.connect(sparkleGain);
        sparkleGain.connect(filter);
        sparkle.start(start);
        sparkle.stop(start + tail * 0.85);
      });
    }
  }

  public playSniperShot(tier: 1 | 2 | 3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Punchy tactical rifle crack (filtered noise transient)
    const crack = ctx.createBufferSource();
    crack.buffer = this.getNoiseBuffer(ctx);
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(tier === 3 ? 2400 : tier === 2 ? 1650 : 1280, now);
    crackFilter.frequency.exponentialRampToValueAtTime(tier === 3 ? 620 : 340, now + 0.14);
    crackFilter.Q.setValueAtTime(tier === 3 ? 1.5 : 0.9, now);

    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.001, now);
    crackGain.gain.linearRampToValueAtTime(tier === 1 ? 0.2 : tier === 2 ? 0.27 : 0.24, now + 0.004);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + (tier === 1 ? 0.12 : 0.17));

    crack.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(out);
    crack.start(now, Math.random() * 0.3);
    crack.stop(now + 0.19);

    // 2. Deep sub-bass recoil thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = tier === 3 ? 'triangle' : 'sine';
    thump.frequency.setValueAtTime(tier === 2 ? 165 : tier === 3 ? 190 : 138, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.15);
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(tier === 1 ? 0.19 : 0.25, now + 0.005);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(thumpGain);
    thumpGain.connect(out);
    thump.start(now);
    thump.stop(now + 0.19);

    // 3. Tier-distinct signature (pneumatic snap / bolt cycle / railgun harmonic zip)
    if (tier === 3) {
      // High-tech electromagnetic rail zip + harmonic discharge
      const zip = ctx.createOscillator();
      const zipFilter = ctx.createBiquadFilter();
      const zipGain = ctx.createGain();
      zip.type = 'sawtooth';
      zip.frequency.setValueAtTime(2200, now);
      zip.frequency.exponentialRampToValueAtTime(360, now + 0.14);
      zipFilter.type = 'bandpass';
      zipFilter.frequency.setValueAtTime(2600, now);
      zipFilter.frequency.exponentialRampToValueAtTime(920, now + 0.16);
      zipFilter.Q.setValueAtTime(2.6, now);
      zipGain.gain.setValueAtTime(0.001, now);
      zipGain.gain.linearRampToValueAtTime(0.14, now + 0.006);
      zipGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      zip.connect(zipFilter);
      zipFilter.connect(zipGain);
      zipGain.connect(out);
      zip.start(now);
      zip.stop(now + 0.21);

      const charge = ctx.createOscillator();
      const chargeGain = ctx.createGain();
      charge.type = 'sine';
      charge.frequency.setValueAtTime(520, now + 0.12);
      charge.frequency.exponentialRampToValueAtTime(1480, now + 0.29);
      chargeGain.gain.setValueAtTime(0.0008, now + 0.12);
      chargeGain.gain.linearRampToValueAtTime(0.055, now + 0.18);
      chargeGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.31);
      charge.connect(chargeGain);
      chargeGain.connect(out);
      charge.start(now + 0.12);
      charge.stop(now + 0.33);
    } else {
      // Crisp metallic bolt cycle after the shot
      const clicks =
        tier === 2
          ? [
              { offset: 0.16, f0: 980, f1: 540, vol: 0.085 },
              { offset: 0.24, f0: 660, f1: 1180, vol: 0.075 },
            ]
          : [{ offset: 0.14, f0: 760, f1: 480, vol: 0.065 }];

      clicks.forEach((c) => {
        const start = now + c.offset;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(c.f0, start);
        osc.frequency.exponentialRampToValueAtTime(c.f1, start + 0.04);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(c.vol, start + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
        osc.connect(g);
        g.connect(out);
        osc.start(start);
        osc.stop(start + 0.065);
      });
    }
  }

  public playSniperReload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Magazine release click -> firm mag seat -> crisp bolt rack
    const steps = [
      { offset: 0.0, f0: 680, f1: 360, dur: 0.055, vol: 0.095 },
      { offset: 0.16, f0: 320, f1: 620, dur: 0.065, vol: 0.12 },
      { offset: 0.31, f0: 940, f1: 540, dur: 0.055, vol: 0.09 },
      { offset: 0.39, f0: 640, f1: 1260, dur: 0.075, vol: 0.105 },
    ];

    steps.forEach((s) => {
      const start = now + s.offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(s.f0, start);
      osc.frequency.exponentialRampToValueAtTime(s.f1, start + s.dur * 0.8);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(s.vol, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, start + s.dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + s.dur + 0.015);
    });

    // Metallic slide brush during bolt rack
    const slideStart = now + 0.305;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, slideStart);
    bp.Q.setValueAtTime(2.4, slideStart);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, slideStart);
    nGain.gain.linearRampToValueAtTime(0.065, slideStart + 0.015);
    nGain.gain.exponentialRampToValueAtTime(0.001, slideStart + 0.12);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    noise.start(slideStart, Math.random() * 0.3);
    noise.stop(slideStart + 0.13);
  }

  public playHeadshotDing(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Crisp metallic ping (A6 + E7 + A7)
    [1760, 2637.02, 3520].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(0.13 - idx * 0.032, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0008, now + (idx === 0 ? 0.34 : 0.26));
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.36);
    });

    // 2. Warm reward shimmer flourish
    [1318.51, 2093.0].forEach((freq, idx) => {
      const start = now + 0.055 + idx * 0.048;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0008, start);
      g.gain.linearRampToValueAtTime(0.085, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.3);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  }

  public playRooftopMaintain(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // 1. Clean tactile ratchet double-click
    [0, 0.068].forEach((offset, idx) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 680, start);
      osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 840 : 1080, start + 0.04);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.095, start + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.065);
    });

    // 2. Uplifting sunlit rooftop chime (D5 -> A5 -> D6)
    [587.33, 880.0, 1174.66].forEach((freq, idx) => {
      const start = now + 0.11 + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0008, start);
      g.gain.linearRampToValueAtTime(0.095, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.28);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }
}

export const sfx = new CozyAudioEngine();
