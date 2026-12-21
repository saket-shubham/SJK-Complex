import { Link } from 'react-router';
import { keepUnitsTogether } from '~/lib/format';
import { KEEP_FOCUS } from '~/site/navigation-state';

/** One choice: a size, a pack, a finish. */
export interface ChooserOption {
  key: string;
  /** "100 mm", "Pack of 200". */
  name: string;
  /** The line under the name: a price, "Price on quotation", "Unavailable". */
  note: string;
  /** False for a choice that is listed but cannot be ordered. It can still be looked at. */
  available: boolean;
  /** The same page with this choice made. */
  to: string;
}

const OPTION =
  'flex h-full min-h-11 flex-col gap-0.5 rounded-sm border px-3 py-2 hover:bg-sunken aria-[current]:border-2 aria-[current]:border-ink aria-[current]:bg-sunken';

/**
 * A choice among a few options, each of which is a link to the same page with that option in
 * its address. The server draws the page for the choice, so nothing about the option is
 * worked out in the browser, the choice works without scripts and it can be linked to.
 *
 * With scripts the link replaces the current history entry, leaves the page where it is
 * scrolled and keeps the keyboard focus on the option (see `KEEP_FOCUS`), so that going
 * through the sizes with the keyboard does not start from the top of the page each time.
 * `announcement` is read out when the choice changes, because nothing else would say so.
 */
export function OptionChooser({
  options,
  current,
  announcement,
}: {
  options: readonly ChooserOption[];
  current: string;
  announcement: string;
}) {
  return (
    <>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {options.map((option) => (
          <li key={option.key}>
            <Link
              to={option.to}
              replace
              preventScrollReset
              state={KEEP_FOCUS}
              aria-current={option.key === current ? 'true' : undefined}
              className={`${OPTION} ${
                option.available
                  ? 'border-border-strong bg-surface'
                  : 'border-dashed border-border-strong bg-page text-ink-muted'
              }`}
            >
              <span className="font-semibold text-ink">{keepUnitsTogether(option.name)}</span>
              <span className="text-sm">{option.note}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
