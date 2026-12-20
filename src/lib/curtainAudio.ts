let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function getNoise(c: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const len = Math.floor(c.sampleRate * 0.06);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

/** Iconic Kabuki theater wooden clapper (hyōshigi) double-clack as the curtain parts. */
export function playKabukiCurtainClack(): void {
  try {
    const c = getCtx();
    if (!c) return;

    const triggerClack = (offsetSec: number, gainScale: number) => {
      const now = c.currentTime + offsetSec;
      // Resonant hardwood partials
      const partials = [1120, 2410, 3680];
      partials.forEach((freq, idx) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.09);

        const amp = (idx === 0 ? 0.14 : idx === 1 ? 0.07 : 0.03) * gainScale;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(amp, now + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0006, now + (idx === 0 ? 0.12 : 0.06));

        osc.connect(g);
        g.connect(c.destination);
        osc.start(now);
        osc.stop(now + 0.14);
      });

      // Crisp woody attack transient
      const n = c.createBufferSource();
      n.buffer = getNoise(c);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100, now);
      bp.Q.setValueAtTime(2.6, now);
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.16 * gainScale, now);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.022);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(c.destination);
      n.start(now);
      n.stop(now + 0.03);
    };

    triggerClack(0.04, 0.85);
    triggerClack(0.28, 1.0);
  } catch {
    // Ignore autoplay restrictions
  }
}

/**
 * Serene generative Japanese pentatonic koto & warm ambient pad loop for Curtain Call.
 * Uses Yo-pentatonic in Silver Soul mode and darker Hirajōshi scale in Yoshiwara Yato mode.
 */
export class CurtainAmbientScore {
  private timer: number | null = null;
  private step = 0;
  private running = false;
  private yatoMode = false;

  // Silver Soul: luminous D Yo-pentatonic (D4, E4, G4, A4, B4, D5, E5, A5)
  private readonly SILVER_SCALE = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 880.0];
  // Yoshiwara Yato: dramatic D Hirajōshi (D4, Eb4, G4, A4, Bb4, D5, Eb5, A5)
  private readonly YATO_SCALE = [293.66, 311.13, 392.0, 440.0, 466.16, 587.33, 622.25, 880.0];
  private readonly PATTERN = [0, 3, 5, 4, 2, 5, 6, 3, 0, 2, 7, 5, 3, 4, 1, 3];

  public setYatoMode(yato: boolean) {
    this.yatoMode = yato;
  }

  public start(yatoMode: boolean) {
    this.yatoMode = yatoMode;
    if (this.running) return;
    this.running = true;
    this.scheduleNext(180);
  }

  public stop() {
    this.running = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(delayMs: number) {
    if (!this.running) return;
    this.timer = window.setTimeout(() => {
      if (!this.running) return;
      this.playBeat();
      // Gentle breathing tempo (~620–880ms between notes)
      const nextDelay = this.step % 4 === 0 ? 860 : 580 + Math.floor(Math.random() * 140);
      this.scheduleNext(nextDelay);
    }, delayMs);
  }

  private playBeat() {
    try {
      const c = getCtx();
      if (!c) return;

      const scale = this.yatoMode ? this.YATO_SCALE : this.SILVER_SCALE;
      const idx = this.PATTERN[this.step % this.PATTERN.length];
      const freq = scale[idx];
      const now = c.currentTime;

      // Soft plucked koto note
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const overtone = c.createOscillator();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, now);

      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 4.5, now);
      filter.frequency.exponentialRampToValueAtTime(freq * 1.3, now + 0.9);

      const g = c.createGain();
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(0.055, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 1.4);

      const og = c.createGain();
      og.gain.setValueAtTime(0.0005, now);
      og.gain.linearRampToValueAtTime(0.016, now + 0.008);
      og.gain.exponentialRampToValueAtTime(0.0004, now + 0.45);

      osc.connect(filter);
      filter.connect(g);
      g.connect(c.destination);

      overtone.connect(og);
      og.connect(c.destination);

      osc.start(now);
      overtone.start(now);
      osc.stop(now + 1.45);
      overtone.stop(now + 0.5);

      // Every 4 beats, bloom a deep serene drone fifth underneath (D3 + A3)
      if (this.step % 4 === 0) {
        [146.83, 220.0].forEach((padFreq) => {
          const pOsc = c.createOscillator();
          pOsc.type = 'sine';
          pOsc.frequency.setValueAtTime(padFreq, now);
          const pg = c.createGain();
          pg.gain.setValueAtTime(0.0004, now);
          pg.gain.linearRampToValueAtTime(0.022, now + 0.7);
          pg.gain.exponentialRampToValueAtTime(0.0004, now + 2.8);
          pOsc.connect(pg);
          pg.connect(c.destination);
          pOsc.start(now);
          pOsc.stop(now + 2.9);
        });
      }

      this.step += 1;
    } catch {
      // Ignore audio errors
    }
  }
}
