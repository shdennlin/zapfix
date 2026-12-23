import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHold, HELD_EVENTS } from '../src/core/hold.js';

type Listener = (payload: unknown) => unknown;
/** Vite's client in small: one message at a time, and each waits for its listeners. */
function page() {
  const listeners = new Map<string, Listener[]>();
  const applied: string[] = [];
  let queue = Promise.resolve();
  return {
    applied,
    hot: { on: (event: string, cb: Listener) => void listeners.set(event, [...(listeners.get(event) ?? []), cb]) },
    message(name: string, event = 'vite:beforeUpdate') {
      queue = queue.then(async () => {
        await Promise.allSettled((listeners.get(event) ?? []).map((cb) => cb(null)));
        applied.push(name);
      });
    },
  };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('createHold', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const setup = () => {
    const p = page();
    const waiting: boolean[] = [];
    return { ...p, waiting, hold: createHold(p.hot, (w) => waiting.push(w)) };
  };

  it('lets updates through until it is turned on', async () => {
    const { message, applied, waiting } = setup();
    message('a');
    await settle();
    expect(applied).toEqual(['a']);
    expect(waiting).toEqual([]);
  });

  it('keeps every kind of update back, says once that something waits, and applies all in order when turned off', async () => {
    const { message, applied, waiting, hold } = setup();
    hold.set(true);
    await settle();
    expect(waiting).toEqual([]);
    HELD_EVENTS.forEach((e, i) => message(String(i), e));
    await settle();
    expect(applied).toEqual([]);
    expect(waiting).toEqual([true]);
    hold.set(false);
    await settle();
    expect(applied).toEqual(HELD_EVENTS.map((_, i) => String(i)));
    expect(waiting).toEqual([true, false]);
  });

  it('apply: lets all that waits through at once, then holds again', async () => {
    const { message, applied, waiting, hold } = setup();
    hold.set(true);
    ['a', 'b', 'c'].forEach((m) => message(m));
    await settle();
    hold.apply();
    await settle();
    expect(applied).toEqual(['a', 'b', 'c']);
    await vi.advanceTimersByTimeAsync(1000);
    message('d');
    await settle();
    expect(applied).toEqual(['a', 'b', 'c']);
    expect(waiting).toEqual([true, false, true]);
  });

  it('holds again at once when it is turned on again', async () => {
    const { message, applied, hold } = setup();
    hold.set(true);
    message('a');
    await settle();
    hold.set(false);
    await settle();
    hold.set(true);
    message('b');
    await settle();
    expect(applied).toEqual(['a']);
  });

  it('turning it on twice does not lose what waits', async () => {
    const { message, applied, hold } = setup();
    hold.set(true);
    message('a');
    await settle();
    hold.set(true);
    hold.set(false);
    await settle();
    expect(applied).toEqual(['a']);
  });
});
