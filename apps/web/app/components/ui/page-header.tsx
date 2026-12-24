import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './icon';

export interface Crumb {
  label: string;
  /** Where the crumb leads. The last crumb is the current page and is never a link. */
  to?: string;
}

const HOME: Crumb = { label: 'Home', to: '/' };

interface BreadcrumbProps {
  /** The crumbs after the first one, ending with the current page. */
  trail: readonly Crumb[];
  /** The first crumb. The store's home page unless the area has a start page of its own. */
  root?: Crumb | undefined;
}

/**
 * The path from the start page to the current page. The last crumb is marked as the current
 * page for screen readers and is plain text.
 */
export function Breadcrumb({ trail, root = HOME }: BreadcrumbProps) {
  const crumbs: Crumb[] = [root, ...trail];

  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-1 text-sm">
        {crumbs.map((crumb, index) => {
          const current = index === crumbs.length - 1;
          return (
            <li key={`${index}-${crumb.label}`} className="flex items-center gap-1">
              {index > 0 ? <Icon name="chevron-right" className="size-4 text-ink-muted" /> : null}
              {current || crumb.to === undefined ? (
                <span
                  aria-current={current ? 'page' : undefined}
                  className="py-2 wrap-anywhere text-ink-muted"
                >
                  {crumb.label}
                </span>
              ) : (
                <Link
                  to={crumb.to}
                  className="py-2 font-semibold text-link underline underline-offset-2 hover:text-ink"
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

interface PageHeaderProps extends BreadcrumbProps {
  title: string;
  /** A sentence or two under the title. */
  children?: ReactNode;
  /** Labels shown above the title, such as "Planned". */
  labels?: ReactNode;
  /**
   * `band` (the default) is a white band across the whole window, for a page of the store.
   * `plain` has no background of its own, for a page inside the account or back-office frame.
   */
  variant?: 'band' | 'plain';
}

/** The top of every page below the home page: breadcrumb, title, introduction, steel-rule line. */
export function PageHeader({
  trail,
  root,
  title,
  children,
  labels,
  variant = 'band',
}: PageHeaderProps) {
  const content = (
    <>
      <Breadcrumb trail={trail} root={root} />
      {labels !== undefined ? <div className="mt-3 flex flex-wrap gap-2">{labels}</div> : null}
      <h1
        className={`wrap-anywhere text-3xl md:text-4xl ${labels !== undefined ? 'mt-3' : 'mt-2'}`}
      >
        {title}
      </h1>
      {children !== undefined ? (
        <div className="mt-3 max-w-prose text-lg text-ink-muted">{children}</div>
      ) : null}
    </>
  );

  if (variant === 'plain') {
    return (
      <div>
        {content}
        <div aria-hidden="true" className="mt-5 rule-ticks" />
      </div>
    );
  }
  return (
    <div className="border-b border-border bg-surface">
      <div className="page-width pt-2 pb-6 md:pb-8">{content}</div>
      <div aria-hidden="true" className="page-width">
        <div className="rule-ticks" />
      </div>
    </div>
  );
}

interface SectionHeadingProps {
  /** For the `aria-labelledby` of the section the heading belongs to. */
  id?: string;
  title: string;
  /** A line of explanation under the heading. */
  children?: ReactNode;
  /** A link or button shown beside the heading, such as "All categories". */
  action?: ReactNode;
}

/** A second-level heading with an optional line of explanation and an optional link beside it. */
export function SectionHeading({ id, title, children, action }: SectionHeadingProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        <h2 id={id} className="text-2xl md:text-3xl">
          {title}
        </h2>
        {children !== undefined ? (
          <div className="mt-2 max-w-prose text-ink-muted">{children}</div>
        ) : null}
      </div>
      {action}
    </div>
  );
}
