/**
 * Romantic Solo Piano & Soft Convergence Chime Synthesizer (Web Audio API)
 * Zero external audio assets required — works offline & on Vercel without 404s.
 */

interface ChordPattern {
  notes: number[]; // MIDI note numbers
  melody: Array<{ midi: number; beat: number; vel: number }>;
}

// Progression in F major / D minor: warm, nostalgic, intimate, hopeful
const PROGRESSION: ChordPattern[] = [
  // Dm9
  {
    notes: [50, 57, 62, 64, 65],
    melody: [
      { midi: 76, beat: 1.5, vel: 0.34 },
      { midi: 74, beat: 3.1, vel: 0.28 },
    ],
  },
  // Bbmaj7
  {
    notes: [46, 53, 58, 62, 65],
    melody: [
      { midi: 72, beat: 1.8, vel: 0.32 },
      { midi: 74, beat: 3.2, vel: 0.3 },
    ],
  },
  // Fmaj9
  {
    notes: [41, 48, 53, 57, 64],
    melody: [
      { midi: 76, beat: 1.4, vel: 0.35 },
      { midi: 79, beat: 2.8, vel: 0.29 },
      { midi: 77, beat: 3.7, vel: 0.24 },
    ],
  },
  // C6add9
  {
    notes: [48, 55, 60, 62, 69],
    melody: [
      { midi: 74, beat: 1.9, vel: 0.3 },
      { midi: 72, beat: 3.3, vel: 0.26 },
    ],
  },
  // Bbmaj7 (phrase B)
  {
    notes: [46, 53, 57, 62, 65],
    melody: [
      { midi: 77, beat: 1.6, vel: 0.31 },
      { midi: 76, beat: 3.0, vel: 0.28 },
    ],
  },
  // Csus4 -> C
  {
    notes: [48, 55, 60, 65, 64],
    melody: [
      { midi: 74, beat: 2.1, vel: 0.28 },
      { midi: 72, beat: 3.5, vel: 0.25 },
    ],
  },
  // Am7
  {
    notes: [45, 52, 57, 60, 64],
    melody: [
      { midi: 76, beat: 1.7, vel: 0.33 },
      { midi: 72, beat: 3.1, vel: 0.27 },
    ],
  },
  // Dm9 (resolve gently)
  {
    notes: [50, 57, 60, 64, 65],
    melody: [
      { midi: 74, beat: 2.2, vel: 0.28 },
      { midi: 69, beat: 3.6, vel: 0.22 },
    ],
  },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createHallImpulse(
  ctx: AudioContext,
  duration = 3.6,
  decay = 2.6
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Smooth envelope with slight pre-delay
      const env = t < 0.012 ? t / 0.012 : Math.pow(1 - t, decay);
      // Lightly low-passed noise for warm velvet hall tail
      const white = Math.random() * 2 - 1;
      last = last * 0.62 + white * 0.38;
      data[i] = last * env * 0.65;
    }
  }
  return impulse;
}

export class RomanticPianoEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private hammerNoiseBuffer: AudioBuffer | null = null;
  private schedulerTimer: number | null = null;
  private barIndex = 0;
  private nextBarTime = 0;
  private isPlaying = false;
  private lastChimeTime = 0;
  private readonly barDurationSec = 4.9;
  private readonly targetVolume = 0.28;

  private ensureContext(): boolean {
    if (this.ctx) return true;
    if (typeof window === 'undefined') return false;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 0.0001;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2150;
      filter.Q.value = 0.55;

      const dry = ctx.createGain();
      dry.gain.value = 0.58;

      const wet = ctx.createGain();
      wet.gain.value = 0.52;

      const convolver = ctx.createConvolver();
      convolver.buffer = createHallImpulse(ctx, 3.8, 2.5);

      filter.connect(dry);
      filter.connect(convolver);
      convolver.connect(wet);

      dry.connect(master);
      wet.connect(master);
      master.connect(ctx.destination);

      // Tiny felt-hammer transient buffer
      const noiseLen = Math.floor(ctx.sampleRate * 0.045);
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const noiseData = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        noiseData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / noiseLen, 3.2);
      }

      this.ctx = ctx;
      this.masterGain = master;
      this.filter = filter;
      this.dryGain = dry;
      this.wetGain = wet;
      this.hammerNoiseBuffer = noiseBuf;
      return true;
    } catch {
      return false;
    }
  }

  private playPianoNote(
    freq: number,
    startTime: number,
    velocity: number,
    duration: number
  ): void {
    const ctx = this.ctx;
    const dest = this.filter;
    if (!ctx || !dest) return;

    const noteGain = ctx.createGain();
    const peak = Math.min(0.28, velocity * 0.24);
    noteGain.gain.setValueAtTime(0.0001, startTime);
    noteGain.gain.linearRampToValueAtTime(peak, startTime + 0.022);
    noteGain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peak * 0.42),
      startTime + 0.45
    );
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    noteGain.connect(dest);

    // Warm fundamental (triangle softly blended with sine)
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);

    const osc1Gain = ctx.createGain();
    osc1Gain.gain.value = 0.56;
    osc1.connect(osc1Gain);
    osc1Gain.connect(noteGain);

    // Pure sine body for fullness
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq, startTime);
    osc2.detune.setValueAtTime(1.8, startTime);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.52;
    osc2.connect(osc2Gain);
    osc2Gain.connect(noteGain);

    // Delicate 2nd harmonic (felt-piano shimmer)
    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 2, startTime);
    osc3.detune.setValueAtTime(-1.4, startTime);

    const osc3Gain = ctx.createGain();
    osc3Gain.gain.setValueAtTime(0.16 * (freq < 600 ? 1 : 0.45), startTime);
    osc3Gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.55);
    osc3.connect(osc3Gain);
    osc3Gain.connect(noteGain);

    osc1.start(startTime);
    osc2.start(startTime);
    osc3.start(startTime);
    osc1.stop(startTime + duration + 0.08);
    osc2.stop(startTime + duration + 0.08);
    osc3.stop(startTime + duration + 0.08);

    // Soft felt hammer thud
    if (this.hammerNoiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.hammerNoiseBuffer;

      const hpFilter = ctx.createBiquadFilter();
      hpFilter.type = 'bandpass';
      hpFilter.frequency.value = Math.min(1800, freq * 2.4);
      hpFilter.Q.value = 1.2;

      const hGain = ctx.createGain();
      hGain.gain.value = velocity * 0.045;

      noise.connect(hpFilter);
      hpFilter.connect(hGain);
      hGain.connect(dest);
      noise.start(startTime);
    }
  }

  private scheduleBar(time: number): void {
    const chord = PROGRESSION[this.barIndex % PROGRESSION.length];
    const barDur = this.barDurationSec;
    const step = 0.54;

    // Gentle left-to-right arpeggio roll with organic rubato jitter
    chord.notes.forEach((midi, idx) => {
      const jitter = (Math.random() - 0.5) * 0.04;
      const offset = idx * step + jitter;
      const vel = idx === 0 ? 0.52 : 0.31 + Math.random() * 0.08;
      const dur = Math.max(2.6, barDur - offset + 1.4);
      this.playPianoNote(midiToFreq(midi), time + Math.max(0, offset), vel, dur);
    });

    // Sparse delicate right-hand melody
    chord.melody.forEach((note) => {
      const beatSec = (note.beat / 4) * barDur + (Math.random() - 0.5) * 0.06;
      const vel = note.vel * (0.9 + Math.random() * 0.2);
      this.playPianoNote(midiToFreq(note.midi), time + beatSec, vel, 3.8);
    });

    this.barIndex = (this.barIndex + 1) % PROGRESSION.length;
  }

  private startScheduler(): void {
    if (this.schedulerTimer !== null || !this.ctx) return;
    this.nextBarTime = this.ctx.currentTime + 0.08;

    const tick = () => {
      if (!this.ctx || !this.isPlaying) return;
      const now = this.ctx.currentTime;
      while (this.nextBarTime < now + 1.2) {
        this.scheduleBar(this.nextBarTime);
        this.nextBarTime += this.barDurationSec;
      }
    };

    tick();
    this.schedulerTimer = window.setInterval(tick, 320);
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  public async start(): Promise<boolean> {
    if (!this.ensureContext() || !this.ctx || !this.masterGain) {
      return false;
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }

    if (this.isPlaying) return true;
    this.isPlaying = true;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(
      Math.max(0.0001, this.masterGain.gain.value),
      now
    );
    this.masterGain.gain.exponentialRampToValueAtTime(
      this.targetVolume,
      now + 1.6
    );

    this.startScheduler();
    return true;
  }

  public pause(): void {
    if (!this.ctx || !this.masterGain || !this.isPlaying) return;
    this.isPlaying = false;
    this.stopScheduler();

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(
      Math.max(0.0001, this.masterGain.gain.value),
      now
    );
    this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
  }

  public async toggle(): Promise<boolean> {
    if (this.isPlaying) {
      this.pause();
      return false;
    }
    return await this.start();
  }

  public getPlaying(): boolean {
    return this.isPlaying;
  }

  /**
   * Subtle crystalline shimmer when particles burst or converge.
   * Respects playback state and throttles so it never feels intrusive.
   */
  public playConvergenceChime(variant: 'burst' | 'settle' | 'finale' = 'settle'): void {
    if (!this.isPlaying || !this.ctx || !this.wetGain || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    if (variant !== 'finale' && now - this.lastChimeTime < 1.6) return;
    this.lastChimeTime = now;

    const freqs =
      variant === 'burst'
        ? [523.25, 659.25] // C5, E5 airy burst
        : variant === 'finale'
        ? [587.33, 698.46, 880, 1046.5] // Dm9/F shimmering chord
        : [880, 1174.66]; // A5, D6 delicate glint

    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.wetGain) return;
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);

      const g = this.ctx.createGain();
      const peak = variant === 'finale' ? 0.055 : variant === 'burst' ? 0.042 : 0.022;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (variant === 'finale' ? 3.8 : 2.1));

      osc.connect(g);
      g.connect(this.wetGain);
      osc.start(t);
      osc.stop(t + 4.0);
    });
  }

  /**
   * Soft moonlight water-droplet note synced to a finger touching the dark lake.
   * Mapped across a serene D minor / F major pentatonic scale so every touch harmonizes.
   */
  public playRippleDrop(xNorm = 0.5): void {
    if (!this.isPlaying || !this.ctx || !this.wetGain || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    if (now - this.lastChimeTime < 0.24) return;
    this.lastChimeTime = now;

    // Gentle high pentatonic notes matching Dm9/Fmaj9 harmony
    const scale = [74, 77, 79, 81, 84, 86, 88]; // D5, F5, G5, A5, C6, D6, E6
    const idx = Math.min(scale.length - 1, Math.max(0, Math.round(xNorm * (scale.length - 1))));
    const freq = midiToFreq(scale[idx]);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    // Tiny subtle pitch settle mimics a water droplet resonance
    osc.frequency.setValueAtTime(freq * 1.015, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.045);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.032, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

    osc.connect(g);
    g.connect(this.wetGain);
    osc.start(now);
    osc.stop(now + 1.45);
  }

  public dispose(): void {
    this.stopScheduler();
    this.isPlaying = false;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.wetGain = null;
    this.dryGain = null;
    this.filter = null;
    this.hammerNoiseBuffer = null;
  }
}
