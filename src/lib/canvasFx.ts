export type CanvasBurstVariant = 's-tier' | 'tier' | 'f-tier' | 'wheel-win' | 'mode-shift';

export interface CanvasBurstPayload {
  x: number;
  y: number;
  color?: string;
  variant: CanvasBurstVariant;
}

type BurstListener = (payload: CanvasBurstPayload) => void;

const listeners = new Set<BurstListener>();

export function subscribeCanvasBurst(fn: BurstListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitCanvasBurst(payload: CanvasBurstPayload): void {
  for (const fn of listeners) {
    fn(payload);
  }
}
