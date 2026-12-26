import type { Category } from '@app/contracts';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link, NavLink, useSearchParams } from 'react-router';
import { ButtonLink } from '~/components/ui/button';
import { Drawer } from '~/components/ui/drawer';
import { Badge } from '~/components/ui/feedback';
import { Icon, type IconName } from '~/components/ui/icon';
import { useHydrated } from '~/lib/use-hydrated';
import {
  ACCOUNT_LINK,
  ALL_CATEGORIES_LINK,
  BUSINESS_LINKS,
  CART_LINK,
  HELP_LINKS,
  POLICY_LINKS,
  REGISTER_LINK,
  BROWSE_LINKS,
  SEGMENTS,
  SIGN_IN_LINK,
  type NavLink as NavItem,
} from '~/site/navigation';
import { BrandLink } from './brand';
import { SearchForm } from './search-form';

/** The width from which the category bar is shown and the menu button is not (1024 px). */
const WIDE_SCREEN = '(min-width: 64rem)';

const ICON_BUTTON =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-sm px-2 font-semibold hover:bg-white/15';

interface HeaderActionProps {
  link: NavItem;
  icon: IconName;
  /** A number to show on the icon, with the words a screen reader says for it. */
  count?: { shown: string; spoken: string } | undefined;
}

/** Account and cart: an icon on small screens, an icon with its word from 1024 px. */
function HeaderAction({ link, icon, count }: HeaderActionProps) {
  return (
    <Link to={link.to} className={ICON_BUTTON}>
      <span className="relative">
        <Icon name={icon} className="size-6" />
        {count !== undefined ? (
          <span
            aria-hidden="true"
            data-testid="cart-count"
            className="absolute -top-2 -right-2.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs leading-5 font-semibold text-ink"
          >
            {count.shown}
          </span>
        ) : null}
      </span>
      <span className="sr-only lg:not-sr-only">{link.label}</span>
      {count !== undefined ? <span className="sr-only">, {count.spoken}</span> : null}
    </Link>
  );
}

/** How many lines the cart has, for the icon and in words. Past 99 the icon says "99+". */
function cartCount(lines: number | null): HeaderActionProps['count'] {
  if (lines === null || lines < 1) return undefined;
  return {
    shown: lines > 99 ? '99+' : String(lines),
    spoken: lines === 1 ? '1 line' : `${lines} lines`,
  };
}

interface MenuButtonProps {
  controls: string;
  expanded: boolean;
  onOpen: () => void;
}

/**
 * Opens the menu drawer. Until the page's scripts have loaded, and when they are switched
 * off, it is a plain link to the page that lists every category, so it is never a dead button.
 */
function MenuButton({ controls, expanded, onOpen }: MenuButtonProps) {
  const hydrated = useHydrated();
  const content = (
    <>
      <Icon name="menu" className="size-6" />
      <span className="sr-only">Menu</span>
    </>
  );

  if (!hydrated) {
    return (
      <Link to={ALL_CATEGORIES_LINK.to} className={`${ICON_BUTTON} lg:hidden`}>
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onOpen}
      className={`${ICON_BUTTON} lg:hidden`}
    >
      {content}
    </button>
  );
}

function DrawerSection({
  title,
  links,
  onNavigate,
}: {
  title: string;
  links: readonly NavItem[];
  onNavigate: () => void;
}) {
  return (
    <div className="border-b border-border py-3">
      <h3 className="px-4 py-1 font-sans text-xs font-semibold tracking-wide text-ink-muted uppercase">
        {title}
      </h3>
      <ul>
        {links.map((link) => (
          <li key={link.to}>
            <Link
              to={link.to}
              onClick={onNavigate}
              className="flex min-h-11 items-center justify-between gap-3 px-4 font-semibold hover:bg-sunken"
            >
              {link.label}
              <Icon name="chevron-right" className="size-4 text-ink-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function barLinkClasses({ isActive }: { isActive: boolean }): string {
  return `inline-flex min-h-11 items-center border-b-4 px-2 text-sm xl:px-3 font-semibold whitespace-nowrap hover:border-border-strong ${
    isActive ? 'border-accent' : 'border-transparent'
  }`;
}

function StripLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex min-h-9 items-center hover:underline">
      {children}
    </Link>
  );
}

interface StoreHeaderProps {
  /** The store's categories, or an empty list when they could not be loaded. */
  categories: readonly Category[];
  /** Whether somebody is signed in: the header then offers "Account" in place of "Sign in". */
  signedIn?: boolean;
  /** How many lines the visitor's cart has. `null`: none, or not known; no number is shown. */
  cartLines?: number | null;
}

/**
 * The store's header.
 *
 *   strip   says that this is a demonstration; from 1024 px also buyer types and help
 *   band    menu button (below 1024 px), name, search, bulk quote (from 1024 px), account or
 *           sign in, cart (with the number of lines in it, when there are any)
 *   bar     the categories, from 1024 px. Below that they are in the menu drawer.
 *
 * Below 768 px the band is still one row, with little room for the search box: while the box
 * is in use the store's name, the account and the cart fold away and leave it their place.
 * They stay reachable with the keyboard, and leaving the box brings them back. There are two copies of the form, one for each side of
 * that width; the other is not displayed at all.
 *
 * On the home page the band stays at the top of the window while the page scrolls. That is the
 * peacock palette's doing (`store-band` in app.css); this markup is the same on every page.
 */
export function StoreHeader({ categories, signedIn = false, cartLines = null }: StoreHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q') ?? '';
  const closeMenu = () => setMenuOpen(false);

  // The drawer belongs to small screens. If the window grows past the point where the
  // category bar appears (a tablet turned on its side), the drawer closes.
  useEffect(() => {
    const wide = window.matchMedia(WIDE_SCREEN);
    const onChange = () => {
      if (wide.matches) setMenuOpen(false);
    };
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, []);

  const categoryLinks: NavItem[] = [
    ALL_CATEGORIES_LINK,
    ...categories.map((category) => ({ to: `/c/${category.slug}`, label: category.name })),
  ];

  return (
    <header className="store-header">
      <div className="bg-sunken text-sm">
        <div className="page-width flex items-center justify-between gap-x-6">
          <p className="flex items-center gap-2 py-1.5">
            <Badge tone="demo">Demo</Badge>
            <span>Trial store. Payments are simulated: no money moves.</span>
          </p>
          <nav aria-label="Buyer types and help" className="hidden lg:block">
            <ul className="flex items-center gap-x-5">
              {SEGMENTS.map((segment) => (
                <li key={segment.code}>
                  <StripLink to={segment.to}>{segment.navLabel}</StripLink>
                </li>
              ))}
              {HELP_LINKS.map((link) => (
                <li key={link.to}>
                  <StripLink to={link.to}>{link.label}</StripLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>

      <div className="store-band on-inverse bg-band text-white">
        <div className="group page-width relative flex items-center gap-1 py-2 md:gap-4 md:py-3">
          <MenuButton controls={menuId} expanded={menuOpen} onOpen={() => setMenuOpen(true)} />
          <div className="shrink-0 max-md:group-has-[form:focus-within]:w-0 max-md:group-has-[form:focus-within]:relative max-md:group-has-[form:focus-within]:overflow-hidden">
            <BrandLink />
          </div>
          <div className="min-w-0 flex-1 md:hidden">
            <SearchForm defaultQuery={query} narrow />
          </div>
          <div className="hidden min-w-0 flex-1 md:block">
            <SearchForm defaultQuery={query} />
          </div>
          <div className="flex shrink-0 items-center max-md:group-has-[form:focus-within]:w-0 max-md:group-has-[form:focus-within]:relative max-md:group-has-[form:focus-within]:overflow-hidden md:gap-1">
            {/* The wrapper does the hiding: a button has a display class of its own, and two
                display classes on one element do not reliably leave the right one in charge. */}
            <div className="mr-1 hidden lg:block">
              <ButtonLink to={BUSINESS_LINKS[0]?.to ?? '/bulk-quote'} variant="inverse">
                Bulk quote
              </ButtonLink>
            </div>
            <HeaderAction link={signedIn ? ACCOUNT_LINK : SIGN_IN_LINK} icon="user" />
            <HeaderAction link={CART_LINK} icon="cart" count={cartCount(cartLines)} />
          </div>
        </div>
      </div>

      <nav aria-label="Categories" className="hidden border-b border-border bg-surface lg:block">
        <ul className="page-width flex flex-wrap gap-x-1">
          <li>
            <NavLink to={ALL_CATEGORIES_LINK.to} end className={barLinkClasses}>
              {ALL_CATEGORIES_LINK.label}
            </NavLink>
          </li>
          {categories.map((category) => (
            <li key={category.slug}>
              <NavLink to={`/c/${category.slug}`} className={barLinkClasses}>
                {category.navLabel}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <Drawer id={menuId} open={menuOpen} onClose={closeMenu} title="Menu">
        <nav aria-label="Menu">
          <DrawerSection title="Categories" links={categoryLinks} onNavigate={closeMenu} />
          <DrawerSection
            title="Shop by need"
            links={[
              ...SEGMENTS.map(({ to, navLabel }) => ({ to, label: navLabel })),
              ...BROWSE_LINKS,
            ]}
            onNavigate={closeMenu}
          />
          <DrawerSection title="Business buyers" links={BUSINESS_LINKS} onNavigate={closeMenu} />
          <DrawerSection
            title="Your account"
            links={signedIn ? [ACCOUNT_LINK] : [SIGN_IN_LINK, REGISTER_LINK]}
            onNavigate={closeMenu}
          />
          <DrawerSection
            title="Help"
            links={[...HELP_LINKS, ...POLICY_LINKS.slice(0, 2)]}
            onNavigate={closeMenu}
          />
        </nav>
      </Drawer>
    </header>
  );
}
