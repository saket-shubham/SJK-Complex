import type { SegmentCode } from '@app/contracts';
import type { IconName } from '~/components/ui/icon';

// Everything the header, the menu drawer and the footer link to, in one place. A test checks
// that each address here belongs to a route that exists (site/route-table.ts), so the
// navigation cannot point at nothing.

export interface NavLink {
  to: string;
  label: string;
}

export interface Segment {
  code: SegmentCode;
  to: string;
  /** Short label for navigation: "For home". */
  navLabel: string;
  /** Page title. */
  title: string;
  /** One line for tiles and search engines. */
  summary: string;
  /** Opening paragraph of the segment's page. */
  intro: string;
  icon: IconName;
}

/** "Shop by requirement": the three kinds of buyer the store is arranged for. */
export const SEGMENTS: readonly Segment[] = [
  {
    code: 'home',
    to: '/solutions/home',
    navLabel: 'For home',
    title: 'Hardware for your home',
    summary: 'Fittings, fixings and storage for repairs and improvements around the house.',
    intro:
      'Replacing a hinge, fitting out a kitchen or putting up shelves: these are the categories that cover jobs around a house or flat.',
    icon: 'home',
  },
  {
    code: 'office',
    to: '/solutions/office',
    navLabel: 'For offices',
    title: 'Supplies for offices and facilities',
    summary: 'Upkeep supplies for offices, shops and commercial buildings.',
    intro:
      'Doors that close properly, tidy cabling, washroom fittings and storage: the categories a facilities or admin team orders from most.',
    icon: 'office',
  },
  {
    code: 'business',
    to: '/solutions/business',
    navLabel: 'For business',
    title: 'Hardware for contractors and businesses',
    summary: 'Pack quantities for projects, with quotations for larger orders.',
    intro:
      'Fit-outs and maintenance contracts need the same items in quantity. These categories are sold by the pack, and a list of what you need can be sent for a quotation.',
    icon: 'business',
  },
];

export const HELP_LINKS: readonly NavLink[] = [
  { to: '/help', label: 'Help' },
  { to: '/contact', label: 'Contact' },
];

export const BUSINESS_LINKS: readonly NavLink[] = [
  { to: '/bulk-quote', label: 'Request a bulk quote' },
  { to: '/business', label: 'Business purchasing' },
  { to: '/business/apply', label: 'Apply for a business account' },
];

export const POLICY_LINKS: readonly NavLink[] = [
  { to: '/policy/delivery', label: 'Delivery information' },
  { to: '/policy/returns', label: 'Returns and refunds' },
  { to: '/policy/privacy', label: 'Privacy' },
  { to: '/policy/terms', label: 'Terms of use' },
];

export const ACCOUNT_LINK: NavLink = { to: '/account', label: 'Account' };
export const SIGN_IN_LINK: NavLink = { to: '/login', label: 'Sign in' };
export const REGISTER_LINK: NavLink = { to: '/register', label: 'Create an account' };
/** The first crumb of every page in the account area, and of every page in the back office. */
export const ACCOUNT_ROOT: NavLink = { to: '/account', label: 'Your account' };
export const ADMIN_ROOT: NavLink = { to: '/admin', label: 'Back office' };

/** Where a visitor lands after signing in when they were not on their way somewhere else. */
export const AFTER_SIGN_IN = '/account';
/** Where a member of staff switches on two-step sign-in. */
export const TWO_STEP_SETUP = '/account/profile#two-step';
export const CART_LINK: NavLink = { to: '/cart', label: 'Cart' };
export const ALL_CATEGORIES_LINK: NavLink = { to: '/categories', label: 'All categories' };

export interface NavGroup {
  title: string;
  links: readonly NavLink[];
}

/** The footer's columns. Category links are added to the first column at run time. */
export const FOOTER_GROUPS: readonly NavGroup[] = [
  {
    title: 'Shop',
    links: [ALL_CATEGORIES_LINK, ...SEGMENTS.map(({ to, navLabel }) => ({ to, label: navLabel }))],
  },
  { title: 'Business buyers', links: BUSINESS_LINKS },
  {
    title: 'Support',
    links: [...HELP_LINKS, POLICY_LINKS[0] as NavLink, POLICY_LINKS[1] as NavLink],
  },
  {
    title: 'About this site',
    links: [
      POLICY_LINKS[2] as NavLink,
      POLICY_LINKS[3] as NavLink,
      { to: '/status', label: 'System status' },
    ],
  },
];

/** Links of the account area's side menu, in the order a customer needs them. */
export const ACCOUNT_NAV: readonly NavLink[] = [
  { to: '/account', label: 'Overview' },
  { to: '/account/orders', label: 'Orders' },
  { to: '/account/returns', label: 'Returns' },
  { to: '/account/quotes', label: 'Quotes' },
  { to: '/account/addresses', label: 'Addresses' },
  { to: '/account/profile', label: 'Profile' },
  { to: '/account/business', label: 'Company profile' },
  { to: '/account/wishlist', label: 'Wishlist' },
  { to: '/account/purchase-lists', label: 'Purchase lists' },
];

/** The staff area's menu, grouped the way the work is divided between roles. */
export const ADMIN_NAV: readonly NavGroup[] = [
  { title: 'Overview', links: [{ to: '/admin', label: 'Dashboard' }] },
  {
    title: 'Catalogue',
    links: [
      { to: '/admin/catalogue', label: 'Products' },
      { to: '/admin/categories', label: 'Categories' },
      { to: '/admin/brands', label: 'Brands' },
    ],
  },
  {
    title: 'Stock and supply',
    links: [
      { to: '/admin/inventory', label: 'Inventory' },
      { to: '/admin/suppliers', label: 'Suppliers' },
      { to: '/admin/delivery', label: 'Delivery areas' },
    ],
  },
  {
    title: 'Sales',
    links: [
      { to: '/admin/orders', label: 'Orders' },
      { to: '/admin/shipments', label: 'Shipments' },
      { to: '/admin/returns', label: 'Returns' },
      { to: '/admin/quotes', label: 'Quotes' },
      { to: '/admin/businesses', label: 'Businesses' },
      { to: '/admin/customers', label: 'Customers' },
    ],
  },
  {
    title: 'Control',
    links: [
      { to: '/admin/reports', label: 'Reports' },
      { to: '/admin/audit', label: 'Audit log' },
      { to: '/admin/settings', label: 'Settings' },
    ],
  },
];
