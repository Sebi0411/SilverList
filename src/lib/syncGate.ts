export type SyncGate = ReturnType<typeof createSyncGate>;

/**
 * Decides when the open list may be reloaded from the server. A reload that lands during a drag or
 * a save would show old data, so it waits until every hold is released.
 *
 * `load` resolves to a function that puts the fresh data on screen, or null if loading failed.
 */
export function createSyncGate(load: () => Promise<(() => void) | null>) {
  let active = false;
  let holds = 0;
  let stale = false;
  let latest = 0;
  let undo: (() => void) | null = null;

  const reload = async () => {
    if (!active) return;
    stale = true;
    if (holds > 0) return;
    const mine = ++latest;
    const apply = await load().catch(() => null);
    if (mine !== latest) return;
    const undoFailedSave = undo;
    undo = null;
    if (apply) {
      stale = false;
      apply();
    } else {
      // Still stale, so the next release or reconnect tries again.
      undoFailedSave?.();
    }
  };

  /** Blocks reloads until the returned function is called. */
  const hold = () => {
    holds += 1;
    latest += 1; // Drop a reload already in flight; `stale` makes it run again on release.
    let released = false;
    return () => {
      if (released) return;
      released = true;
      holds -= 1;
      if (holds === 0 && stale) void reload();
    };
  };

  /**
   * Runs a save with reloads on hold. If it fails, the board is reloaded so that other saves which
   * did land stay on screen; `undoSave` runs only if the server can't be reached (or for local lists).
   */
  const runSave = async <T>(work: () => Promise<T>, undoSave?: () => void): Promise<T> => {
    const release = hold();
    try {
      return await work();
    } catch (err) {
      if (active) {
        stale = true;
        undo ??= undoSave ?? null; // The oldest failed save has the last state known to be saved.
      }
      throw err;
    } finally {
      release();
    }
  };

  const start = () => {
    active = true;
  };

  /** Call when the list is closed: late reloads and undos must not touch the next list. */
  const stop = () => {
    active = false;
    latest += 1;
    stale = false;
    undo = null;
  };

  /** True when the server has changes that are not on screen yet. */
  const isStale = () => stale;

  return { reload, hold, runSave, isStale, start, stop };
}
