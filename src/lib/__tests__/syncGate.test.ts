import { describe, expect, it } from 'vitest';
import { createSyncGate } from '../syncGate';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A tiny board: `server` is what is saved, `screen` is what the user sees. */
function setup() {
  const board = { server: 'start', screen: 'start', online: true, loads: 0 };
  const gate = createSyncGate(async () => {
    board.loads += 1;
    const seen = board.server;
    await settle();
    return board.online ? () => void (board.screen = seen) : null;
  });
  gate.start();
  return { board, gate };
}

function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createSyncGate', () => {
  it('waits for a drag to end before showing a friend\'s change', async () => {
    const { board, gate } = setup();
    const endDrag = gate.hold();
    board.server = 'friend';
    void gate.reload();
    await settle();
    expect(board).toMatchObject({ screen: 'start', loads: 0 });

    endDrag();
    endDrag(); // releasing twice is harmless
    await settle();
    expect(board).toMatchObject({ screen: 'friend', loads: 1 });
  });

  it('drops a reload that started before a save and repeats it afterwards', async () => {
    const { board, gate } = setup();
    void gate.reload(); // reads 'start'
    const save = deferred();
    board.screen = 'mine';
    const saving = gate.runSave(() => save.promise);
    await settle();
    expect(board.screen).toBe('mine');

    board.server = 'mine';
    save.resolve();
    await saving;
    await settle();
    expect(board).toMatchObject({ screen: 'mine', loads: 2 });
  });

  it('keeps a later move that was saved when an earlier save fails', async () => {
    const { board, gate } = setup();
    const first = deferred();
    const second = deferred();
    const one = gate.runSave(() => first.promise, () => void (board.screen = 'start'));
    const two = gate.runSave(() => second.promise, () => void (board.screen = 'move 1'));
    board.screen = 'move 1 + 2';
    board.server = 'move 2';
    second.resolve();
    await two;
    first.reject(new Error('failed'));
    await expect(one).rejects.toThrow('failed');
    await settle();
    expect(board.screen).toBe('move 2');
  });

  it('goes back to the last saved state when the server cannot be reached', async () => {
    const { board, gate } = setup();
    board.online = false;
    const fail = () => Promise.reject(new Error('offline'));
    board.screen = 'move 1 + 2';
    const one = gate.runSave(fail, () => void (board.screen = 'start'));
    const two = gate.runSave(fail, () => void (board.screen = 'move 1'));
    await Promise.allSettled([one, two]);
    await settle();
    expect(board.screen).toBe('start');
  });

  it('never touches the board after the list is closed', async () => {
    const { board, gate } = setup();
    void gate.reload();
    const save = deferred();
    const saving = gate.runSave(() => save.promise, () => void (board.screen = 'old list'));
    gate.stop();
    board.screen = 'new list';
    save.reject(new Error('failed'));
    await expect(saving).rejects.toThrow('failed');
    await settle();
    expect(board.screen).toBe('new list');
  });
});
