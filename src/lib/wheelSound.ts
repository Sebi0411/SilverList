export type WheelSoundStyle = 'kalimba' | 'koto' | 'windchime' | 'musicbox' | 'roulette';

export const WHEEL_SOUND_KEY = 'silverlist_wheel_sound_v1';
export const SOUND_MUTED_KEY = 'silverlist_sound_muted_v1';

export const WHEEL_SOUND_OPTIONS: { id: WheelSoundStyle; label: string }[] = [
  { id: 'kalimba', label: 'Soft Pluck' },
  { id: 'koto', label: 'Koto String' },
  { id: 'windchime', label: 'Glass Chime' },
  { id: 'musicbox', label: 'Music Box' },
  { id: 'roulette', label: 'Roulette Click' },
];

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
const muteListeners = new Set<(muted: boolean) => void>();

export function getSelectedWheelSoundStyle(): WheelSoundStyle {
  try {
    const saved = localStorage.getItem(WHEEL_SOUND_KEY) as WheelSoundStyle | null;
    if (saved && WHEEL_SOUND_OPTIONS.some((o) => o.id === saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'kalimba';
}

export function setSelectedWheelSoundStyle(style: WheelSoundStyle): void {
  try {
    localStorage.setItem(WHEEL_SOUND_KEY, style);
  } catch {
    // Ignore storage errors
  }
}

export function isSoundMuted(): boolean {
  try {
    return localStorage.getItem(SOUND_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(SOUND_MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
  muteListeners.forEach((fn) => fn(muted));
}

export function subscribeSoundMuted(listener: (muted: boolean) => void): () => void {
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}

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
  style: WheelSoundStyle = getSelectedWheelSoundStyle(),
  _speedRatio = 0.5,
): void {
  if (isSoundMuted()) return;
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

/** Celebratory pentatonic chord chime when The Wheel or Roulette lands on the winner. */
export function playWinnerChime(): void {
  if (isSoundMuted()) return;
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
  if (isSoundMuted()) return;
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

/**
 * Tactile Edo wood/pentatonic placement cues when slotting an anime into a tier or unranking it.
 * Tuned to D Yo-pentatonic so every interaction harmonizes with The Wheel and Shrine audio.
 */
export function playTierDrop(kind: 'top' | 'normal' | 'bottom' | 'unrank'): void {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (kind === 'top') {
      // S-Tier: luminous 3-note ascending D-pentatonic shimmer (D5 -> A5 -> D6)
      const notes = [587.33, 880.0, 1174.66];
      notes.forEach((freq, i) => {
        const start = now + i * 0.048;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        const oGain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, start);

        const peak = i === 2 ? 0.085 : 0.072;
        gain.gain.setValueAtTime(0.0008, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0006, start + (i === 2 ? 0.46 : 0.3));

        oGain.gain.setValueAtTime(0.0005, start);
        oGain.gain.linearRampToValueAtTime(0.018, start + 0.006);
        oGain.gain.exponentialRampToValueAtTime(0.0005, start + 0.12);

        osc.connect(gain);
        overtone.connect(oGain);
        gain.connect(ctx.destination);
        oGain.connect(ctx.destination);
        osc.start(start);
        overtone.start(start);
        osc.stop(start + 0.48);
        overtone.stop(start + 0.14);
      });
      return;
    }

    if (kind === 'bottom') {
      // Bottom / F-Tier: short, muted low wooden thud (G3 -> D3)
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(196.0, now);
      osc.frequency.exponentialRampToValueAtTime(110.0, now + 0.14);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(460, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);

      // Subtle dry wooden contact transient
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(640, now);
      bp.Q.setValueAtTime(2.0, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.065, now);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.024);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.028);
      return;
    }

    if (kind === 'unrank') {
      // Unranking: soft descending 2-step wooden return (A4 -> D4)
      [440.0, 293.66].forEach((freq, i) => {
        const start = now + i * 0.042;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0008, start);
        gain.gain.linearRampToValueAtTime(0.052, start + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.12);
      });
      return;
    }

    // Standard tier: crisp shogi-tile wooden placement "tok"
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(587.33, now);
    body.frequency.exponentialRampToValueAtTime(493.88, now + 0.045);
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.072, now + 0.004);
    bGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.078);
    body.connect(bGain);
    bGain.connect(ctx.destination);
    body.start(now);
    body.stop(now + 0.085);

    const wood = ctx.createBufferSource();
    wood.buffer = getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.Q.setValueAtTime(2.5, now);
    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.1, now);
    wGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.018);
    wood.connect(bp);
    bp.connect(wGain);
    wGain.connect(ctx.destination);
    wood.start(now);
    wood.stop(now + 0.022);
  } catch {
    // Ignore audio errors
  }
}

/** Quick 5-note D Yo-pentatonic koto cascade when auto-arranging tiers by score. */
export function playCascadeArrange(): void {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [293.66, 329.63, 392.0, 440.0, 587.33];
    notes.forEach((freq, i) => {
      const start = now + i * 0.044;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 4.5, start);
      filter.frequency.exponentialRampToValueAtTime(freq * 1.4, start + 0.24);

      gain.gain.setValueAtTime(0.0008, start);
      gain.gain.linearRampToValueAtTime(0.068, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.28);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  } catch {
    // Ignore audio errors
  }
}

/** Warm two-note pentatonic arrival chime when an AniList import finishes. */
export function playImportSuccess(): void {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [440.0, 587.33].forEach((freq, i) => {
      const start = now + i * 0.072;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0008, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  } catch {
    // Ignore audio errors
  }
}

/** Crisp wooden pop when tossing an anime onto or removing it from The Wheel. */
export function playWheelEntryToggle(added: boolean): void {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    if (added) {
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(880.0, now + 0.032);
    } else {
      osc.frequency.setValueAtTime(440.0, now);
      osc.frequency.exponentialRampToValueAtTime(293.66, now + 0.038);
    }

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(added ? 0.056 : 0.044, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.072);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.078);
  } catch {
    // Ignore audio errors
  }
}

/** Brief 3-tap bamboo card-fan flutter when shuffling Wheel entries. */
export function playShuffleRiff(): void {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [587.33, 659.25, 880.0].forEach((freq, i) => {
      const start = now + i * 0.038;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0008, start);
      gain.gain.linearRampToValueAtTime(0.048, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.06);
    });
  } catch {
    // Ignore audio errors
  }
}

/** Whisper-quiet wooden tap for top-level tab switches. */
export function playTabSwitch(): void {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(493.88, now + 0.025);
    gain.gain.setValueAtTime(0.0006, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  } catch {
    // Ignore audio errors
  }
}
