import { Link } from 'react-router';
import { BRAND_NAME } from '~/lib/site';

/**
 * The placeholder brand mark: a hexagonal nut. Original, drawn here, and easy to replace once
 * the owner has a real logo (decision D1). It is meant for the header's band: the hole is the
 * band's colour, which is the ink except in a palette that gives the band its own.
 */
export function BrandMark({ className = 'size-7' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={`shrink-0 ${className}`}>
      <path d="M29 16l-6.5 11.26h-13L3 16 9.5 4.74h13z" className="fill-accent" />
      <circle cx="16" cy="16" r="5.5" className="fill-band" />
    </svg>
  );
}

/** The mark and the name, linking to the home page. For use on a dark band. */
export function BrandLink({ suffix }: { suffix?: string }) {
  return (
    <Link to="/" className="flex min-h-11 shrink-0 items-center gap-2 rounded-sm pr-1">
      <BrandMark />
      <span className="font-heading text-xl font-semibold whitespace-nowrap md:text-2xl">
        {BRAND_NAME}
        {suffix !== undefined ? <span className="sr-only">, {suffix}</span> : null}
      </span>
    </Link>
  );
}
