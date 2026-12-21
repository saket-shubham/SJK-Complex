import { useId, type ReactNode } from 'react';
import { Icon } from './icon';
import { useModal } from './use-modal';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Buttons at the bottom. Put the main action last, so it sits on the right. */
  actions?: ReactNode;
}

/**
 * A question or a short task that must be dealt with before going on, shown over the page.
 * A native modal dialog (see `useModal`), centred, never wider than the screen.
 *
 * Use it sparingly: for a confirmation or a small form, not for content that could be a page.
 */
export function Dialog({ open, onClose, title, children, actions }: DialogProps) {
  const { ref, closeOnBackdrop } = useModal(open, onClose);
  const titleId = useId();

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={closeOnBackdrop}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] max-w-none rounded-lg bg-surface p-0 text-ink shadow-lg"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <div className="flex items-start justify-between gap-4 py-2 pr-2 pl-5">
          <h2 id={titleId} className="pt-3 text-2xl">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm hover:bg-sunken"
          >
            <Icon name="close" className="size-6" />
            <span className="sr-only">Close</span>
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-5">{children}</div>
        {actions !== undefined ? (
          <div className="flex flex-wrap justify-end gap-3 border-t border-border bg-canvas px-5 py-4">
            {actions}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
