import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from './icon';

/**
 * The frame of a card that is one big link: white, bordered, lifting slightly on hover.
 * The focus ring is drawn around the whole card when the link inside it has focus.
 */
export const LINK_CARD =
  'relative flex flex-col rounded-lg border border-border bg-surface transition-shadow hover:border-border-strong hover:shadow-md has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus';

/**
 * Put these on the link in a card's heading. The link's own text stays its accessible name,
 * while its invisible `::after` covers the card, so a click anywhere on the card follows it.
 */
export const STRETCHED_LINK = 'outline-none after:absolute after:inset-0 after:rounded-lg';

type HeadingLevel = 'h2' | 'h3';

interface LinkCardProps {
  to: string;
  title: string;
  /** A line or two under the title. */
  children?: ReactNode;
  icon?: IconName;
  /** The heading level that fits the page's outline at the point where the card is used. */
  heading?: HeadingLevel;
}

/** A card with an icon, a title and a short description, linking to one page. */
export function LinkCard({ to, title, children, icon, heading: Heading = 'h3' }: LinkCardProps) {
  return (
    <div className={`${LINK_CARD} h-full gap-2 p-4 sm:p-5`}>
      {icon !== undefined ? (
        <span className="inline-flex size-10 items-center justify-center rounded-full bg-sunken">
          <Icon name={icon} className="size-5" />
        </span>
      ) : null}
      <Heading className="text-xl">
        <Link to={to} className={STRETCHED_LINK}>
          {title}
        </Link>
      </Heading>
      {children !== undefined ? <p className="text-ink-muted">{children}</p> : null}
      <Icon name="arrow-right" className="mt-auto size-5 text-link" />
    </div>
  );
}
