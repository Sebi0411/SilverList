export type WheelSoundStyle = 'kalimba' | 'koto' | 'windchime' | 'musicbox' | 'roulette';

export const WHEEL_SOUND_OPTIONS: { id: WheelSoundStyle; label: string }[] = [
  { id: 'kalimba', label: 'Soft Pluck' },
  { id: 'koto', label: 'Koto String' },
  { id: 'windchime', label: 'Glass Chime' },
  { id: 'musicbox', label: 'Music Box' },
  { id: 'roulette', label: 'Roulette Click' },
];

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.08);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

/** Play a clean, consistent single-pitch peg tick in the chosen style. */
export function playWheelTick(
  style: WheelSoundStyle = 'kalimba',
  _speedRatio = 0.5,
): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (style === 'kalimba') {
      // Warm single-pitch kalimba pluck (D5)
      const freq = 587.33;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      const overtone = ctx.createOscillator();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

      const oGain = ctx.createGain();
      oGain.gain.setValueAtTime(0.03, now);
      oGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);

      osc.connect(gain);
      overtone.connect(oGain);
      gain.connect(ctx.destination);
      oGain.connect(ctx.destination);
      osc.start(now);
      overtone.start(now);
      osc.stop(now + 0.095);
      overtone.stop(now + 0.038);
      return;
    }

    if (style === 'koto') {
      // Crisp single-pitch koto string pluck (D5)
      const freq = 587.33;

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 1.01, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.015);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 4.8, now);
      filter.frequency.exponentialRampToValueAtTime(freq * 1.3, now + 0.095);
      filter.Q.setValueAtTime(2.4, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
      return;
    }

    if (style === 'windchime') {
      // Pure single-pitch furin glass chime (D6)
      const freq = 1174.66;

      const fund = ctx.createOscillator();
      fund.type = 'sine';
      fund.frequency.setValueAtTime(freq, now);

      const bell = ctx.createOscillator();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2.756, now);

      const fGain = ctx.createGain();
      fGain.gain.setValueAtTime(0.001, now);
      fGain.gain.linearRampToValueAtTime(0.072, now + 0.003);
      fGain.gain.exponentialRampToValueAtTime(0.0007, now + 0.13);

      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(0.001, now);
      bGain.gain.linearRampToValueAtTime(0.022, now + 0.002);
      bGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.055);

      fund.connect(fGain);
      bell.connect(bGain);
      fGain.connect(ctx.destination);
      bGain.connect(ctx.destination);
      fund.start(now);
      bell.start(now);
      fund.stop(now + 0.14);
      bell.stop(now + 0.06);
      return;
    }

    if (style === 'musicbox') {
      // Crisp single-pitch music-box tine (A5)
      const freq = 880.0;

      const main = ctx.createOscillator();
      main.type = 'sine';
      main.frequency.setValueAtTime(freq, now);

      const sparkle = ctx.createOscillator();
      sparkle.type = 'sine';
      sparkle.frequency.setValueAtTime(freq * 3, now);

      const mGain = ctx.createGain();
      mGain.gain.setValueAtTime(0.001, now);
      mGain.gain.linearRampToValueAtTime(0.085, now + 0.002);
      mGain.gain.exponentialRampToValueAtTime(0.0007, now + 0.095);

      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.028, now);
      sGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.026);

      main.connect(mGain);
      sparkle.connect(sGain);
      mGain.connect(ctx.destination);
      sGain.connect(ctx.destination);
      main.start(now);
      sparkle.start(now);
      main.stop(now + 0.105);
      sparkle.stop(now + 0.03);
      return;
    }

    // 'roulette' — consistent precision dry metallic click
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2800, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.012);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.015);

    const ping = ctx.createOscillator();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(2200, now);
    ping.frequency.exponentialRampToValueAtTime(980, now + 0.015);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.08, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    ping.connect(pGain);
    pGain.connect(ctx.destination);
    ping.start(now);
    ping.stop(now + 0.02);
  } catch {
    // Ignore audio errors if blocked by browser policy
  }
}

/** Celebratory pentatonic chord chime when The Wheel lands on the winner. */
export function playWinnerChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [587.33, 659.25, 880, 1174.66];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + i * 0.065;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.72);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.75);
    });
  } catch {
    // Ignore audio errors
  }
}

/** Dramatic low thud when an entry is knocked out in Elimination mode. */
export function playEliminateSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.24);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  } catch {
    // Ignore audio errors
  }
}
