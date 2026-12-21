// @vitest-environment node
import type { RouteConfigEntry } from '@react-router/dev/routes';
import { matchPath } from 'react-router';
import { describe, expect, it } from 'vitest';
import routes from '~/routes';
import {
  ACCOUNT_LINK,
  ACCOUNT_NAV,
  ACCOUNT_ROOT,
  ADMIN_ROOT,
  ADMIN_NAV,
  ALL_CATEGORIES_LINK,
  BUSINESS_LINKS,
  CART_LINK,
  FOOTER_GROUPS,
  HELP_LINKS,
  POLICY_LINKS,
  REGISTER_LINK,
  SEGMENTS,
  SIGN_IN_LINK,
} from './navigation';
import { POLICIES } from './policies';
import { ALL_PATHS, BUILT_PATHS, PLANNED_ROUTES, tabTitle } from './route-table';

/** The catch-all that answers "Page not found". It is a route, but not a page of the site. */
const CATCH_ALL = '*';

/** Every route the router is configured with, with layouts opened up into their children. */
function flatten(entries: readonly RouteConfigEntry[]): RouteConfigEntry[] {
  return entries.flatMap((entry) =>
    entry.children === undefined ? [entry] : [entry, ...flatten(entry.children)],
  );
}

const configured = flatten(routes);
const configuredPaths = configured
  .filter((entry) => entry.index === true || entry.path !== undefined)
  .map((entry) => (entry.index === true ? '' : (entry.path ?? '')))
  .filter((path) => path !== CATCH_ALL);

/** True when some route of the site answers this address. */
function isRouted(address: string): boolean {
  return ALL_PATHS.some((pattern) => matchPath(`/${pattern}`, address) !== null);
}

/** The same question, put to the router's own configuration instead of the route table. */
function isConfigured(address: string): boolean {
  return configuredPaths.some((pattern) => matchPath(`/${pattern}`, address) !== null);
}

describe('the router and the route table', () => {
  it('have exactly the same addresses', () => {
    expect([...configuredPaths].sort()).toEqual([...ALL_PATHS].sort());
  });

  it('give every built page its own file and every planned page the "Planned" page', () => {
    const built = new Set<string>(BUILT_PATHS);
    for (const entry of configured) {
      if (entry.index !== true && entry.path === undefined) continue; // a layout
      const path = entry.index === true ? '' : (entry.path ?? '');
      if (path === CATCH_ALL) {
        expect(entry.file).toBe('routes/not-found.tsx');
      } else if (built.has(path)) {
        expect(entry.file, path).not.toBe('routes/planned.tsx');
      } else {
        expect(entry.file, path).toBe('routes/planned.tsx');
      }
    }
  });

  it('end with a catch-all, so that an unknown address gets the full "Page not found" page', () => {
    expect(configured.filter((entry) => entry.path === CATCH_ALL)).toHaveLength(1);
  });

  it('give every planned page an id of its own, which the page uses to find its entry', () => {
    const ids = PLANNED_ROUTES.map((route) => route.id);
    expect(new Set(ids).size).toBe(ids.length);
    const routeIds = new Set(configured.map((entry) => entry.id));
    for (const id of ids) expect(routeIds.has(id), id).toBe(true);
  });

  it('have no address twice', () => {
    expect(new Set(ALL_PATHS).size).toBe(ALL_PATHS.length);
  });

  // The two layouts are where sign-in is demanded (see their middleware). An address under
  // /account or /admin that sat outside its layout would be open to everyone.
  it('keep every /account address inside the account layout and every /admin address inside the staff layout', () => {
    const framed = (file: string) =>
      (routes.find((entry) => entry.file === file)?.children ?? []).map((entry) => entry.path);
    const under = (area: string) =>
      ALL_PATHS.filter((path) => path === area || path.startsWith(`${area}/`));

    expect(framed('routes/account-layout.tsx').sort()).toEqual(under('account').sort());
    expect(framed('routes/admin-layout.tsx').sort()).toEqual(under('admin').sort());
    expect(under('account').length).toBeGreaterThan(5);
    expect(under('admin').length).toBeGreaterThan(5);
  });
});

describe('planned pages', () => {
  it.each(PLANNED_ROUTES.map((route) => [route.id, route] as const))(
    '%s says what it is for and which phase builds it',
    (_id, route) => {
      expect(route.title.trim()).not.toBe('');
      expect(route.summary.length).toBeGreaterThan(20);
      expect(route.points.length).toBeGreaterThan(0);
      // Phases 0 to 3 are done; a page still planned belongs to a later one.
      expect(route.phase).toBeGreaterThanOrEqual(4);
      expect(route.phase).toBeLessThanOrEqual(14);
    },
  );

  it('put every account address under /account and every staff address under /admin', () => {
    for (const route of PLANNED_ROUTES) {
      const first = route.path.split('/')[0];
      if (route.area === 'account') expect(first, route.path).toBe('account');
      else if (route.area === 'admin') expect(first, route.path).toBe('admin');
      else expect(['account', 'admin'], route.path).not.toContain(first);
    }
  });

  it('have a name of their own for the browser tab, with staff pages marked as the back office', () => {
    const titles = PLANNED_ROUTES.map(tabTitle);
    expect(new Set(titles).size).toBe(titles.length);

    // The account and the back office each have a page called "Quotes".
    const quotes = (area: string) =>
      PLANNED_ROUTES.find((route) => route.area === area && route.title === 'Quotes');
    const [customers, staff] = [quotes('account'), quotes('admin')];
    expect(customers && tabTitle(customers)).toBe('Quotes');
    expect(staff && tabTitle(staff)).toBe('Quotes | Back office');
  });

  it('name the roles that will be allowed into each staff page', () => {
    for (const route of PLANNED_ROUTES.filter((entry) => entry.area === 'admin')) {
      expect(route.roles, route.path).toBeDefined();
    }
  });
});

describe('the marketplace is not part of this product', () => {
  // Both lists are asked, so that this holds even if the router and the table ever differ.
  it('has no seller address at all, in the route table or in the router', () => {
    for (const path of [...ALL_PATHS, ...configuredPaths]) {
      expect(path).not.toMatch(/seller|vendor|marketplace|settlement|payout|moderation/);
    }
  });

  it.each([
    '/seller',
    '/seller/register',
    '/seller/dashboard',
    '/admin/sellers',
    '/admin/moderation',
  ])('does not answer %s', (address) => {
    expect(isRouted(address)).toBe(false);
    expect(isConfigured(address)).toBe(false);
  });
});

describe('navigation', () => {
  const links = [
    ACCOUNT_LINK,
    SIGN_IN_LINK,
    REGISTER_LINK,
    ACCOUNT_ROOT,
    ADMIN_ROOT,
    CART_LINK,
    ALL_CATEGORIES_LINK,
    ...HELP_LINKS,
    ...BUSINESS_LINKS,
    ...POLICY_LINKS,
    ...SEGMENTS.map((segment) => ({ to: segment.to, label: segment.navLabel })),
    ...FOOTER_GROUPS.flatMap((group) => group.links),
    ...ACCOUNT_NAV,
    ...ADMIN_NAV.flatMap((group) => group.links),
  ];

  it.each(
    [...new Map(links.map((link) => [link.to, link])).values()].map((link) => [
      link.to,
      link.label,
    ]),
  )('%s ("%s") leads to a page that exists', (to) => {
    expect(isRouted(to)).toBe(true);
  });

  it('has no link without a label', () => {
    for (const link of links) expect(link.label.trim(), link.to).not.toBe('');
  });

  it('links to a policy page only for a policy that is written', () => {
    const written = new Set(POLICIES.map((policy) => `/policy/${policy.slug}`));
    for (const link of POLICY_LINKS) expect(written.has(link.to), link.to).toBe(true);
  });

  it('lists every account page that needs no id in the account menu', () => {
    const listed = new Set(ACCOUNT_NAV.map((link) => link.to));
    for (const route of PLANNED_ROUTES) {
      if (route.area === 'account' && !route.path.includes(':')) {
        expect(listed.has(`/${route.path}`), route.path).toBe(true);
      }
    }
  });

  it('lists every staff page that needs no id in the staff menu', () => {
    const listed = new Set(ADMIN_NAV.flatMap((group) => group.links).map((link) => link.to));
    for (const route of PLANNED_ROUTES) {
      if (route.area === 'admin' && !route.path.includes(':')) {
        expect(listed.has(`/${route.path}`), route.path).toBe(true);
      }
    }
  });

  it('offers the three kinds of buyer the store is arranged for', () => {
    expect(SEGMENTS.map((segment) => segment.code)).toEqual(['home', 'office', 'business']);
    for (const segment of SEGMENTS) expect(segment.to).toBe(`/solutions/${segment.code}`);
  });
});

describe('policies', () => {
  it('are all drafts until the owner approves them', () => {
    // An approved policy needs the owner's own text. None has been supplied (decisions D7, D8
    // and D12 in docs/PROJECT_PLAN.md).
    for (const policy of POLICIES) expect(policy.approved, policy.slug).toBe(false);
  });

  it('cover delivery, returns, privacy and terms', () => {
    expect(POLICIES.map((policy) => policy.slug).sort()).toEqual([
      'delivery',
      'privacy',
      'returns',
      'terms',
    ]);
  });
});
