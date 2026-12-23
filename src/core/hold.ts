/** The part of `import.meta.hot` that is used here. */
export interface Hot {
  on(event: string, cb: (payload: unknown) => unknown): void;
}

/** What Vite says just before it changes or reloads the page. */
export const HELD_EVENTS = ['vite:beforeUpdate', 'vite:beforeFullReload', 'vite:beforePrune', 'vite:error', 'vite:ws:disconnect'] as const;

/**
 * Keeps Vite's updates back while a person is picking or writing. Since 6.3 Vite's client handles one message
 * at a time and awaits the listeners of these events, so a listener that returns a pending promise keeps that
 * message, and all behind it, waiting. This is how Vite works and not something it promises: the plugin looks
 * for it in the running client before it hands over `hot` (see vite/index.ts), and test/e2e/hold.e2e.mjs
 * fails when it stops working.
 */
export function createHold(hot: Hot, onWaiting: (waiting: boolean) => void, quietMs = 300) {
  let on = false;
  let gate: { promise: Promise<void>; open: () => void } | null = null;
  // Set while apply() lets the queue run: the messages arrive one after the other, not all at once.
  let passing: ReturnType<typeof setTimeout> | undefined;

  const open = () => {
    if (!gate) return;
    const { open } = gate;
    gate = null;
    onWaiting(false);
    open();
  };
  const pass = () => {
    clearTimeout(passing);
    passing = setTimeout(() => (passing = undefined), quietMs);
  };

  for (const event of HELD_EVENTS) {
    hot.on(event, () => {
      if (passing !== undefined) return pass();
      if (!on) return;
      if (!gate) {
        let open = () => {};
        gate = { promise: new Promise<void>((resolve) => (open = resolve)), open: () => open() };
        onWaiting(true);
      }
      return gate.promise;
    });
  }

  return {
    /** Off applies what waits. */
    set(next: boolean) {
      on = next;
      if (!on) open();
    },
    /** Applies what waits now, and goes on holding once that is done. */
    apply() {
      pass();
      open();
    },
  };
}
