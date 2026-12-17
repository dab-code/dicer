// Synthesized dice "tap": soft low-passed noise plus a short low thump, like a
// plastic die on felt or wood. No audio files.
// The AudioContext is created/resumed only from unlock(), which the caller
// runs on a user gesture (browser autoplay rule).

// --- Tuning values. Change these numbers to retune the sound. ---
const MAX_VOICES = 8;
const MASTER_GAIN = 0.6;
const NOISE_SEC = 0.25; // length of the shared noise buffer

// Shared envelope
const ATTACK_SEC = 0.002; // linear ramp up, no click transient
const END_LEVEL = 0.0001; // exponential decay target

// Noise layer: only a quiet, soft attack under the body. Band-pass with low Q: no ringing.
const NOISE_CENTER_MIN_HZ = 600; // strength 0
const NOISE_CENTER_MAX_HZ = 1300; // strength 1 (a little brighter)
const NOISE_Q_MIN = 0.5;
const NOISE_Q_MAX = 0.9;
const NOISE_DECAY_MIN_SEC = 0.015; // strength 0
const NOISE_DECAY_MAX_SEC = 0.025; // strength 1
const NOISE_PEAK_MIN = 0.015; // strength 0 (quiet)
const NOISE_PEAK_RANGE = 0.2; // added at strength 1, scaled by VOLUME_CURVE

// Body layer (the "dook"): main part of the hit. Round sine knock, energy
// at 300-550 Hz so phone speakers (weak below 200 Hz) reproduce it.
const BODY_START_MIN_HZ = 460; // strength 0
const BODY_START_MAX_HZ = 540; // strength 1
const BODY_END_HZ = 280; // pitch drops fast to this
const BODY_PITCH_DROP_SEC = 0.025;
const BODY_DECAY_SEC = 0.05;
const BODY_PEAK_MIN = 0.1;
const BODY_PEAK_RANGE = 0.8;

// Strength to volume. 1 is linear, 2 is quadratic (light hits very quiet).
const VOLUME_CURVE = 1.6;
// Per-hit random variation: pitch/band factor is 1 +/- JITTER.
const JITTER = 0.15;
// Hit length cap, so noise start() and oscillator stop() end together.
const HIT_SEC = 0.07;

export interface DiceSound {
  /** Create or resume the AudioContext. Call from a user gesture handler. */
  unlock(): void;
  setEnabled(on: boolean): void;
  /** Play one impact. strength 0..1. */
  clack(strength: number): void;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function createDiceSound(): DiceSound {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let enabled = true;
  let voices = 0;

  function setup(): void {
    const Ctor = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = MASTER_GAIN;
    // light compression so many simultaneous hits do not clip
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * NOISE_SEC), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  return {
    unlock() {
      if (!enabled) return;
      try {
        if (!ctx) setup();
        if (ctx && ctx.state === 'suspended') void ctx.resume();
      } catch {
        // audio is best-effort
      }
    },

    setEnabled(on) {
      enabled = on;
    },

    clack(strength) {
      if (!enabled || !ctx || !master || !noise || ctx.state !== 'running') return;
      if (voices >= MAX_VOICES) return;
      const s = Math.min(1, Math.max(0, strength));
      const t = ctx.currentTime;
      const jitter = 1 - JITTER + Math.random() * 2 * JITTER; // per-hit variation
      const vol = Math.pow(s, VOLUME_CURVE);

      // noise layer: strength changes mostly volume, a little brightness
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.playbackRate.value = jitter;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = lerp(NOISE_CENTER_MIN_HZ, NOISE_CENTER_MAX_HZ, s) * jitter;
      filter.Q.value = lerp(NOISE_Q_MIN, NOISE_Q_MAX, Math.random());

      const noiseDecay = lerp(NOISE_DECAY_MIN_SEC, NOISE_DECAY_MAX_SEC, s);
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(END_LEVEL, t);
      noiseGain.gain.linearRampToValueAtTime(NOISE_PEAK_MIN + vol * NOISE_PEAK_RANGE, t + ATTACK_SEC);
      noiseGain.gain.exponentialRampToValueAtTime(END_LEVEL, t + ATTACK_SEC + noiseDecay);

      // body layer: pitched knock with fast pitch drop (main part)
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(lerp(BODY_START_MIN_HZ, BODY_START_MAX_HZ, s) * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(BODY_END_HZ * jitter, t + BODY_PITCH_DROP_SEC);

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(END_LEVEL, t);
      bodyGain.gain.linearRampToValueAtTime(BODY_PEAK_MIN + vol * BODY_PEAK_RANGE, t + ATTACK_SEC);
      bodyGain.gain.exponentialRampToValueAtTime(END_LEVEL, t + ATTACK_SEC + BODY_DECAY_SEC);

      src.connect(filter).connect(noiseGain).connect(master);
      osc.connect(bodyGain).connect(master);
      voices++;
      src.onended = () => {
        voices--;
        filter.disconnect();
        noiseGain.disconnect();
      };
      osc.onended = () => {
        bodyGain.disconnect();
      };
      src.start(t, Math.random() * (NOISE_SEC - HIT_SEC), HIT_SEC);
      osc.start(t);
      osc.stop(t + HIT_SEC);
    },
  };
}
