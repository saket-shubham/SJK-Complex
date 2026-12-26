import type { Category } from '@app/contracts';
import { useId } from 'react';
import { Link } from 'react-router';
import { BRAND_FULL_NAME, BRAND_NAME } from '~/lib/site';
import { FOOTER_GROUPS, type NavGroup } from '~/site/navigation';

// The padding leaves a one-line link at its minimum height and keeps a link that wraps onto
// two lines clear of its neighbours, so that its second line does not read as another link.
const FOOTER_LINK =
  'inline-flex min-h-11 items-center py-1.5 text-white/85 underline-offset-2 hover:text-white hover:underline lg:min-h-9';

function FooterGroup({ group }: { group: NavGroup }) {
  const headingId = useId();
  return (
    <div>
      <h2 id={headingId} className="text-lg">
        {group.title}
      </h2>
      <ul aria-labelledby={headingId} className="mt-1">
        {group.links.map((link) => (
          <li key={link.to}>
            <Link to={link.to} className={FOOTER_LINK}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface StoreFooterProps {
  /** The store's categories, or an empty list when they could not be loaded. */
  categories: readonly Category[];
}

/** The store's footer: every public area of the site, and what kind of build this is. */
export function StoreFooter({ categories }: StoreFooterProps) {
  const groups: NavGroup[] = [
    ...(categories.length > 0
      ? [
          {
            title: 'Categories',
            links: categories.map((category) => ({
              to: `/c/${category.slug}`,
              label: category.name,
            })),
          },
        ]
      : []),
    ...FOOTER_GROUPS,
  ];

  return (
    <footer className="on-inverse mt-12 bg-ink text-white md:mt-16">
      <nav
        aria-label="Footer"
        className="page-width grid gap-x-6 gap-y-8 py-10 sm:grid-cols-2 lg:grid-cols-5"
      >
        {groups.map((group) => (
          <FooterGroup key={group.title} group={group} />
        ))}
      </nav>
      <div className="border-t border-white/25">
        <div className="page-width flex flex-col gap-x-8 gap-y-2 py-5 text-sm text-white/85 md:flex-row md:items-center md:justify-between">
          <p className="max-w-prose">
            Demonstration build. {BRAND_NAME} stands for {BRAND_FULL_NAME}. Products marked “Demo”
            are samples. A picture marked “Sample picture” is not of our own goods, and a drawing is
            not a photograph of the product. Payments are simulated: no money moves and nothing is
            delivered.
          </p>
          {/* A file, not a page of the app, so the browser must load it itself. */}
          <Link to="/font-licences.txt" reloadDocument className={`${FOOTER_LINK} shrink-0`}>
            Font licences
          </Link>
        </div>
      </div>
    </footer>
  );
}
