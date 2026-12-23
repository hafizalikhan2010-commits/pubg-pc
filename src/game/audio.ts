import type { FlightPhase, WeaponCategory } from '../../shared/types.ts';

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.8;

  // Continuous flight ambience nodes
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGain();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.syncGain();
  }

  public getVolume(): number {
    return this.volume;
  }

  private syncGain(): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getOutput(): AudioNode | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return null;
    return this.masterGain;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public playWeaponShot(category: WeaponCategory): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;

    // Noise burst crack
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    const nGain = ctx.createGain();

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();

    if (category === 'ar') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, now);
      filter.Q.value = 0.7;
      nGain.gain.setValueAtTime(0.32, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
      oGain.gain.setValueAtTime(0.22, now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    } else if (category === 'smg') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.Q.value = 0.9;
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.05);
      oGain.gain.setValueAtTime(0.16, now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    } else if (category === 'shotgun') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.22);
      nGain.gain.setValueAtTime(0.55, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
      oGain.gain.setValueAtTime(0.45, now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    } else {
      // Sniper thunder crack
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1850, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.36);
      nGain.gain.setValueAtTime(0.58, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.24);
      oGain.gain.setValueAtTime(0.38, now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    }

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    osc.connect(oGain);
    oGain.connect(out);

    noise.start(now);
    noise.stop(now + 0.42);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playReload(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    // Two-stage mechanical mag click
    [0, 0.14].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 320 : 540, now + offset);
      osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 180 : 380, now + offset + 0.04);
      gain.gain.setValueAtTime(0.06, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    });
  }

  public playEmptyClick(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.025);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playWeaponSwitch(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.06);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playHitMarker(headshot: boolean): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = headshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1680 : 1120, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2150 : 680, now + (headshot ? 0.08 : 0.045));
    gain.gain.setValueAtTime(headshot ? 0.14 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (headshot ? 0.09 : 0.05));
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playUiClick(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playPerspectiveSwitch(toFpp: boolean): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(toFpp ? 440 : 620, now);
    osc.frequency.exponentialRampToValueAtTime(toFpp ? 680 : 410, now + 0.07);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playFootstep(sprinting: boolean): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const baseFreq = sprinting ? 115 : 92;
    osc.frequency.setValueAtTime(baseFreq + Math.random() * 14, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);
    gain.gain.setValueAtTime(sprinting ? 0.09 : 0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playJump(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playLand(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.11);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.125);
  }

  public playPickup(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playDrop(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.08);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playHeal(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.16);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playDamage(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private ensureFlightLoops(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out || this.engineGain) return;

    // Twin-harmonic turboprop engine hum
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 185;
    engineFilter.Q.value = 1.2;

    const eGain = ctx.createGain();
    eGain.gain.value = 0;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 54;

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 108.5;

    oscA.connect(engineFilter);
    oscB.connect(engineFilter);
    engineFilter.connect(eGain);
    eGain.connect(out);
    oscA.start();
    oscB.start();

    this.engineOscA = oscA;
    this.engineOscB = oscB;
    this.engineGain = eGain;

    // Looping band-pass wind rush
    const windLen = Math.floor(ctx.sampleRate * 1.6);
    const windBuf = ctx.createBuffer(1, windLen, ctx.sampleRate);
    const wd = windBuf.getChannelData(0);
    for (let i = 0; i < windLen; i++) {
      wd[i] = Math.random() * 2 - 1;
    }

    const wSrc = ctx.createBufferSource();
    wSrc.buffer = windBuf;
    wSrc.loop = true;

    const wFilter = ctx.createBiquadFilter();
    wFilter.type = 'bandpass';
    wFilter.frequency.value = 420;
    wFilter.Q.value = 0.55;

    const wGain = ctx.createGain();
    wGain.gain.value = 0;

    wSrc.connect(wFilter);
    wFilter.connect(wGain);
    wGain.connect(out);
    wSrc.start();

    this.windSource = wSrc;
    this.windFilter = wFilter;
    this.windGain = wGain;
  }

  public setFlightAudio(phase: FlightPhase, altitudeAGL: number, speedMs: number): void {
    if (phase === 'ground' && !this.engineGain) return;
    if (this.muted || this.volume <= 0.001) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      if (this.windGain && this.ctx) {
        this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }
    this.ensureFlightLoops();
    if (!this.ctx || !this.engineGain || !this.windGain || !this.windFilter) return;

    const now = this.ctx.currentTime;
    if (phase === 'aircraft') {
      this.engineGain.gain.setTargetAtTime(0.14, now, 0.25);
      this.windGain.gain.setTargetAtTime(0.05, now, 0.25);
      this.windFilter.frequency.setTargetAtTime(360, now, 0.2);
    } else if (phase === 'freefall') {
      // Plane drone fades with altitude away from cruise; wind roar intensifies
      const planeFade = Math.max(0, Math.min(0.08, (altitudeAGL / 115) * 0.08));
      const windLevel = Math.min(0.28, 0.08 + (speedMs / 46) * 0.2);
      this.engineGain.gain.setTargetAtTime(planeFade, now, 0.35);
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.14);
      this.windFilter.frequency.setTargetAtTime(420 + speedMs * 16, now, 0.12);
    } else if (phase === 'parachute') {
      this.engineGain.gain.setTargetAtTime(0.015, now, 0.4);
      this.windGain.gain.setTargetAtTime(0.08, now, 0.25);
      this.windFilter.frequency.setTargetAtTime(280 + speedMs * 12, now, 0.2);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.18);
      this.windGain.gain.setTargetAtTime(0, now, 0.18);
    }
  }

  public playParachuteOpen(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;

    // Fabric billow pop + riser snap
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.34);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + 0.38);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    oGain.gain.setValueAtTime(0.28, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(oGain);
    oGain.connect(out);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playHeavyLand(): void {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.22);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public dispose(): void {
    try {
      this.engineOscA?.stop();
      this.engineOscB?.stop();
      this.windSource?.stop();
    } catch {
      // Ignore already-stopped audio nodes
    }
    this.engineOscA = null;
    this.engineOscB = null;
    this.engineGain = null;
    this.windSource = null;
    this.windFilter = null;
    this.windGain = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
