import { useId, type ReactNode } from 'react';
import { Icon } from './icon';
import { useModal } from './use-modal';

interface DrawerProps {
  /** `id` of the dialog, for the `aria-controls` of the button that opens it. */
  id: string;
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/**
 * A panel that slides in from the left over the page, used for the menu on small screens.
 * It is a native modal dialog (see `useModal`), pinned to the left edge at full height.
 */
export function Drawer({ id, open, onClose, title, children }: DrawerProps) {
  const { ref, closeOnBackdrop } = useModal(open, onClose);
  const titleId = useId();

  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={closeOnBackdrop}
      className="fixed inset-y-0 right-auto left-0 m-0 h-dvh max-h-none w-[min(22rem,88vw)] max-w-none bg-canvas p-0 text-ink shadow-lg open:animate-drawer-in"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-border bg-surface py-2 pr-2 pl-4">
          <h2 id={titleId} className="text-xl">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-11 items-center justify-center rounded-sm hover:bg-sunken"
          >
            <Icon name="close" className="size-6" />
            <span className="sr-only">Close {title.toLowerCase()}</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </dialog>
  );
}
