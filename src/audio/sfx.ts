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
}

export const sfx = new CozyAudioEngine();
