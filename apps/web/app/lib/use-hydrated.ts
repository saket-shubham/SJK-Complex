import { useSyncExternalStore } from 'react';

const subscribe = (): (() => void) => () => {};

/**
 * False while the page is still the server's plain HTML, true once React has taken over.
 *
 * Use it for the few controls that need JavaScript: render a plain link or an open state
 * first, and the interactive control once this is true. The server and the first browser
 * render agree (both false), so React has nothing to repair.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
