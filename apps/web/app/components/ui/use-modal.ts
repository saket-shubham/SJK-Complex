import { useEffect, useRef, type MouseEvent, type RefObject } from 'react';

interface Modal {
  ref: RefObject<HTMLDialogElement | null>;
  /** Give this to the dialog's `onClick`: a click on the dimmed page behind closes it. */
  closeOnBackdrop: (event: MouseEvent<HTMLDialogElement>) => void;
}

/**
 * Opens and closes a native `<dialog>` as a modal, following `open`.
 *
 * The browser then does the hard parts: focus moves into the dialog and cannot leave it, the
 * page behind is inert, Escape closes it, and focus returns to whatever opened it. The dialog
 * must call `onClose` from its own `onClose` event, so that Escape updates the caller's state.
 */
export function useModal(open: boolean, onClose: () => void): Modal {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // The dialog element is exactly as large as its panel, so a click that lands on the dialog
  // itself, and not on anything inside it, was on the backdrop.
  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  return { ref, closeOnBackdrop };
}
