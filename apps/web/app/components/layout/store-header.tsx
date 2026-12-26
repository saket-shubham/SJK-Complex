import type { Category } from '@app/contracts';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useSearchParams } from 'react-router';
import { PackDrawing } from '~/components/landing/pack-symbols';
import { Drawer } from '~/components/ui/drawer';
import { Badge } from '~/components/ui/feedback';
import { Icon, type IconName } from '~/components/ui/icon';
import { symbolOfCategory } from '~/lib/landing';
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

/** The width from which the header's own menus are shown and the menu button is not (1024 px). */
const WIDE_SCREEN = '(min-width: 64rem)';

/** A word or an icon on the board. */
const ON_BOARD =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 px-2 font-semibold whitespace-nowrap underline-offset-[0.375rem] hover:underline xl:px-3';

interface HeaderActionProps {
  link: NavItem;
  icon: IconName;
  /** On the accent, at the end of the board: the cart. */
  block?: boolean;
  /** A number to show on the icon, with the words a screen reader says for it. */
  count?: { shown: string; spoken: string } | undefined;
}

/** Account and cart: an icon on small screens. From 1024 px a word, and the cart keeps its icon. */
function HeaderAction({ link, icon, count, block = false }: HeaderActionProps) {
  return (
    <Link
      to={link.to}
      className={
        block
          ? `${ON_BOARD} self-stretch bg-accent text-ink hover:bg-accent-hover max-lg:ml-1 max-lg:px-3.5 lg:my-1 lg:mr-1 lg:ml-1 lg:px-4`
          : ON_BOARD
      }
    >
      <span className={`relative ${block ? '' : 'lg:hidden'}`}>
        <Icon name={icon} className="size-6" />
        {count !== undefined ? (
          <span
            aria-hidden="true"
            data-testid="cart-count"
            className="absolute -top-2 -right-2.5 inline-flex min-w-5 items-center justify-center rounded-full bg-ink px-1 text-xs leading-5 font-semibold text-white"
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
  if (!hydrated) {
    return (
      <Link to={ALL_CATEGORIES_LINK.to} className={`${ON_BOARD} lg:hidden`}>
        Menu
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
      className={`${ON_BOARD} lg:hidden`}
    >
      Menu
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

/**
 * A word of the board that opens a panel under it. It is the browser's own disclosure, so it
 * opens without scripts too. With them it also closes: with Escape, with a press or the focus
 * elsewhere, and when a link of it was followed.
 */
function BoardMenu({
  word,
  children,
}: {
  word: string;
  /** What the panel holds, told whether it was ever opened: until then it is only words. */
  children: (opened: boolean) => ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [opened, setOpened] = useState(false);
  const { key } = useLocation();

  useEffect(() => {
    if (ref.current !== null) ref.current.open = false;
  }, [key]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const menu = ref.current;
      if (menu?.open === true && !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  return (
    <details
      ref={ref}
      name="store-menu"
      className="group/menu"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
      onBlur={(event) => {
        // The focus went to something else of the page. `null`: to nothing, as when the panel
        // itself is pressed, or another window.
        const to = event.relatedTarget;
        if (to !== null && !event.currentTarget.contains(to)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <summary
        className={`${ON_BOARD} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
      >
        {word}
        <Icon
          name="chevron-down"
          className="size-4 transition-transform group-open/menu:rotate-180"
        />
      </summary>
      <div className="shelf-panel">{children(opened)}</div>
    </details>
  );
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
 * The store's header: a plywood board that hangs on the wall (`shelf-*` in app.css).
 *
 *   strip   says that this is a demonstration; from 1024 px also help
 *   board   from 1024 px: name, Products, Shop by need, Brands, Bulk quote, a short search
 *           field, account or sign in, cart (with the number of lines in it, when there are any)
 *           below that: name, search, account or sign in, Menu, cart
 *
 * Products opens the categories, each with its drawing; below 1024 px they are in the menu
 * drawer. The search opens into a panel under the board while it is in use, at every width.
 *
 * On the home page the board stays at the top of the window while the page scrolls. That is the
 * peacock palette's doing (`store-band` in app.css); this markup is the same on every page.
 */
export function StoreHeader({ categories, signedIn = false, cartLines = null }: StoreHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q') ?? '';
  const closeMenu = () => setMenuOpen(false);

  // The drawer belongs to small screens. If the window grows past the point where the board
  // has its own menus (a tablet turned on its side), the drawer closes.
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
          <nav aria-label="Help" className="hidden lg:block">
            <ul className="flex items-center gap-x-5">
              {HELP_LINKS.map((link) => (
                <li key={link.to}>
                  <StripLink to={link.to}>{link.label}</StripLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>

      <div className="store-band bg-band">
        <div className="shelf-board">
          <BrandLink />
          <div className="ml-2 hidden items-center lg:flex xl:ml-4">
            <BoardMenu word="Products">
              {(opened) => (
                <nav aria-label="Categories">
                  <ul className="shelf-cells">
                    {categories.map((category) => {
                      const symbol = symbolOfCategory(category.slug);
                      return (
                        <li key={category.slug}>
                          <NavLink to={`/c/${category.slug}`} className="shelf-cell">
                            <span className="size-12">
                              {opened && symbol !== null ? <PackDrawing name={symbol} /> : null}
                            </span>
                            {category.navLabel}
                          </NavLink>
                        </li>
                      );
                    })}
                  </ul>
                  <NavLink to={ALL_CATEGORIES_LINK.to} end className="shelf-all">
                    {ALL_CATEGORIES_LINK.label}
                    <Icon name="chevron-right" className="size-4" />
                  </NavLink>
                </nav>
              )}
            </BoardMenu>
            <BoardMenu word="Shop by need">
              {() => (
                <nav aria-label="Shop by need">
                  <ul className="grid grid-cols-3">
                    {SEGMENTS.map((segment) => (
                      <li key={segment.code} className="shelf-need">
                        <NavLink to={segment.to}>
                          <Icon name={segment.icon} className="size-8 text-link" />
                          <span>
                            <span className="block text-lg font-semibold">{segment.navLabel}</span>
                            <span className="block text-sm">{segment.summary}</span>
                          </span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                  <NavLink to="/collections" className="shelf-all">
                    Collections
                    <Icon name="chevron-right" className="size-4" />
                  </NavLink>
                </nav>
              )}
            </BoardMenu>
            <Link to="/brands" className={ON_BOARD}>
              Brands
            </Link>
            <Link to={BUSINESS_LINKS[0]?.to ?? '/bulk-quote'} className={ON_BOARD}>
              Bulk quote
            </Link>
          </div>
          <div className="flex-1" />
          <div className="shelf-search">
            <span aria-hidden="true" className="shelf-search-mark">
              <Icon name="search" className="size-6 md:size-5" />
            </span>
            <SearchForm defaultQuery={query} />
          </div>
          <HeaderAction link={signedIn ? ACCOUNT_LINK : SIGN_IN_LINK} icon="user" />
          <MenuButton controls={menuId} expanded={menuOpen} onOpen={() => setMenuOpen(true)} />
          <HeaderAction link={CART_LINK} icon="cart" count={cartCount(cartLines)} block />
        </div>
      </div>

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
