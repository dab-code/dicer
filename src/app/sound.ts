// Synthesized dice "clack": a short burst of band-passed noise. No audio files.
// The AudioContext is created/resumed only from unlock(), which the caller
// runs on a user gesture (browser autoplay rule).

const MAX_VOICES = 8;
const NOISE_SEC = 0.25;

export interface DiceSound {
  /** Create or resume the AudioContext. Call from a user gesture handler. */
  unlock(): void;
  setEnabled(on: boolean): void;
  /** Play one impact. strength 0..1. */
  clack(strength: number): void;
}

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
    master.gain.value = 0.6;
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
      const t = ctx.currentTime;
      const jitter = 0.85 + Math.random() * 0.3; // per-hit variation

      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.playbackRate.value = jitter;

      // harder hits are brighter and louder
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = (1400 + strength * 3200) * jitter;
      filter.Q.value = 2.5 + Math.random() * 3;

      const gain = ctx.createGain();
      const peak = 0.08 + strength * strength * 0.9;
      const decay = 0.035 + strength * 0.05;
      gain.gain.setValueAtTime(peak, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);

      src.connect(filter).connect(gain).connect(master);
      voices++;
      src.onended = () => {
        voices--;
        gain.disconnect();
      };
      src.start(t, Math.random() * (NOISE_SEC - 0.1), decay + 0.01);
    },
  };
}
