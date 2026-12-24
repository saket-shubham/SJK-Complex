import { useHydrated } from '~/lib/use-hydrated';
import { Button } from './button';

/**
 * Opens the browser's own print window. It needs scripts, so it is drawn only once they
 * run: a button that does nothing is not shown. The browser's menu prints the page as well.
 */
export function PrintButton() {
  const hydrated = useHydrated();
  if (!hydrated) return null;
  return (
    <Button
      variant="secondary"
      onClick={() => {
        window.print();
      }}
    >
      Print
    </Button>
  );
}
