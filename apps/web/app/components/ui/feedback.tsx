import type { ReactNode } from 'react';
import { Icon, type IconName } from './icon';

// The shared ways of telling a visitor what state a part of the page is in: a notice, nothing
// to show, something went wrong, still loading. docs/UI_UX_SPEC.md, section 6.

type AlertTone = 'info' | 'warning' | 'danger' | 'success';

const ALERT_CLASSES: Record<AlertTone, string> = {
  info: 'border-info/40 bg-info-surface text-info',
  warning: 'border-warning/40 bg-warning-surface text-warning',
  danger: 'border-danger/40 bg-danger-surface text-danger',
  success: 'border-success/40 bg-success-surface text-success',
};

const ALERT_ICONS: Record<AlertTone, IconName> = {
  info: 'info',
  warning: 'alert',
  danger: 'alert',
  success: 'check',
};

interface AlertProps {
  tone?: AlertTone;
  title: string;
  children?: ReactNode;
  /**
   * "status" for a message that appears after the page has loaded and should be read out
   * politely; "alert" to interrupt. Leave empty for a notice that is simply part of the page.
   */
  role?: 'status' | 'alert';
}

/** A boxed notice. The icon and the title carry the tone, not the colour alone. */
export function Alert({ tone = 'info', title, children, role }: AlertProps) {
  return (
    <div role={role} className={`flex gap-3 rounded-lg border p-4 ${ALERT_CLASSES[tone]}`}>
      <Icon name={ALERT_ICONS[tone]} className="mt-0.5 size-5" />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {children !== undefined ? <div className="mt-1 text-ink">{children}</div> : null}
      </div>
    </div>
  );
}

interface BadgeProps {
  children: ReactNode;
  /** `demo` marks sample data; `planned` marks something that is not built yet. */
  tone?: 'demo' | 'planned' | 'neutral';
}

const BADGE_CLASSES: Record<NonNullable<BadgeProps['tone']>, string> = {
  demo: 'bg-warning-surface text-warning',
  planned: 'bg-info-surface text-info',
  neutral: 'bg-neutral-surface text-neutral',
};

/** A small text label. Unlike a status pill it has no icon: the words are the whole message. */
export function Badge({ children, tone = 'neutral' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold tracking-wide uppercase ${BADGE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

interface StateProps {
  title: string;
  children?: ReactNode;
  /** Links or buttons offering a way forward. */
  actions?: ReactNode;
  /**
   * The heading level that fits the page's outline where the box is used: "h2" when it stands
   * in for the page's content, one below the section's heading when it stands in a section.
   */
  heading?: 'h2' | 'h3' | 'h4';
}

/** Shown where a list or a result would be, when there is nothing to list. */
export function EmptyState({
  title,
  children,
  actions,
  heading: Heading = 'h2',
  icon = 'search',
}: StateProps & { icon?: IconName }) {
  return (
    <div className="rounded-lg border border-dashed border-border-strong bg-surface px-4 py-10 text-center sm:px-8">
      <Icon name={icon} className="mx-auto size-8 text-ink-muted" />
      <Heading className="mt-3 text-xl">{title}</Heading>
      {children !== undefined ? (
        <div className="mx-auto mt-2 max-w-prose text-ink-muted">{children}</div>
      ) : null}
      {actions !== undefined ? (
        <div className="mt-5 flex flex-wrap justify-center gap-3">{actions}</div>
      ) : null}
    </div>
  );
}

interface ErrorStateProps extends StateProps {
  /** The request reference to quote when asking for help. Shown when known. */
  reference?: string | undefined;
}

/**
 * Shown where content would be, when it could not be loaded. Announced by screen readers as
 * soon as it appears.
 */
export function ErrorState({
  title,
  children,
  actions,
  reference,
  heading: Heading = 'h2',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-danger/40 bg-danger-surface px-4 py-8 text-center sm:px-8"
    >
      <Icon name="alert" className="mx-auto size-8 text-danger" />
      <Heading className="mt-3 text-xl">{title}</Heading>
      {children !== undefined ? <div className="mx-auto mt-2 max-w-prose">{children}</div> : null}
      {actions !== undefined ? (
        <div className="mt-5 flex flex-wrap justify-center gap-3">{actions}</div>
      ) : null}
      {reference !== undefined ? (
        <p className="mt-5 text-sm text-ink-muted">
          Reference: <span className="font-mono wrap-anywhere">{reference}</span>
        </p>
      ) : null}
    </div>
  );
}

/** A grey block standing in for content that is on its way. Give it a size with classes. */
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`block animate-pulse rounded-sm bg-sunken ${className}`} />
  );
}

/** A turning ring for a short wait. The label is read out; pass none when text sits beside it. */
export function Spinner({ label, className = 'size-5' }: { label?: string; className?: string }) {
  return (
    <span role={label !== undefined ? 'status' : undefined} className="inline-flex items-center">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className={`animate-spin ${className}`}
        fill="none"
      >
        <circle cx="12" cy="12" r="9" className="stroke-border" strokeWidth="3" />
        <path
          d="M21 12a9 9 0 0 0-9-9"
          className="stroke-ink"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      {label !== undefined ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
