/**
 * Procedural PS2-era Web Audio synthesizer for ONE SHOT (zero external audio files).
 * Features:
 * - Heavy sniper gunshot with multi-tap city/canyon echo tail
 * - Deep bass explosion boom with staggered debris crackle
 * - Formant-filtered zombie groans (distance attenuated)
 * - Tactical radio squelch + rescue confirmation chime
 * - Subtle continuous ambient wind loop
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private breathGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windActive = false;
  private rainNode: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private heartbeatTimer: number | null = null;
  private heartbeatIntensity = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (muted) {
      if (this.breathGain) this.breathGain.gain.setTargetAtTime(0, now, 0.04);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0, now, 0.08);
    } else if (this.windActive) {
      if (this.windGain) this.windGain.gain.setTargetAtTime(0.055, now, 0.25);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0.032, now, 0.25);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && this.windActive && !this.windNode) {
      this.startAmbientWind();
    }
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Slight pink-ish weighting for warmer PS2 audio character
      lastOut = (lastOut + 0.08 * white) / 1.08;
      data[i] = white * 0.65 + lastOut * 1.45;
    }
    return buffer;
  }

  /** Subtle continuous ambient wind loop shaped by a slowly drifting bandpass filter. */
  public startAmbientWind(windSpeed = 2.8): void {
    this.windActive = true;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.windNode && this.windGain && this.windFilter) {
      const targetVol = this.muted ? 0 : Math.min(0.085, 0.03 + windSpeed * 0.008);
      this.windGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.3);
      this.windFilter.frequency.setTargetAtTime(280 + windSpeed * 38, ctx.currentTime, 0.3);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 4.0);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 300 + windSpeed * 36;
    filter.Q.value = 1.65;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.16;
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain).connect(filter.frequency);

    const gain = ctx.createGain();
    const targetVol = this.muted ? 0 : Math.min(0.085, 0.03 + windSpeed * 0.008);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + 0.8);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    lfo.start();

    this.windNode = src;
    this.windFilter = filter;
    this.windGain = gain;
    this.windLfo = lfo;
  }

  public stopAmbientWind(): void {
    this.windActive = false;
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    }
    try {
      this.windNode?.stop();
      this.windLfo?.stop();
    } catch {
      // ignore if already stopped
    }
    this.windNode = null;
    this.windLfo = null;
    this.windGain = null;
    this.windFilter = null;
    this.stopRainAmbience();
  }

  /** Gentle filtered rain hiss bed layered softly underneath city wind. */
  public startRainAmbience(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.rainNode) return;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 3.5);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.72;

    const gain = ctx.createGain();
    const targetVol = this.muted ? 0 : 0.032;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + 0.9);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    this.rainNode = src;
    this.rainGain = gain;
  }

  public stopRainAmbience(): void {
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    }
    try {
      this.rainNode?.stop();
    } catch {
      // ignore if already stopped
    }
    this.rainNode = null;
    this.rainGain = null;
  }

  /** Heavy double lub-dub heartbeat loop intensifying as HP falls below 30%. */
  public setHeartbeatIntensity(intensity: number): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    this.heartbeatIntensity = clamped;
    if (clamped <= 0.02 || this.muted) {
      this.stopHeartbeat();
      return;
    }
    if (this.heartbeatTimer === null && typeof window !== 'undefined') {
      const pulse = () => {
        if (this.heartbeatIntensity <= 0.02 || this.muted) {
          this.stopHeartbeat();
          return;
        }
        this.playHeartbeatThump(this.heartbeatIntensity);
        const intervalMs = Math.round(940 - this.heartbeatIntensity * 430);
        this.heartbeatTimer = window.setTimeout(pulse, intervalMs);
      };
      pulse();
    }
  }

  public stopHeartbeat(): void {
    if (this.heartbeatTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.heartbeatTimer);
    }
    this.heartbeatTimer = null;
  }

  private playHeartbeatThump(intensity: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = 0.14 + intensity * 0.24;

    const beat = (offset: number, startFreq: number, peak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + offset;
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(30, t + 0.15);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.022);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    };

    beat(0, 74, vol);
    beat(0.19, 62, vol * 0.72);
  }

  public playBreathIn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 0.45);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.linearRampToValueAtTime(340, now + 0.45);
    filter.Q.value = 2.5;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    this.breathGain = gain;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.46);
  }

  /** Heavy Call-of-Duty PS2 sniper gunshot with crisp crack + multi-tap city/canyon echo tail. */
  public playRifleShot(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Heavy low chest-punch thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.28);
    oscGain.gain.setValueAtTime(0.62, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);

    // 2. Supersonic breech crack
    const crack = ctx.createBufferSource();
    crack.buffer = this.createNoiseBuffer(ctx, 0.48);
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'lowpass';
    crackFilter.frequency.setValueAtTime(5200, now);
    crackFilter.frequency.exponentialRampToValueAtTime(310, now + 0.44);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.58, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    crack.connect(crackFilter).connect(crackGain).connect(ctx.destination);
    crack.start(now);
    crack.stop(now + 0.48);

    // 3. Multi-tap distant building echo tail (classic PS2 sniper valley slap-back!)
    const echoTaps = [
      { delay: 0.17, vol: 0.24, freq: 1450, dur: 0.42 },
      { delay: 0.38, vol: 0.14, freq: 920, dur: 0.48 },
      { delay: 0.68, vol: 0.075, freq: 580, dur: 0.52 },
    ];
    for (const tap of echoTaps) {
      const t = now + tap.delay;
      const eNoise = ctx.createBufferSource();
      eNoise.buffer = this.createNoiseBuffer(ctx, tap.dur);
      const eFilter = ctx.createBiquadFilter();
      eFilter.type = 'lowpass';
      eFilter.frequency.setValueAtTime(tap.freq, t);
      eFilter.frequency.exponentialRampToValueAtTime(180, t + tap.dur);
      const eGain = ctx.createGain();
      eGain.gain.setValueAtTime(0.001, t);
      eGain.gain.linearRampToValueAtTime(tap.vol, t + 0.025);
      eGain.gain.exponentialRampToValueAtTime(0.001, t + tap.dur);
      eNoise.connect(eFilter).connect(eGain).connect(ctx.destination);
      eNoise.start(t);
      eNoise.stop(t + tap.dur + 0.02);
    }
  }

  public playRopeSnap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playRicochet(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(1320, now);
    osc1.frequency.exponentialRampToValueAtTime(2280, now + 0.08);
    osc1.frequency.exponentialRampToValueAtTime(1480, now + 0.38);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(2640, now);
    osc2.frequency.exponentialRampToValueAtTime(3400, now + 0.12);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.43);
    osc2.stop(now + 0.43);
  }

  public playCrateSmash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 650;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.23);
  }

  /** Deep bass PS2 explosion boom with shockwave sub-drop and falling stone/metal debris crackle. */
  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Massive sub-bass boom drop
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(128, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.92);
    subGain.gain.setValueAtTime(0.75, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.98);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 1.0);

    // 2. Low roar body
    const roar = ctx.createBufferSource();
    roar.buffer = this.createNoiseBuffer(ctx, 1.15);
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.setValueAtTime(2100, now);
    roarFilter.frequency.exponentialRampToValueAtTime(95, now + 1.1);
    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.58, now);
    roarGain.gain.exponentialRampToValueAtTime(0.001, now + 1.12);
    roar.connect(roarFilter).connect(roarGain).connect(ctx.destination);
    roar.start(now);
    roar.stop(now + 1.14);

    // 3. Staggered debris crackle & stone/wood rattle pops
    for (let i = 0; i < 12; i++) {
      const t = now + 0.08 + i * 0.065 + Math.random() * 0.09;
      const pop = ctx.createBufferSource();
      pop.buffer = this.createNoiseBuffer(ctx, 0.08);
      const pFilter = ctx.createBiquadFilter();
      pFilter.type = 'bandpass';
      pFilter.frequency.value = 620 + Math.random() * 1850;
      pFilter.Q.value = 2.4;
      const pGain = ctx.createGain();
      const vol = (0.18 - i * 0.011) * (0.7 + Math.random() * 0.5);
      pGain.gain.setValueAtTime(Math.max(0.02, vol), t);
      pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      pop.connect(pFilter).connect(pGain).connect(ctx.destination);
      pop.start(t);
      pop.stop(t + 0.085);
    }
  }

  public playTargetHit(kind: 'mannequin' | 'robot'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'robot') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(720, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.22);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.16);
    }
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  public playDefeat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [293.66, 261.63, 220.0];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + idx * 0.14;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playFootstep(isRun: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.065);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = (isRun ? 620 : 440) * jitter;

    const gain = ctx.createGain();
    const vol = isRun ? 0.075 : 0.045;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.065);
  }

  public playJump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.11);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playLand(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playCrouch(crouched: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(crouched ? 210 : 155, now);
    osc.frequency.exponentialRampToValueAtTime(crouched ? 130 : 220, now + 0.08);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playScopeClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.035);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playC4Plant(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.setValueAtTime(1880, now + 0.055);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playRocketLaunch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.72);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1260, now + 0.18);
    filter.frequency.exponentialRampToValueAtTime(190, now + 0.68);
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.72);

    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(155, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.24);
    tGain.gain.setValueAtTime(0.42, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    thump.connect(tGain).connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.27);
  }

  /** Eerie PS2 formant-filtered zombie groan (distance-attenuated). */
  public playZombieGroan(distance = 12): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const atten = Math.max(0.04, Math.min(1, 1 - distance / 52));
    if (atten <= 0.05) return;
    const now = ctx.currentTime;
    const dur = 0.65 + Math.random() * 0.45;
    const base = 78 + Math.random() * 28;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 1.15, now);
    osc.frequency.linearRampToValueAtTime(base * 0.88, now + dur * 0.6);
    osc.frequency.exponentialRampToValueAtTime(base * 0.62, now + dur);

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(280, now);
    f1.frequency.linearRampToValueAtTime(210, now + dur);
    f1.Q.value = 3.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(760, now);
    f2.frequency.linearRampToValueAtTime(520, now + dur);
    f2.Q.value = 2.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14 * atten, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(f1).connect(gain);
    osc.connect(f2).connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playZombieHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(205, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.24);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  /** Tactical PS2 radio squelch + warm 3-note civilian rescue chime + click-off. */
  public playRadioRescue(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Opening radio squelch burst
    const sq = ctx.createBufferSource();
    sq.buffer = this.createNoiseBuffer(ctx, 0.075);
    const sqFilter = ctx.createBiquadFilter();
    sqFilter.type = 'bandpass';
    sqFilter.frequency.value = 2200;
    sqFilter.Q.value = 2.2;
    const sqGain = ctx.createGain();
    sqGain.gain.setValueAtTime(0.09, now);
    sqGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    sq.connect(sqFilter).connect(sqGain).connect(ctx.destination);
    sq.start(now);
    sq.stop(now + 0.08);

    // Warm 3-note tactical chime
    const notes = [880, 1174.66, 1318.51];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + 0.06 + idx * 0.085;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.15, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });

    // Closing radio click-off
    const endT = now + 0.42;
    const click = ctx.createOscillator();
    const cGain = ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(1400, endT);
    click.frequency.exponentialRampToValueAtTime(420, endT + 0.03);
    cGain.gain.setValueAtTime(0.05, endT);
    cGain.gain.exponentialRampToValueAtTime(0.001, endT + 0.035);
    click.connect(cGain).connect(ctx.destination);
    click.start(endT);
    click.stop(endT + 0.04);
  }

  /** Crisp Call of Duty tactile hitmarker click (with subtle metallic ping on headshots!). */
  public playHitmarker(isHeadshot = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tick = ctx.createBufferSource();
    tick.buffer = this.createNoiseBuffer(ctx, 0.045);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = isHeadshot ? 3200 : 2100;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isHeadshot ? 0.36 : 0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    tick.connect(filter).connect(gain).connect(ctx.destination);
    tick.start(now);
    tick.stop(now + 0.045);

    if (isHeadshot) {
      const ping = ctx.createOscillator();
      const pGain = ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(1680, now + 0.015);
      ping.frequency.exponentialRampToValueAtTime(1240, now + 0.14);
      pGain.gain.setValueAtTime(0.24, now + 0.015);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      ping.connect(pGain).connect(ctx.destination);
      ping.start(now + 0.015);
      ping.stop(now + 0.17);
    }
  }

  /** Visceral low sub-impact thud when taking nearby blast or zombie swipe damage. */
  public playPlayerHurt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /** Snarling zombie melee claw swipe impact. */
  public playZombieSwipe(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.16);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.15);
    filter.Q.value = 1.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.17);
  }

  /** Tactical CoD Stim Shot audio: mechanical needle click, pressurized serum hiss, and rising adrenaline swell. */
  public playStimHeal(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Crisp mechanical injector snap/click
    const click = ctx.createOscillator();
    const cGain = ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(1650, now);
    click.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    cGain.gain.setValueAtTime(0.18, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    click.connect(cGain).connect(ctx.destination);
    click.start(now);
    click.stop(now + 0.055);

    // 2. Pressurized serum hiss (0.04s -> 0.52s)
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.createNoiseBuffer(ctx, 0.52);
    const hFilter = ctx.createBiquadFilter();
    hFilter.type = 'bandpass';
    hFilter.frequency.setValueAtTime(2800, now + 0.03);
    hFilter.frequency.exponentialRampToValueAtTime(1100, now + 0.48);
    hFilter.Q.value = 1.6;
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.001, now + 0.03);
    hGain.gain.linearRampToValueAtTime(0.26, now + 0.09);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    hiss.connect(hFilter).connect(hGain).connect(ctx.destination);
    hiss.start(now + 0.03);
    hiss.stop(now + 0.54);

    // 3. Rising warm adrenaline relief chord
    const tones = [392, 523.25, 659.25];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + 0.06 + idx * 0.045;
      osc.frequency.setValueAtTime(freq * 0.92, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.24);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.68);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  /** Tactile tactical flashlight tail-cap switch click (brighter double-snap on, deeper single latch off). */
  public playFlashlightClick(on: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const makeSnap = (offset: number, startFreq: number, endFreq: number, vol: number) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.024);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.032);

      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 0.022);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(on ? 3200 : 2100, t);
      filter.Q.value = 2.4;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.85, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
      noise.connect(filter).connect(nGain).connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.024);
    };

    if (on) {
      makeSnap(0, 2250, 760, 0.2);
      makeSnap(0.024, 2950, 1200, 0.16);
    } else {
      makeSnap(0, 1520, 480, 0.19);
    }
  }
}

export const soundEngine = new SoundEngine();
