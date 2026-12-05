/**
 * Web Audio Engine for The Rose Knight (شوالیه رز)
 * Uses a unified Web Audio API graph (AudioContext + GainNodes + AudioBufferSourceNodes)
 * for sample-accurate, seamless looping of:
 *   1. Long calming Celtic/Classic instrumental track (~48s stereo)
 *   2. Parallel long gentle rain + soft crackling fireplace ambient SFX (~36s stereo)
 *   3. Smooth 15% Audio Ducking when letter voiceovers play
 *   4. Door, Wax Break, and Page Turn SFX
 */

const SAMPLE_RATE = 22050;

export const LETTER_VOICEOVER_URLS: Record<1 | 2 | 3, string> = {
  1: '/assets/aistudio/1R_960c8fc8.m4a',
  2: '/assets/aistudio/2r_521b1ab2.m4a',
  3: '/assets/aistudio/3R_ed152223.m4a',
};

function crossfadeLoop(left: Float32Array, right: Float32Array, fadeSamples: number) {
  const n = left.length;
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    const wIn = Math.sin(t * Math.PI * 0.5);
    const wOut = Math.cos(t * Math.PI * 0.5);
    const tailIdx = n - fadeSamples + i;
    const lMixed = left[i] * wIn + left[tailIdx] * wOut;
    const rMixed = right[i] * wIn + right[tailIdx] * wOut;
    left[i] = lMixed;
    right[i] = rMixed;
    left[tailIdx] = lMixed;
    right[tailIdx] = rMixed;
  }
}

function toAudioBuffer(
  ctx: AudioContext,
  left: Float32Array,
  right: Float32Array,
  length: number
): AudioBuffer {
  const buf = ctx.createBuffer(2, length, SAMPLE_RATE);
  buf.getChannelData(0).set(left.subarray(0, length));
  buf.getChannelData(1).set(right.subarray(0, length));
  return buf;
}

/**
 * 36-second parallel stereo ambient track: gentle nocturnal rain + soft crackling fireplace.
 * Seamless equal-power crossfade prevents any cut or loop click.
 */
function createLongRainFireBuffer(ctx: AudioContext): AudioBuffer {
  const duration = 36;
  const total = Math.floor(SAMPLE_RATE * duration);
  const fade = Math.floor(SAMPLE_RATE * 1.8);
  const left = new Float32Array(total + fade);
  const right = new Float32Array(total + fade);

  let lpRainL = 0;
  let lpRainR = 0;
  let hpRainL = 0;
  let hpRainR = 0;
  let prevRainL = 0;
  let prevRainR = 0;
  let fireRumbleL = 0;
  let fireRumbleR = 0;

  for (let i = 0; i < left.length; i++) {
    const t = i / SAMPLE_RATE;
    const n1 = Math.random() * 2 - 1;
    const n2 = Math.random() * 2 - 1;

    // Gentle rain body (filtered soft pink/brown noise)
    lpRainL = lpRainL * 0.87 + n1 * 0.13;
    lpRainR = lpRainR * 0.87 + n2 * 0.13;
    hpRainL = 0.986 * (hpRainL + lpRainL - prevRainL);
    hpRainR = 0.986 * (hpRainR + lpRainR - prevRainR);
    prevRainL = lpRainL;
    prevRainR = lpRainR;

    const rainSwell = 0.82 + 0.18 * Math.sin(t * 0.35) * Math.cos(t * 0.17);
    const rainL = hpRainL * 0.28 * rainSwell;
    const rainR = hpRainR * 0.28 * (1.06 - rainSwell * 0.1);

    // Warm fireplace rumble
    const w1 = Math.random() * 2 - 1;
    const w2 = Math.random() * 2 - 1;
    fireRumbleL = fireRumbleL * 0.978 + w1 * 0.022;
    fireRumbleR = fireRumbleR * 0.978 + w2 * 0.022;
    const flicker = 0.82 + 0.18 * Math.sin(t * 2.7) * Math.cos(t * 1.15);

    left[i] = rainL + fireRumbleL * 1.18 * flicker;
    right[i] = rainR + fireRumbleR * 1.18 * flicker;
  }

  // Organic wood crackles & ember pops distributed across 36s
  const numCrackles = 190;
  for (let c = 0; c < numCrackles; c++) {
    const start = Math.floor(Math.random() * (left.length - 1600));
    const pan = Math.random();
    const amp = 0.07 + Math.random() * 0.2;
    const len = 140 + Math.floor(Math.random() * 440);
    const freq = 950 + Math.random() * 2500;
    const phaseStep = (Math.PI * 2 * freq) / SAMPLE_RATE;
    let phase = 0;

    for (let k = 0; k < len; k++) {
      const env = Math.exp((-k / len) * 6.8);
      phase += phaseStep;
      const grain = (Math.random() * 2 - 1) * 0.62 + Math.sin(phase) * 0.38;
      const sample = grain * env * amp;
      left[start + k] += sample * (1 - pan * 0.45);
      right[start + k] += sample * (0.55 + pan * 0.45);
    }
  }

  // Occasional soft raindrop ticks on windowpane
  const numDrops = 140;
  for (let d = 0; d < numDrops; d++) {
    const start = Math.floor(Math.random() * (left.length - 900));
    const pan = Math.random();
    const freq = 1400 + Math.random() * 1900;
    const len = 260;
    const amp = 0.03 + Math.random() * 0.045;
    for (let k = 0; k < len; k++) {
      const tk = k / SAMPLE_RATE;
      const sample = Math.sin(2 * Math.PI * freq * tk) * Math.exp(-tk * 34) * amp;
      left[start + k] += sample * (1 - pan * 0.6);
      right[start + k] += sample * (0.4 + pan * 0.6);
    }
  }

  crossfadeLoop(left, right, fade);
  return toAudioBuffer(ctx, left, right, total);
}

/**
 * 48-second calming Celtic / Classical arrangement in D Dorian:
 * Warm low strings pad + gentle Baroque/Celtic harp arpeggios + lyrical silver-flute melody.
 */
function createLongCelticClassicBuffer(ctx: AudioContext): AudioBuffer {
  const duration = 48;
  const total = Math.floor(SAMPLE_RATE * duration);
  const fade = Math.floor(SAMPLE_RATE * 2.0);
  const left = new Float32Array(total + fade);
  const right = new Float32Array(total + fade);

  // Smooth phase-accumulated warm strings chord pad (shifts slowly every 6 seconds across 8 phrases)
  const chordRoots = [
    [73.42, 110.0, 146.83, 220.0], // Dm
    [65.41, 130.81, 196.0, 261.63], // C
    [58.27, 116.54, 174.61, 233.08], // Bb
    [55.0, 110.0, 164.81, 220.0], // Am
    [73.42, 110.0, 146.83, 261.63], // Dm7
    [87.31, 130.81, 174.61, 220.0], // F
    [65.41, 130.81, 196.0, 246.94], // Cmaj7
    [55.0, 110.0, 146.83, 220.0], // Asus4 -> Am
  ];

  // Generate warm string pad seamlessly
  const phaseArr = [0, 0, 0, 0];
  for (let i = 0; i < left.length; i++) {
    const t = i / SAMPLE_RATE;
    const sectionPos = (t % duration) / 6.0;
    const idx = Math.floor(sectionPos) % chordRoots.length;
    const nextIdx = (idx + 1) % chordRoots.length;
    const frac = sectionPos - Math.floor(sectionPos);
    // Smooth transition in the last 1.2s of each 6s bar
    const blend = frac > 0.8 ? (frac - 0.8) / 0.2 : 0;

    let padVal = 0;
    const gains = [0.11, 0.08, 0.06, 0.04];
    for (let v = 0; v < 4; v++) {
      const f = chordRoots[idx][v] * (1 - blend) + chordRoots[nextIdx][v] * blend;
      phaseArr[v] += (2 * Math.PI * f) / SAMPLE_RATE;
      padVal += Math.sin(phaseArr[v]) * gains[v];
    }

    const breath = 0.72 + 0.28 * Math.sin(t * 0.42);
    const out = padVal * breath;
    left[i] += out * 0.94;
    right[i] += out * 1.02;
  }

  // Helper to pluck a warm Celtic harp / classical lute note
  const addHarpNote = (timeSec: number, freq: number, amp: number, pan: number, ringSec = 3.4) => {
    const startSample = Math.floor(timeSec * SAMPLE_RATE);
    const noteLen = Math.floor(SAMPLE_RATE * ringSec);
    const w1 = (2 * Math.PI * freq) / SAMPLE_RATE;
    const w2 = w1 * 2;
    const w3 = w1 * 3;
    for (let k = 0; k < noteLen && startSample + k < left.length; k++) {
      const tk = k / SAMPLE_RATE;
      const attack = tk < 0.015 ? tk / 0.015 : 1;
      const decay = Math.exp(-tk * 1.55);
      const wave =
        Math.sin(w1 * k) * 0.72 +
        Math.sin(w2 * k) * 0.2 * Math.exp(-tk * 2.4) +
        Math.sin(w3 * k) * 0.08 * Math.exp(-tk * 4.2);
      const val = wave * attack * decay * amp;
      left[startSample + k] += val * (1 - pan * 0.42);
      right[startSample + k] += val * (0.58 + pan * 0.42);
    }
  };

  // Helper to add gentle lyrical flute/celesta melody note
  const addFluteNote = (timeSec: number, freq: number, durSec: number, amp: number, pan: number) => {
    const startSample = Math.floor(timeSec * SAMPLE_RATE);
    const noteLen = Math.floor(SAMPLE_RATE * durSec);
    let phase = 0;
    for (let k = 0; k < noteLen && startSample + k < left.length; k++) {
      const tk = k / SAMPLE_RATE;
      const norm = tk / durSec;
      const env = Math.sin(norm * Math.PI) * (tk < 0.14 ? tk / 0.14 : 1);
      const vibrato = 1 + 0.004 * Math.sin(2 * Math.PI * 4.8 * tk) * Math.min(1, tk / 0.35);
      phase += (2 * Math.PI * freq * vibrato) / SAMPLE_RATE;
      const tone = Math.sin(phase) * 0.84 + Math.sin(phase * 2) * 0.16;
      const val = tone * env * amp;
      left[startSample + k] += val * (1 - pan * 0.35);
      right[startSample + k] += val * (0.65 + pan * 0.35);
    }
  };

  // 8 six-second Celtic/Classic arpeggio phrases (0s to 48s)
  const barDegrees: number[][] = [
    [146.83, 220.0, 293.66, 349.23, 440.0, 329.63, 293.66, 220.0], // Bar 1: Dm
    [130.81, 196.0, 261.63, 329.63, 392.0, 523.25, 392.0, 329.63], // Bar 2: C
    [116.54, 174.61, 233.08, 293.66, 349.23, 466.16, 349.23, 293.66], // Bar 3: Bb
    [110.0, 164.81, 220.0, 261.63, 329.63, 440.0, 329.63, 220.0], // Bar 4: Am
    [146.83, 220.0, 293.66, 349.23, 523.25, 440.0, 349.23, 293.66], // Bar 5: Dm7
    [174.61, 220.0, 261.63, 349.23, 440.0, 523.25, 440.0, 349.23], // Bar 6: F
    [130.81, 196.0, 261.63, 329.63, 493.88, 523.25, 392.0, 329.63], // Bar 7: Cmaj7
    [110.0, 196.0, 293.66, 329.63, 440.0, 392.0, 329.63, 293.66], // Bar 8: Asus4 -> Dm
  ];

  barDegrees.forEach((notes, barIdx) => {
    const barStart = barIdx * 6.0;
    notes.forEach((freq, step) => {
      const offset = step * 0.72;
      const pan = 0.25 + ((step % 4) / 3) * 0.5;
      addHarpNote(barStart + offset, freq, step === 0 ? 0.19 : 0.15, pan, 3.3);
    });
  });

  // Gentle classical flute melody weaving over Bars 2–8
  const flutePhrase: Array<[number, number, number, number]> = [
    [6.5, 523.25, 2.2, 0.065],
    [9.0, 440.0, 2.4, 0.06],
    [12.4, 587.33, 2.3, 0.065],
    [15.0, 523.25, 1.8, 0.06],
    [17.0, 440.0, 2.2, 0.055],
    [24.5, 587.33, 2.4, 0.065],
    [27.2, 659.25, 2.1, 0.06],
    [30.5, 587.33, 2.3, 0.065],
    [33.2, 523.25, 2.0, 0.06],
    [36.5, 440.0, 2.6, 0.06],
    [40.0, 392.0, 2.0, 0.055],
    [42.6, 440.0, 2.8, 0.065],
  ];

  flutePhrase.forEach(([time, freq, dur, amp], idx) => {
    addFluteNote(time, freq, dur, amp, idx % 2 === 0 ? 0.42 : 0.58);
  });

  crossfadeLoop(left, right, fade);
  return toAudioBuffer(ctx, left, right, total);
}

function createHeavyDoorSfxBuffer(ctx: AudioContext): AudioBuffer {
  const duration = 2.4;
  const total = Math.floor(SAMPLE_RATE * duration);
  const left = new Float32Array(total);
  const right = new Float32Array(total);

  let rumble = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const noise = Math.random() * 2 - 1;
    rumble = rumble * 0.96 + noise * 0.04;

    let latch = 0;
    if (t >= 0.03 && t < 0.25) {
      const lt = t - 0.03;
      latch =
        (Math.sin(2 * Math.PI * 190 * lt) * 0.5 + Math.sin(2 * Math.PI * 420 * lt) * 0.35 + noise * 0.25) *
        Math.exp(-lt * 18) *
        0.55;
    }

    let creak = 0;
    if (t >= 0.2 && t < 2.05) {
      const ct = t - 0.2;
      const env = Math.sin((ct / 1.85) * Math.PI) * Math.exp(-ct * 0.45);
      const baseFreq = 68 + 24 * Math.sin(ct * 3.8);
      const harmonic =
        Math.sin(2 * Math.PI * baseFreq * ct) * 0.5 +
        Math.sin(2 * Math.PI * baseFreq * 2.03 * ct) * 0.3 +
        Math.sin(2 * Math.PI * baseFreq * 3.11 * ct) * 0.2;
      const friction = 0.65 + 0.35 * Math.sin(ct * 26);
      creak = harmonic * env * friction * 0.3;
    }

    const airEnv = Math.sin(Math.min(1, t / 2.2) * Math.PI) * 0.85;
    const sample = latch + creak + rumble * airEnv * 0.9;
    left[i] = Math.max(-0.92, Math.min(0.92, sample * 0.95));
    right[i] = Math.max(-0.92, Math.min(0.92, sample * 1.02));
  }

  return toAudioBuffer(ctx, left, right, total);
}

function createWaxBreakSfxBuffer(ctx: AudioContext): AudioBuffer {
  const duration = 0.82;
  const total = Math.floor(SAMPLE_RATE * duration);
  const left = new Float32Array(total);
  const right = new Float32Array(total);

  let lp = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const noise = Math.random() * 2 - 1;
    lp = lp * 0.72 + noise * 0.28;

    let snap = 0;
    if (t >= 0.04 && t < 0.2) {
      const st = t - 0.04;
      snap = (noise * 0.65 + Math.sin(2 * Math.PI * 1350 * st) * 0.35) * Math.exp(-st * 36) * 0.6;
    }

    let rustle = 0;
    if (t >= 0.14) {
      const rt = t - 0.14;
      rustle = lp * Math.sin(Math.min(1, rt / 0.68) * Math.PI) * 0.42;
    }

    const s = snap + rustle;
    left[i] = s * 0.95;
    right[i] = s * 1.05;
  }

  return toAudioBuffer(ctx, left, right, total);
}

function createPageTurnSfxBuffer(ctx: AudioContext): AudioBuffer {
  const duration = 0.38;
  const total = Math.floor(SAMPLE_RATE * duration);
  const left = new Float32Array(total);
  const right = new Float32Array(total);

  let lp = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const noise = Math.random() * 2 - 1;
    lp = lp * 0.78 + noise * 0.22;
    const env = Math.sin((t / duration) * Math.PI);
    const s = lp * env * 0.42;
    left[i] = s * (1 - (t / duration) * 0.25);
    right[i] = s * (0.75 + (t / duration) * 0.25);
  }

  return toAudioBuffer(ctx, left, right, total);
}

class SanctuaryAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private bgmBuffer: AudioBuffer | null = null;
  private ambientBuffer: AudioBuffer | null = null;
  private doorBuffer: AudioBuffer | null = null;
  private waxBuffer: AudioBuffer | null = null;
  private pageTurnBuffer: AudioBuffer | null = null;

  private bgmSource: AudioBufferSourceNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;

  private ambientStarted = false;
  private muted = false;
  private duckingActive = false;
  private voiceoversPreloaded = false;
  private preloadedAudioEls: HTMLAudioElement[] = [];

  private targetVolumes = {
    celtic: 0.42,
    ambient: 0.34,
  };

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      const master = ctx.createGain();
      const duck = ctx.createGain();
      const bgm = ctx.createGain();
      const ambient = ctx.createGain();
      const sfx = ctx.createGain();

      master.gain.value = this.muted ? 0 : 1;
      duck.gain.value = this.duckingActive ? 0.15 : 1;
      bgm.gain.value = 0;
      ambient.gain.value = 0;
      sfx.gain.value = 1;

      bgm.connect(duck);
      ambient.connect(duck);
      duck.connect(master);
      sfx.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.duckGain = duck;
      this.bgmGain = bgm;
      this.ambientGain = ambient;
      this.sfxGain = sfx;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  private ensureSfxBuffers(ctx: AudioContext) {
    if (!this.pageTurnBuffer) this.pageTurnBuffer = createPageTurnSfxBuffer(ctx);
    if (!this.waxBuffer) this.waxBuffer = createWaxBreakSfxBuffer(ctx);
    if (!this.doorBuffer) this.doorBuffer = createHeavyDoorSfxBuffer(ctx);
  }

  private ensureAmbientBuffers(ctx: AudioContext) {
    if (!this.bgmBuffer) this.bgmBuffer = createLongCelticClassicBuffer(ctx);
    if (!this.ambientBuffer) this.ambientBuffer = createLongRainFireBuffer(ctx);
  }

  private playOneShot(buffer: AudioBuffer | null, gainVal = 1) {
    if (!this.ctx || !this.sfxGain || !buffer || this.muted) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = gainVal;
    src.connect(gain);
    gain.connect(this.sfxGain);
    src.start();
  }

  /**
   * Triggered passively on first interaction on Scene 1 to start seamless looping
   * Celtic/Classic BGM and parallel Rain + Fireplace SFX.
   */
  public async unlockAndEnterSanctuary(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Browser will resume on next user tap
      }
    }

    this.ensureSfxBuffers(ctx);

    if (this.ambientStarted) return;

    this.ensureAmbientBuffers(ctx);

    if (this.bgmBuffer && this.bgmGain && !this.bgmSource) {
      const bgmSrc = ctx.createBufferSource();
      bgmSrc.buffer = this.bgmBuffer;
      bgmSrc.loop = true;
      bgmSrc.connect(this.bgmGain);
      bgmSrc.start(0);
      this.bgmSource = bgmSrc;
    }

    if (this.ambientBuffer && this.ambientGain && !this.ambientSource) {
      const ambSrc = ctx.createBufferSource();
      ambSrc.buffer = this.ambientBuffer;
      ambSrc.loop = true;
      ambSrc.connect(this.ambientGain);
      ambSrc.start(0);
      this.ambientSource = ambSrc;
    }

    this.ambientStarted = true;

    const now = ctx.currentTime;
    if (this.bgmGain) {
      this.bgmGain.gain.setValueAtTime(0, now);
      this.bgmGain.gain.setTargetAtTime(this.targetVolumes.celtic, now, 0.75);
    }
    if (this.ambientGain) {
      this.ambientGain.gain.setValueAtTime(0, now);
      this.ambientGain.gain.setTargetAtTime(this.targetVolumes.ambient, now, 0.65);
    }

    if (!this.muted) {
      this.playOneShot(this.doorBuffer, 0.68);
    }
  }

  /**
   * Adjust ambient balance gently per scene without restarting loops.
   */
  public setSceneMix(sceneId: number) {
    if (sceneId === 1) {
      this.targetVolumes = { celtic: 0.36, ambient: 0.38 };
    } else if (sceneId >= 2 && sceneId <= 5) {
      this.targetVolumes = { celtic: 0.44, ambient: 0.34 };
    } else {
      this.targetVolumes = { celtic: 0.48, ambient: 0.26 };
    }

    if (!this.ctx || !this.ambientStarted) return;
    const now = this.ctx.currentTime;
    this.bgmGain?.gain.setTargetAtTime(this.targetVolumes.celtic, now, 0.45);
    this.ambientGain?.gain.setTargetAtTime(this.targetVolumes.ambient, now, 0.45);
  }

  /**
   * Smoothly duck background BGM and Rain/Fire SFX down to 15% while a letter voiceover plays,
   * and restore seamlessly back to normal volume when paused or finished.
   */
  public setVoiceoverDucking(active: boolean) {
    this.duckingActive = active;
    const ctx = this.ctx;
    if (!ctx || !this.duckGain) return;
    const now = ctx.currentTime;
    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setTargetAtTime(active ? 0.15 : 1.0, now, active ? 0.14 : 0.28);
  }

  public playWaxBreak() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    this.ensureSfxBuffers(ctx);
    this.playOneShot(this.waxBuffer, 0.65);
  }

  public playPageTurn() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    this.ensureSfxBuffers(ctx);
    this.playOneShot(this.pageTurnBuffer, 0.55);
  }

  /**
   * Warm browser cache for the 3 letter voiceovers so page switching never freezes or buffers.
   */
  public preloadVoiceovers() {
    if (this.voiceoversPreloaded || typeof window === 'undefined') return;
    this.voiceoversPreloaded = true;
    const urls = Object.values(LETTER_VOICEOVER_URLS);
    this.preloadedAudioEls = urls.map((url) => {
      const el = new Audio();
      el.preload = 'auto';
      el.src = url;
      el.load();
      return el;
    });
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return this.muted;
    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.12);
    return this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public dispose() {
    try {
      this.bgmSource?.stop();
      this.ambientSource?.stop();
    } catch {
      // Ignore already-stopped nodes
    }
    this.bgmSource = null;
    this.ambientSource = null;
    this.ambientStarted = false;
    this.preloadedAudioEls.forEach((el) => {
      el.pause();
      el.removeAttribute('src');
      el.load();
    });
    this.preloadedAudioEls = [];
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const audioEngine = new SanctuaryAudioEngine();
