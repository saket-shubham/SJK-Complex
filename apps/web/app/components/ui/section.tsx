import { useId, type ReactNode } from 'react';

interface SectionProps {
  title: string;
  /** A line of explanation under the heading. */
  description?: ReactNode;
  /** A status label or a link shown beside the heading. */
  aside?: ReactNode;
  /** The element's id, when something links to the section (`/account/profile#two-step`). */
  id?: string;
  /** The level that fits the page's outline. Sections of a page are `h2`. */
  heading?: 'h2' | 'h3' | 'h4';
  children: ReactNode;
}

/**
 * A boxed part of a page with a heading of its own: one form, or one group of details. It
 * is a landmark named by its heading, so a screen reader user can jump from one to the next.
 */
export function Section({
  title,
  description,
  aside,
  id,
  heading: Heading = 'h2',
  children,
}: SectionProps) {
  const headingId = useId();

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="scroll-mt-4 rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Heading id={headingId} className="text-xl">
          {title}
        </Heading>
        {aside}
      </div>
      {description !== undefined ? (
        <div className="mt-1 max-w-prose text-ink-muted">{description}</div>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

interface DetailListProps {
  /** Label and value, in the order to show them. A value that is `null` shows a dash. */
  items: readonly (readonly [label: string, value: ReactNode])[];
}

/**
 * Facts about one record as label and value pairs: side by side from 640 px, stacked below.
 * A missing value is a dash, never a blank that could be read as "loading".
 */
export function DetailList({ items }: DetailListProps) {
  return (
    <dl className="divide-y divide-border">
      {items.map(([label, value]) => (
        <div key={label} className="py-2 sm:grid sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-sm text-ink-muted sm:text-base">{label}</dt>
          <dd className="font-semibold wrap-anywhere">
            {value ?? <span className="font-normal text-ink-muted">—</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
