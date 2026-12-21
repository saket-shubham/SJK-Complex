import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Icon, type IconName } from './icon';

type ToastTone = 'success' | 'info' | 'danger';

interface ToastMessage {
  tone: ToastTone;
  message: string;
}

interface Toast extends ToastMessage {
  id: number;
}

/** How long a message that is not an error stays before it removes itself. */
const AUTO_DISMISS_MS = 6_000;

const TONE_CLASSES: Record<ToastTone, string> = {
  success: 'border-success/40 bg-success-surface text-success',
  info: 'border-info/40 bg-info-surface text-info',
  danger: 'border-danger/40 bg-danger-surface text-danger',
};

const TONE_ICONS: Record<ToastTone, IconName> = {
  success: 'check',
  info: 'info',
  danger: 'alert',
};

const ToastContext = createContext<((toast: ToastMessage) => void) | null>(null);

/**
 * Returns the function that shows a toast: a short confirmation of something the visitor just
 * did ("Address saved").
 *
 * A toast must never be the only place something is said. It disappears, so anything a
 * visitor has to read or act on belongs on the page itself, as an Alert or an error message.
 */
export function useToast(): (toast: ToastMessage) => void {
  const show = use(ToastContext);
  if (show === null) throw new Error('useToast needs a ToastProvider above it');
  return show;
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  // Errors stay until dismissed: they may need more time to read than a fixed delay allows.
  useEffect(() => {
    if (toast.tone === 'danger') return;
    const timer = setTimeout(() => onDismiss(toast.id), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast.id, toast.tone, onDismiss]);

  return (
    <div
      className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border py-2 pr-2 pl-4 shadow-md ${TONE_CLASSES[toast.tone]}`}
    >
      <Icon name={TONE_ICONS[toast.tone]} className="mt-3 size-5" />
      <p className="min-w-0 flex-1 py-2.5 font-semibold text-ink">{toast.message}</p>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-ink hover:bg-white/60"
      >
        <Icon name="close" className="size-5" />
        <span className="sr-only">Dismiss</span>
      </button>
    </div>
  );
}

/**
 * Holds the toasts and draws them in a corner of the screen. The container is a live region
 * (a log), so a screen reader reads each new message when it appears, without moving focus.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const lastId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback((toast: ToastMessage) => {
    lastId.current += 1;
    const id = lastId.current;
    setToasts((current) => [...current, { ...toast, id }]);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div
        role="log"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center gap-2 p-4 sm:items-end"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext>
  );
}
