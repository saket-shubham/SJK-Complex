import { Link } from 'react-router';
import { Icon } from './icon';

/**
 * The page numbers to offer: always the first and the last, the current page and one on
 * either side of it, with `'gap'` wherever numbers are left out.
 *
 * pageWindow(5, 20) gives [1, 'gap', 4, 5, 6, 'gap', 20].
 */
export function pageWindow(page: number, pageCount: number): (number | 'gap')[] {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const pages = [...wanted].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);

  const result: (number | 'gap')[] = [];
  let previous = 0;
  for (const n of pages) {
    // A single missing number is shown as itself: "1 2 3" reads better than "1 … 3".
    if (n - previous === 2) result.push(previous + 1);
    else if (n - previous > 2) result.push('gap');
    result.push(n);
    previous = n;
  }
  return result;
}

interface PaginationProps {
  /** The current page, counting from 1. */
  page: number;
  pageCount: number;
  /** The address of a given page. Pages are links, so they work without JavaScript. */
  hrefFor: (page: number) => string;
  /** Says what is being paged through, for screen readers: "Search results". */
  label: string;
}

const CELL =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-sm px-3 font-semibold';
const LINK = `${CELL} border border-border-strong bg-surface text-ink hover:bg-sunken`;
const OFF = `${CELL} border border-border text-ink-muted`;

/** Links to the pages of a long list. Renders nothing when there is only one page. */
export function Pagination({ page, pageCount, hrefFor, label }: PaginationProps) {
  if (pageCount <= 1) return null;

  return (
    <nav aria-label={`${label}: pages`}>
      <ul className="flex flex-wrap items-center gap-2">
        <li>
          {page > 1 ? (
            <Link to={hrefFor(page - 1)} rel="prev" className={LINK}>
              <Icon name="chevron-right" className="size-4 rotate-180" />
              Previous
            </Link>
          ) : (
            <span className={OFF}>
              <Icon name="chevron-right" className="size-4 rotate-180" />
              Previous
            </span>
          )}
        </li>
        {pageWindow(page, pageCount).map((entry, index) =>
          entry === 'gap' ? (
            // The position is a stable key: a gap has no value of its own.
            <li key={`gap-${index}`} aria-hidden="true" className="px-1 text-ink-muted">
              …
            </li>
          ) : (
            <li key={entry}>
              {entry === page ? (
                <span aria-current="page" className={`${CELL} bg-ink text-white`}>
                  <span className="sr-only">Page</span> {entry}
                </span>
              ) : (
                <Link to={hrefFor(entry)} className={LINK}>
                  <span className="sr-only">Page</span> {entry}
                </Link>
              )}
            </li>
          ),
        )}
        <li>
          {page < pageCount ? (
            <Link to={hrefFor(page + 1)} rel="next" className={LINK}>
              Next
              <Icon name="chevron-right" className="size-4" />
            </Link>
          ) : (
            <span className={OFF}>
              Next
              <Icon name="chevron-right" className="size-4" />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
