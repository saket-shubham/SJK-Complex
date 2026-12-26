import { useEffect, useRef } from 'react';
import { useLocation, useNavigation } from 'react-router';
import { keepsFocus } from '~/site/navigation-state';

/**
 * A thin bar in the accent across the top of the window while the next page is being fetched.
 * It appears only after a fifth of a second, so a fast page change shows nothing at all.
 */
export function NavigationProgress() {
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-x-0 top-0 z-50 h-1 overflow-hidden transition-opacity ${
        busy ? 'opacity-100 delay-200' : 'opacity-0'
      }`}
    >
      <div className="h-full w-1/4 animate-progress bg-accent" />
    </div>
  );
}

/**
 * After a move to another page, puts keyboard focus on the page's main region.
 *
 * A full page load starts reading and tabbing from the top by itself. A page change made by
 * the app's scripts does not: without this, focus would stay on a link that is no longer
 * there, and a screen reader would say nothing. Call it once, in the document layout.
 *
 * A move that only changes part of the page the visitor is on (a size chosen on a product
 * page) says so with `KEEP_FOCUS`, and focus then stays on the control that was used.
 */
export function useFocusMainOnNavigation(): void {
  const location = useLocation();
  const { pathname, search } = location;
  const state: unknown = location.state;
  const address = `${pathname}${search}`;
  const lastAddress = useRef(address);

  useEffect(() => {
    if (lastAddress.current === address) return;
    lastAddress.current = address;
    if (keepsFocus(state)) return;
    // The scroll position is the router's business (ScrollRestoration); focus must not move it.
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [address, state]);
}
