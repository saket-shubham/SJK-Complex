import {
  index,
  layout,
  route,
  type RouteConfig,
  type RouteConfigEntry,
} from '@react-router/dev/routes';
import { PLANNED_ROUTES, type Area } from './site/route-table';

// The site's addresses. Pages that are built have a file each. Pages that are designed but
// not built all share `routes/planned.tsx`, which shows the page's name, the phase that builds
// it and what it will do; their list is in site/route-table.ts.
//
// An address that is not listed here gets the "Page not found" page, through the catch-all
// route at the end. That is deliberate for the marketplace addresses (/seller/...,
// /admin/sellers): the store has one merchant.

function planned(area: Area): RouteConfigEntry[] {
  return PLANNED_ROUTES.filter((entry) => entry.area === area).map((entry) =>
    route(entry.path, 'routes/planned.tsx', { id: entry.id }),
  );
}

export default [
  // Built pages. Keep this list and BUILT_PATHS in site/route-table.ts the same; a test checks.
  index('routes/home.tsx'),
  route('categories', 'routes/categories.tsx'),
  route('c/:category', 'routes/category.tsx'),
  route('search', 'routes/search.tsx'),
  route('p/:slug', 'routes/product.tsx'),
  route('compare', 'routes/compare.tsx'),
  route('solutions/:segment', 'routes/segment.tsx'),
  route('brands', 'routes/brands.tsx'),
  route('brands/:slug', 'routes/brand.tsx'),
  route('collections', 'routes/collections.tsx'),
  route('collections/:slug', 'routes/collection.tsx'),
  route('help', 'routes/help.tsx'),
  route('contact', 'routes/contact.tsx'),
  route('policy/:slug', 'routes/policy.tsx'),
  route('status', 'routes/status.tsx'),
  route('design-system', 'routes/design-system.tsx'),
  route('wishlist', 'routes/wishlist.ts'),
  // The cart is anybody's; the checkout and a placed order ask who is signed in themselves.
  route('cart', 'routes/cart.tsx'),
  route('checkout', 'routes/checkout.tsx'),
  route('checkout/order/:id', 'routes/checkout-order.tsx'),
  // Paying (Phase 8). The simulator's page stands in for a payment provider's and asks nobody
  // to sign in; the result and the confirmation ask who is signed in themselves.
  route('sandbox/payment/:ref', 'routes/sandbox-payment.tsx'),
  route('checkout/payment-result', 'routes/payment-result.tsx'),
  route('order-confirmation/:id', 'routes/order-confirmation.tsx'),
  route('robots.txt', 'routes/robots-txt.ts'),
  route('sitemap.xml', 'routes/sitemap-xml.ts'),

  // Signing in, registering and the pages that emailed links open.
  route('login', 'routes/login.tsx'),
  route('login/code', 'routes/login-code.tsx'),
  route('logout', 'routes/logout.tsx'),
  route('register', 'routes/register.tsx'),
  route('verify-email', 'routes/verify-email.tsx'),
  route('forgot-password', 'routes/forgot-password.tsx'),
  route('reset-password', 'routes/reset-password.tsx'),
  route('business/apply', 'routes/business-apply.tsx'),

  // Buying as a business, and asking for a quotation (Phase 9). The request page is open to
  // everybody and asks who is signed in itself.
  route('business', 'routes/business.tsx'),
  route('bulk-quote', 'routes/bulk-quote.tsx'),

  // Planned pages of the public store, inside the store's header and footer.
  ...planned('store'),

  // A customer's own pages: the store's header and footer, plus the account menu. The layout
  // lets nobody in who is not signed in; that covers the planned pages too.
  layout('routes/account-layout.tsx', [
    route('account', 'routes/account.tsx'),
    route('account/profile', 'routes/account-profile.tsx'),
    route('account/addresses', 'routes/account-addresses.tsx'),
    route('account/addresses/new', 'routes/account-address-new.tsx'),
    route('account/addresses/:id', 'routes/account-address-edit.tsx'),
    route('account/business', 'routes/account-business.tsx'),
    route('account/orders', 'routes/account-orders.tsx'),
    route('account/orders/:id', 'routes/account-order.tsx'),
    route('account/orders/:id/summary', 'routes/account-order-summary.tsx'),
    route('account/returns', 'routes/account-returns.tsx'),
    route('account/returns/new', 'routes/account-return-new.tsx'),
    route('account/quotes', 'routes/account-quotes.tsx'),
    route('account/quotes/:id', 'routes/account-quote.tsx'),
    route('account/quotes/:id/revisions/:revisionNo', 'routes/account-quote-revision.tsx'),
    route('account/wishlist', 'routes/account-wishlist.tsx'),
    route('account/purchase-lists', 'routes/account-purchase-lists.tsx'),
    route('account/purchase-lists/:id', 'routes/account-purchase-list.tsx'),
    ...planned('account'),
  ]),

  // The staff back office, which has a frame of its own. The layout lets in staff only.
  layout('routes/admin-layout.tsx', [
    route('admin', 'routes/admin-dashboard.tsx'),
    route('admin/customers', 'routes/admin-customers.tsx'),
    route('admin/customers/:id', 'routes/admin-customer.tsx'),
    route('admin/businesses', 'routes/admin-businesses.tsx'),
    route('admin/businesses/:id', 'routes/admin-business.tsx'),
    route('admin/settings', 'routes/admin-settings.tsx'),
    route('admin/audit', 'routes/admin-audit.tsx'),
    route('admin/reports', 'routes/admin-reports.tsx'),
    route('admin/reports/:report/file.csv', 'routes/admin-report-file.ts'),
    route('admin/catalogue', 'routes/admin-catalogue.tsx'),
    route('admin/catalogue/new', 'routes/admin-catalogue-new.tsx'),
    route('admin/catalogue/import', 'routes/admin-import.tsx'),
    route('admin/catalogue/import/:id', 'routes/admin-import-job.tsx'),
    route('admin/catalogue/import/:id/rejected.csv', 'routes/admin-import-rejected.ts'),
    route('admin/catalogue/:id', 'routes/admin-product.tsx'),
    route('admin/catalogue/:id/variants/new', 'routes/admin-variant-new.tsx'),
    route('admin/catalogue/:id/variants/:variantId', 'routes/admin-variant.tsx'),
    route('admin/categories', 'routes/admin-categories.tsx'),
    route('admin/categories/:id', 'routes/admin-category.tsx'),
    route('admin/brands', 'routes/admin-brands.tsx'),
    route('admin/collections', 'routes/admin-collections.tsx'),
    route('admin/collections/:id', 'routes/admin-collection.tsx'),
    route('admin/inventory', 'routes/admin-inventory.tsx'),
    route('admin/inventory/untracked', 'routes/admin-inventory-untracked.tsx'),
    route('admin/inventory/warehouses', 'routes/admin-warehouses.tsx'),
    route('admin/inventory/:id', 'routes/admin-stock.tsx'),
    route('admin/suppliers', 'routes/admin-suppliers.tsx'),
    route('admin/suppliers/:id', 'routes/admin-supplier.tsx'),
    route('admin/delivery', 'routes/admin-delivery.tsx'),
    route('admin/delivery/methods', 'routes/admin-delivery-methods.tsx'),
    route('admin/delivery/methods/:id', 'routes/admin-delivery-method.tsx'),
    route('admin/orders', 'routes/admin-orders.tsx'),
    route('admin/orders/:id', 'routes/admin-order.tsx'),
    route('admin/shipments', 'routes/admin-shipments.tsx'),
    route('admin/returns', 'routes/admin-returns.tsx'),
    route('admin/returns/:id', 'routes/admin-return.tsx'),
    route('admin/quotes', 'routes/admin-quotes.tsx'),
    route('admin/quotes/:id', 'routes/admin-quote.tsx'),
    ...planned('admin'),
  ]),

  // Everything else: "Page not found". It must stay last in meaning, though the router ranks
  // a catch-all below every other route wherever it is listed.
  route('*', 'routes/not-found.tsx'),
] satisfies RouteConfig;
