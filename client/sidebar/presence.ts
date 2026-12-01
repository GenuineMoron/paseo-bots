import { useEffect, useSyncExternalStore } from "react";

// Whether the Bots sidebar view is on screen. The Bots section at the top of Paseo's sidebar hides
// while it is, so the bots aren't listed twice. Both live in this plugin's client, so a counter
// shared between them is enough.

let shown = 0;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Called by the Bots sidebar view while it's mounted. */
export function useMarkBotsViewShown(): void {
  useEffect(() => {
    shown++;
    notify();
    return () => {
      shown--;
      notify();
    };
  }, []);
}

export function useBotsViewShown(): boolean {
  return useSyncExternalStore(subscribe, () => shown > 0, () => false);
}
