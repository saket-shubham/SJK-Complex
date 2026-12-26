# UI and UX Specification

Phase 0 baseline, 18 December 2026. Implemented and inspected in a browser in Phase 2 (19 December 2026). Sections 1 to 8 are the specification for the whole product; where Phase 2 built something differently, the text says so. Section 9 records what Phase 1 built, section 10 what Phase 2 built, section 11 what Phase 3 built, section 12 what Phase 4 built, section 13 what Phase 5 built and section 14 what Phase 6 built. Sections 15 to 20 record Phases 7 to 11 and Phase 15.

## 1. Design direction

An original industrial-commerce identity: calm warm-neutral surfaces, deep navy text, and one amber accent reserved for the primary action on each screen. Technical data (SKU, dimensions, pack size) is treated as first-class content, set in tabular figures and never hidden behind tabs on desktop.

Principles:

- One primary action per view. Amber marks it; everything else is navy outline or text.
- Price, pack unit and availability are always shown together. Since Phase 6 a product page says "In stock" or "Out of stock" for the chosen size, from the store's records, and never how many; a card says nothing about stock yet (section 14).
- Unknown is shown as "Not specified". Nothing is invented to fill a gap.
- Demo data is labelled wherever it appears.
- Status is never conveyed by colour alone; every status has text and an icon.

Brand: "KP", short for "Krishna Ply", chosen by the owner and shown with a placeholder mark (a hexagonal nut drawn for this project) and with a "Demo" label on every page. Titles and share previews say "KP (demo)". The mark is replaced when the owner has a logo (decision D1).

Since 26 December 2026 every page of the store is drawn in peacock blue and orange, in Archivo and with square corners (section 22, [ADR 0030](adr/0030-peacock-palette-for-the-store.md)). The navy, the amber and the typefaces described here and in section 2 are those of the back office. The principles hold for both.

## 2. Design tokens

### Colour

Contrast ratios were computed with the WCAG 2.x formula on 18 December 2026.

| Token | Value | Use | Contrast |
|---|---|---|---|
| `canvas` | `#FAF8F5` | Page background | |
| `surface` | `#FFFFFF` | Cards, inputs, tables | |
| `sunken` | `#F1EDE6` | Section bands, table headers | |
| `ink` | `#14213D` | Body text, headings | 15.07 on canvas, 15.97 on surface |
| `ink-muted` | `#556070` | Secondary text | 6.02 on canvas, 5.46 on sunken |
| `border` | `#DDD6CB` | Decorative dividers only | |
| `border-strong` | `#7D8694` | Input and control borders | 3.68 on surface, 3.47 on canvas |
| `accent` | `#F59E0B` | Primary button background | Text on it must be `ink`: 7.44 |
| `accent-hover` | `#E08A00` | Primary button hover | `ink` on it: 5.94 |
| `link` | `#9A4B00` | Text links | 5.86 on canvas |
| `focus` | `#1D4ED8` | Focus ring | 6.32 on canvas, 3.12 against accent |
| `inverse` | `#14213D` | Header band, footer | White on it: 15.97; accent on it: 7.44 |

White text on the amber accent measures 2.15 and is not allowed.

Semantic status pairs (text on tinted background):

| Status | Text | Background | Contrast |
|---|---|---|---|
| Success | `#166534` | `#E8F5EC` | 6.35 |
| Warning | `#854D0E` | `#FEF6DC` | 6.34 |
| Danger | `#B42318` | `#FDECEA` | 5.75 |
| Info | `#1E4E8C` | `#E8F0FA` | 7.24 |
| Neutral | `#465063` | `#ECEEF1` | 6.98 |

### Typography

Self-hosted open-licence fonts (SIL Open Font License), loaded with `font-display: swap` ([ADR 0013](adr/0013-fonts-icons-and-drawings.md)).

| Role | Family | Sizes (px) |
|---|---|---|
| Headings | Barlow Semi Condensed, 600 | 40, 32, 24, 20 |
| Body and UI | Inter, 400 and 600 | 18 opening paragraphs, 16 base, 14 secondary, 12 labels and captions |
| SKU and codes | JetBrains Mono, 500 | 14 on a product page, 12 on a card |

Running text is never below 14 px; 12 px is for labels, captions and the code on a card. Line height is 1.5 for body and 1.2 for headings. The scale as built is 12, 14, 16, 18, 20, 24, 32 and 40 px: Phase 2 added 18 px and dropped the 13 px step the baseline gave to codes.

The store is set in Archivo, with values of its own for the colour tokens and square corners (section 22).

### Spacing, shape and motion

| Token | Values |
|---|---|
| Spacing scale | 4, 8, 12, 16, 24, 32, 48, 64 px |
| Radii | 4 px controls, 8 px cards, full for pills |
| Shadows | `sm` for cards on hover, `md` for menus, `lg` for dialogs |
| Focus | 2 px `focus` ring with 2 px offset, on every interactive element. On `inverse` surfaces the ring is white: the blue measures 2.38 against the navy, below the 3:1 a focus indicator needs |
| Touch targets | At least 44 by 44 px |
| Motion | 150 ms ease for hover and menus; removed under `prefers-reduced-motion` |
| Content width | 1280 px maximum, 16 px gutters on mobile, 24 px from 768 |

### Breakpoints

Layouts are checked at 360, 768, 1024 and 1440 CSS pixels.

| Width | Product grid | Category grid | Navigation |
|---|---|---|---|
| 360 | 2 columns | 2 columns | Menu drawer, search behind a magnifier in the header, filter drawer |
| 768 | 3 columns | 4 columns | Menu drawer, inline search |
| 1024 | 3 columns with filter sidebar | 4 columns | Header with its own menus |
| 1440 | 4 columns with filter sidebar | 4 columns | Header with its own menus |

The header was redrawn on 26 December 2026 (section 21); what this paragraph says of it was so until then. As built in Phase 2: search moves into the header row from 768 px; the menu button gives way to the category bar, the buyer-type links and the "Bulk quote" button from 1024 px; the product grid goes to four columns from 1280 px. Filters, and so the filter drawer and sidebar, are Phase 5.

## 3. Component inventory

| Group | Components |
|---|---|
| Primitives | Button, IconButton, Link, Input, Textarea, Select, Checkbox, Radio, Switch, QuantityStepper, Badge, StatusPill, Tooltip |
| Feedback | Toast, Alert, Skeleton, Spinner, EmptyState, ErrorState, DemoBanner |
| Overlays | Dialog, ConfirmDialog, Drawer, Menu, Popover |
| Navigation | Header, SearchBox with suggestions, CategoryMenu, MobileNav, Breadcrumb, Tabs, Pagination, Footer, SkipLink |
| Data | Table, DataTable (sort, filter, paginate), SpecTable, DescriptionList, Timeline |
| Commerce | ProductCard, PriceBlock, TierPriceTable, VariantPicker, ImageGallery, PinCheck, AvailabilityLabel, CartLine, OrderSummary, AddressCard, AddressForm |
| B2B | QuoteItemEditor, QuoteRevisionView, BusinessStatusCard |
| Admin | AdminShell, FilterBar, FormSection, AuditTrail, ImportPreview, StockAdjustDialog |

Every form field has a visible label, inline error text linked with `aria-describedby`, and an error summary on submit for long forms.

This is the inventory for the whole product. Section 10 lists which of these exist after Phase 2 and where the rest arrive; section 11 lists what Phase 3 added.

## 4. Route and screen inventory

Rendering: SSR means server-rendered and indexable; CSR means client-rendered with `noindex`. See [adr/0002-react-vite-rendering.md](adr/0002-react-vite-rendering.md).

As built, every page is rendered on the server, the ones marked CSR included, so each works before its scripts load. What the column still decides is whether a page may be indexed: only SSR pages can be, and only once the owner opens the site ([ADR 0015](adr/0015-search-engine-visibility.md)). Every route in these tables is registered, and since Phase 11 every one of them is a built page.

### Public store

| Route | Screen | Pri | Phase | Render | Key components | FR |
|---|---|---|---|---|---|---|
| `/` | Home | P0 | 2 | SSR | Hero, segment tiles, category grid, featured products, bulk call to action | FR-01 |
| `/categories` | All categories | P0 | 2 | SSR | Category grid | FR-01 |
| `/c/:category` | Category listing | P0 | 2 interim, 5 built | SSR | Breadcrumb, filters, sort, ProductCard, Pagination | FR-01, FR-03 |
| `/search` | Search results | P0 | 2 interim, 5 built | CSR | SearchBox, filters, EmptyState | FR-02, FR-03 |
| `/p/:slug` | Product detail | P0 | 2 interim, 4 (sizes, specifications, pictures), 5 built (size chooser, delivery check, related products) | SSR | ImageGallery, VariantPicker, PriceBlock, TierPriceTable, PinCheck, SpecTable | FR-04, FR-06 |
| `/solutions/:segment` | Shop by requirement | P0 minimal, P1 curated | 2, 11 | SSR | Category list for the segment | FR-01 |
| `/brands`, `/brands/:slug` | Brands | P1 | 11, built | SSR | Brand list, listing | FR-01 |
| `/collections`, `/collections/:slug` | Collections staff put together | P1 | 11, built | SSR | Collection tiles, product list | FR-01 |
| `/compare` | Compare | P1 | 11, built | CSR | Comparison table | FR-08 |
| `/bulk-quote` | Bulk quote request | P0 | 9, built | CSR | QuoteItemEditor, PinCheck | FR-17 |
| `/business` | Business purchasing overview | P0 | 9, built | SSR | Explainer, entry points | FR-16 |
| `/business/apply` | Business application | P0 | 3 | CSR | Company form, document upload | FR-16 |
| `/help`, `/contact` | Support | P0 | 2 | SSR | Contact details, complaint process | |
| `/policy/:slug` | Policies | P0 | 2 | SSR | Policy text, marked draft until approved | |

Added in Phase 2, none of them for search engines:

| Route | What it is |
|---|---|
| `/status` | The "System status" page that Phase 1 put at `/` |
| `/design-system` | Reference page: every token and component with a working example |
| `/wishlist` | Forwards permanently to `/account/wishlist` (conflict C14) |
| `/robots.txt`, `/sitemap.xml` | Generated answers for crawlers |
| Any other address | "Page not found", status 404, inside the store's header and footer |

### Checkout and account

| Route | Screen | Pri | Phase | Key components | FR |
|---|---|---|---|---|---|
| `/cart` | Cart | P0 | 7, built | Lines with quantity forms, the delivery check for the cart, summary | FR-05, FR-06 |
| `/checkout` | Checkout | P0 | 7, built | Sign-in gate, address and method choices, `OrderLines`, `Totals`, terms. Payment joins in Phase 8 | FR-06, FR-09 |
| `/checkout/order/:id` | A placed order, until it is paid for | P0 | 7, built; paying in 8 | Status, "Pay now", `OrderLines`, addresses, `Totals`, cancel. A paid order is shown in the account | FR-09, FR-10 |
| `/sandbox/payment/:ref` | The payment simulator's page | P0 | 8, built | `SimulatorNote`, one button for each outcome a provider can report. Exists only while the simulator is in use | FR-10 |
| `/checkout/payment-result` | Payment result | P0 | 8, built | Waiting, failed, unfinished, under review and closed, each from the server's state; asks again by itself while it waits | FR-10 |
| `/order-confirmation/:id` | Confirmation | P0 | 8, built | Order reference, amount received, what happens next | FR-11 |
| `/login`, `/login/code`, `/logout`, `/register` | Sign in, sign-in code, sign out, register | P0 | 3, built | Auth forms | FR-07 |
| `/verify-email`, `/forgot-password`, `/reset-password` | Verification and recovery | P0 | 3, built | Token states: valid, and one state for expired, used or wrong | FR-07 |
| `/account` | Overview | P0 | 3, built | Account details, business status. Recent orders and quotes join in Phases 8 and 9 | FR-07 |
| `/account/profile`, `/account/addresses`, `/account/addresses/new`, `/account/addresses/:id` | Profile, password, two-step sign-in, addresses | P0 | 3, built | Forms, address blocks | FR-07 |
| `/business/apply` | Apply for a business account | P0 | 3, built | Business form | FR-16 |
| `/account/orders`, `/account/orders/:id` | Orders | P0 | 8, built | DataTable, `OrderTimeline`, `PaymentFacts`, `ShipmentFacts`, `RefundList`, summary link, return action, cancel | FR-11 |
| `/account/orders/:id/summary` | Order summary (not a tax invoice) | P0 | 8, built | The document, "Print" | FR-13 |
| `/account/returns`, `/account/returns/new` | Returns | P0 | 8, built | Return form, status list | FR-14 |
| `/account/business` | Company profile | P0 | 3, built | Status, details, correction form | FR-16 |
| `/account/quotes`, `/account/quotes/:id`, `/:id/revisions/:revisionNo` | Quotes and one revision to print | P0 | 9, built | QuoteRevisionView, accept and decline | FR-17, FR-19 |
| `/account/wishlist` | Wishlist | P1 | 11, built | ProductCard list | FR-08 |
| `/account/purchase-lists`, `/account/purchase-lists/:id` | Purchase lists, reorder | P1 | 11, built | List editor | FR-20 |

All of these are `noindex`, and require sign-in except `/cart`, `/login`, `/register`, `/business/apply` (which explains the account to a visitor and shows the form once signed in) and the token pages. As built in Phase 3 they are rendered on the server like every other page, so each works with scripts switched off.

### Staff back office

All under `/admin`, client-rendered, `noindex`, absent from public navigation and protected on the server.

| Route | Screen | Phase | Roles | FR |
|---|---|---|---|---|
| `/admin` | Dashboard: orders, stock, quotes, exceptions | 10, built | Any staff | FR-22 |
| `/admin/catalogue`, `/new`, `/:id`, `/:id/variants/new`, `/:id/variants/:variantId` | Products, their sizes and prices, publication, pictures | 4, built | Catalogue, admin | FR-21 |
| `/admin/catalogue/import`, `/import/:id`, `/import/:id/rejected.csv` | Import from a CSV file: check, result, report of rejected rows | 4, built | Catalogue, admin | FR-21 |
| `/admin/categories`, `/admin/categories/:id`, `/admin/brands` | Categories with their specifications, and brands | 4, built | Catalogue, admin; adding, hiding and restricting a category: admin | FR-21 |
| `/admin/inventory`, `/untracked`, `/warehouses`, `/:id` | Stock records, sizes without one, warehouses, and one record with its holds and history | 6, built | Inventory, admin | FR-12, FR-21 |
| `/admin/suppliers`, `/admin/suppliers/:id` | Suppliers and what each supplies | 6, built | Inventory, admin; approving and suspending: admin | FR-21 |
| `/admin/delivery`, `/admin/delivery/methods`, `/admin/delivery/methods/:id` | PIN codes and their areas, delivery methods, charges | 6, built | Inventory, admin | FR-06 |
| `/admin/orders`, `/admin/orders/:id`, `/admin/shipments` | Orders: find, pack, send, deliver, cancel, refund a payment that waits for staff; shipments | 8, built | Orders, admin; support reads | FR-11, FR-22 |
| `/admin/returns`, `/admin/returns/:id` | Returns: accept, refuse, record returned goods (which refunds them) | 8, built | Orders, admin; support reads, accepts and refuses | FR-14 |
| `/admin/businesses`, `/admin/businesses/:id` | Business verification (built in Phase 3). Credit terms are not built | 3 | Sales, admin | FR-16 |
| `/admin/quotes`, `/admin/quotes/:id` | Quote queue and revisions | 9, built | Sales, admin; orders and support read | FR-18 |
| `/admin/customers`, `/admin/customers/:id` | Customer lookup (minimal fields) | 10, built | Support, orders, sales, admin; suspending: admin | FR-22 |
| `/admin/reports`, `/admin/reports/:report/file.csv` | Exports | 10, built | By area | FR-23 |
| `/admin/audit`, `/admin/settings` | Audit log and staff roles (built in Phase 3); a configuration screen is not built | 3 | Admin | FR-23 |
| `/admin/collections`, `/admin/collections/:id` | Collections | 11, built | Catalogue, admin; showing and hiding: admin | FR-21 |

### Future routes

`/seller/*`, `/admin/sellers` and `/admin/moderation` are not registered in the router and return the standard not-found page.

## 5. Navigation

- Desktop header: wordmark, search with suggestions, delivery PIN, bulk enquiry, account, cart with count. Category bar beneath.
- Mobile header: menu button, wordmark, account, cart. Search on its own row. Categories in the drawer.
- Footer: support, delivery and returns, privacy, terms, contact.
- A skip link is the first focusable element on every page.
- Until a route is implemented, it renders a labelled "Planned" page naming the phase. No link leads to a dead end.

As built in Phase 2, three parts of the header wait for the feature behind them, and are absent instead of being shown as controls that do nothing:

| Part | State | Arrives |
|---|---|---|
| Suggestions while typing | The search box works; it submits to the results page | Phase 5 |
| Delivery PIN | Not in the header. The check is on the product page (Phase 5), with methods and charges since Phase 6, and on the cart for the whole cart since Phase 7 | Not planned for the header: the two checks answer for a size and for a cart, which a header box could not |
| Cart count | Built in Phase 7: the number of lines of the cart, absent while the cart is empty | Built |

The header also carries a strip above it saying "Demo: sample products and prices. No payment is taken" (until Phase 7: "Orders are not taken"), with links to the three buyer types, help and contact from 1024 px. The footer has five headed groups (Shop, Categories, Business buyers, Support, About this site), states that this is a demonstration build under a placeholder name, and links to the font licences. The account area keeps the store's header and footer and adds its own menu of nine pages. The back office has a frame of its own, with no search and no cart, a menu of sixteen pages in five groups and a link back to the store. Since Phases 9 to 11 the back-office menu is in six groups: Overview, Orders, Catalogue, Stock and delivery, People and Records, and shows each person the pages their roles open.

## 6. Cross-screen states

Every data-driven screen implements all of these:

| State | Behaviour |
|---|---|
| Loading | Skeleton matching the final layout; no layout shift |
| Empty | Plain explanation and one useful next action |
| Unavailable | Item stays visible, labelled, with purchase disabled and quote offered where allowed |
| Validation error | Inline message per field, focus moved to the first error |
| Server error | Message with the request reference and a retry |
| Unauthorised | Redirect to sign-in, then back to the intended page |
| Forbidden | Clear "no access" page; never a blank screen |

List and search state (filters, sort, page) lives in the URL and survives back navigation.

Section 10 says which of these states exist after Phase 2. Two were added to the list there: "content unavailable", for a page whose data cannot be fetched, and "planned", for a route that is not built yet.

## 7. Accessibility checks

Target: WCAG 2.2 level AA as a working goal. No conformance claim is made.

| Check | Method | When |
|---|---|---|
| Colour contrast | Token table above; axe | Phase 2, then every UI phase |
| Keyboard operation, visible focus, no traps | Manual walk of each new journey | Every UI phase |
| Landmarks, one `h1`, heading order | axe and manual | Every UI phase |
| Form labels, errors announced | Component tests and axe | Every form |
| Dialog and drawer focus management, Escape closes | Component tests | Phase 2 |
| Images have meaningful alternative text | Catalogue validation requires it | Phase 4 |
| Reflow at 360 px and 200% zoom without horizontal scroll | Manual | Every UI phase |
| Reduced motion respected | Manual with OS setting | Phase 2 |
| Status not by colour alone | Review of StatusPill and AvailabilityLabel | Phase 2 |

Phase 2 turned most of the manual checks into tests that run on every `npm run test:e2e`; section 10 lists them. Still manual, and not yet done: a pass with a screen reader, and 200% zoom.

## 8. Assets and content rules

- Product and category images are original illustrations or licensed images with the source and licence recorded in `product_media`. No hotlinking and no competitor screenshots. Since 26 December 2026 there is one exception, on a development computer only: a stand-in picture from another site, marked "Sample picture" on every card and page, until the owner's own photographs replace it ([ADR 0028](adr/0028-stand-in-pictures.md)). A card shows the product's first picture; without one it shows the category's drawing.
- No star ratings, review counts, "bestseller" badges, sales counters or delivery-time promises.
- Prices show the pack unit, for example "₹240 per pack of 10". Tax wording appears only once tax configuration is approved.
- Policy pages carry a "Draft, not yet approved" notice until the owner signs them off.

## 9. Built in Phase 1

Phase 1 is the technical foundation, not the design phase. It built only what one temporary page needed, and built it to this specification so Phase 2 extends it instead of replacing it. The table is the record of that phase; the last column says what Phase 2 did with each item.

| Item | State after Phase 1 | After Phase 2 |
|---|---|---|
| Colour tokens | In `apps/web/app/app.css` as Tailwind theme values. Tailwind's own palette is removed, so only a token can be used as a colour | Unchanged. Type sizes, radii and shadows are now restricted to tokens the same way |
| Fonts | The three families are named in the theme. They are not self-hosted yet, so system fonts render until Phase 2 adds the font files | Self-hosted |
| Focus ring | Implemented as specified, including the white ring on the header and footer bands | Unchanged |
| StatusPill | First component from the inventory: icon and text for success, warning, danger and neutral | Unchanged |
| Page frame | Skip link first, header band with the text wordmark and a "Demo" badge, one `main` region, footer band stating that this is a demonstration build. `lang="en-IN"`. Search engines are told not to index | Replaced by the store header and footer of section 10, which keep each of these properties |
| `/` | A "System status" page showing the web server, API, database and migrations, with loading, not-ready and unreachable states. Phase 2 replaces it with the home page | The home page. The status page is at `/status`, unchanged |
| Not found | The standard page with status 404 and a link home. `/seller`, `/seller/register` and `/admin/sellers` are tested to land on it | Now inside the full store frame, with a second link to the categories |

Two rules that the Content Security Policy ([ADR 0011](adr/0011-web-server-single-origin.md)) adds for every later screen, both enforced by ESLint:

- No `style` attribute on elements. Use a token-based class.
- No raw HTML injection (`dangerouslySetInnerHTML`). Text is rendered as text.

Checks that Phase 1 put into every `npm run test:e2e`, at 1440 and at 360 pixels wide: axe against WCAG 2.0, 2.1 and 2.2 levels A and AA on the status page (ready, not ready, unreachable) and the not-found page; one `h1` and the three landmarks; a keyboard walk from the skip link to the page's action with a visible focus ring; no sideways scrolling; the action at least 44 pixels tall; and the page working with JavaScript switched off. They still run, in `e2e/status.spec.ts` and `e2e/foundation.spec.ts`.

## 10. Built in Phase 2

Phase 2 built the design system and the storefront shell, and inspected them in a browser at 360, 768, 1024 and 1440 pixels. This section records what exists. Results of the checks are in [PROJECT_STATUS.md](PROJECT_STATUS.md).

### Design system

| Item | State |
|---|---|
| Tokens | All of section 2, in `apps/web/app/app.css`. Tailwind's own colours, type sizes, radii and shadows are switched off, so a value that is not a token does not exist as a class |
| Fonts | Self-hosted: seven files, three of them preloaded ([ADR 0013](adr/0013-fonts-icons-and-drawings.md)) |
| Icons | 21 original line icons in `components/ui/icon.tsx`. Always decoration: the words beside or inside a control name it |
| Motif | One decorative device, the tick marks of a steel rule under a page heading. Hidden from screen readers |
| Drawings | One for each launch category, a carton for a category without one, and the hinge on the home page. All original |
| Reference page | `/design-system` shows every token and component with a working example. It is for the people building the site and is kept from search engines |

Components, under `apps/web/app/components`:

| Group | Built | Files |
|---|---|---|
| Primitives | Button and ButtonLink (primary, secondary, inverse), text link, TextInput, Select, Badge, StatusPill, Icon | `ui/button.tsx`, `ui/field.tsx`, `ui/feedback.tsx`, `status-pill.tsx`, `ui/icon.tsx` |
| Feedback | Alert, EmptyState, ErrorState, Skeleton, Spinner, Toast, navigation progress bar | `ui/feedback.tsx`, `ui/toast.tsx`, `layout/navigation-progress.tsx` |
| Overlays | Dialog and Drawer, both on the browser's own modal dialog | `ui/dialog.tsx`, `ui/drawer.tsx`, `ui/use-modal.ts` |
| Navigation | Store header, search form, category bar, menu drawer, store footer, skip link, Breadcrumb, PageHeader, SectionHeading, Tabs, Pagination | `layout/`, `ui/page-header.tsx`, `ui/tabs.tsx`, `ui/pagination.tsx` |
| Data | DataTable | `ui/table.tsx` |
| Commerce | ProductCard and its grid, CategoryCard and its grid, LinkCard | `catalogue/`, `ui/card.tsx` |
| Frames | Account frame; back-office frame | `apps/web/app/routes/account-layout.tsx`, `apps/web/app/routes/admin-layout.tsx`, `layout/admin-chrome.tsx` |
| Placeholder | PlannedPage | `planned-page.tsx` |

Not built yet: Checkbox, Radio, Switch, Textarea, QuantityStepper and Tooltip (with the first forms that need them, Phases 3 and 7); Menu and Popover (Phase 3); search suggestions, filters and sorting (Phase 5); the remaining commerce components (Phases 5 to 8); the B2B and admin components (Phases 4 to 10).

How the components behave. Each line is checked by a test:

- A control is at least 44 by 44 px. The one exception is a link inside a line of text.
- A card is one link. Its title is the link and the whole card is the target, so the keyboard meets one stop per card.
- A product card shows only what the API sent: name, code, category, pack and the price of one pack. A sample product and its price are labelled "Demo". There is no stock line, rating, review count, discount, delivery promise or buy button.
- A form field has a visible label, an optional hint, and an error message in words tied to the field. An invalid field is marked as invalid and receives focus.
- A toast appears in a live region and does not take focus. An error stays until dismissed; the others leave after six seconds.
- A dialog or drawer holds keyboard focus while open, closes with Escape, with its close button or with a click outside it, and gives focus back to what opened it.
- Tabs follow the arrow keys, Home and End. Their panels stay in the page, so all of them can be read when scripts are off.
- Pagination is ordinary links, with the current page marked.
- A table has a caption and row headings, and scrolls inside its own frame on a narrow screen. The caption stays in view, in full, while the columns scroll. A column can be told to stay on one line, so a product code is never broken.
- EmptyState and ErrorState take the heading level that fits where they stand: second level in place of a page's content, one below the section's heading inside a section.
- Sizes keep to their units when a line breaks ("40 mm" and "M8 × 40" stay together).
- Movement lasts 150 to 200 ms and is removed for people who ask their device for reduced motion.

### Screens

| Route | State after Phase 2 |
|---|---|
| `/` | Home: one promise and one main action, the hinge drawing, shop by need (the three buyer types), the eight categories, eight sample products, a band for buyers of quantity, and links to help and policies |
| `/`, since Phase 15 | The hinge drawing and "shop by need" gave way to the cabinet story, and the sections below it were redrawn (section 20) |
| `/categories` | The eight categories |
| `/c/:category` | Interim category page: what the category covers, its sample products, the other categories, and a notice that filters and sorting are planned for Phase 5 |
| `/solutions/:segment` | Home, office and business: the categories that matter to each. The business page also points to quotations and business accounts, both labelled as planned |
| `/p/:slug` | Interim product page: name, code, pack, price of one pack, the category drawing with a caption saying it is not a photograph, and a notice of what is not built. No control that buys |
| `/search` | Works against the sample catalogue (section below) |
| `/help`, `/contact` | Help answers from what is true today. Contact says that there is no phone number, email address or opening hours yet (decision D15) |
| `/policy/:slug` | Delivery, returns, privacy and terms, each a draft that states no terms, periods or amounts until the owner approves it (decisions D7, D8, D12) |
| `/status`, `/design-system` | See section 4 |
| The other 42 routes of section 4 | A labelled "Planned" page: 15 in the store, 11 in the account, 16 in the back office |

A planned page says "Planned" and the phase that builds it, what the page will do, the requirement it serves and, for a staff page, the roles that will be allowed in. It has no form, field or button, and states that nothing can be entered or submitted. The account and back-office frames carry a notice that they are previews without sign-in.

### States

| State | Built in Phase 2 |
|---|---|
| Loading | A thin bar across the top of the window while the next page is fetched, shown only if that takes more than a fifth of a second. The search page shows "Searching…" and grey card shapes |
| Empty | Search with no results, with a second search form and a link to the categories; search with nothing typed; a category with no products |
| Content unavailable | When the API cannot be reached, a page that needs the catalogue keeps its header, footer and fixed parts, answers 503, and shows ErrorState with the request reference and no technical detail. Pages that need nothing from the API are unaffected |
| Validation error | The over-long search (status 400, an alert, and the text is not echoed); the form example on the reference page |
| Planned | See above |
| Not found | Status 404 inside the store frame, with links home and to the categories. An address that could not be a category, product, buyer type or policy gets the same page |
| Failure | A page that fails while loading or rendering shows "Something went wrong" inside the frame, with no detail of the failure. The detail is shown only when a developer runs the site on their own machine |
| Without scripts | Every page is readable and every link works with scripts off. The search form submits, the menu button is a link to the categories, and all tab panels are shown |

Unauthorised and forbidden were built in Phase 3 (section 11); a size out of stock is said on the product page since Phase 6 (section 14).

### Search

Until 26 December 2026 (see section 21 for the header since): the search box is in the header on every store page: in the header row at every width. Below 768 px the box is short, and while it is in use the name, the account and the cart fold away and leave it the row (since 25 December 2026; before that it had a row of its own). It submits to `/search?q=`. An empty search is stopped by the browser. Text longer than 100 characters is refused. Typed text is shown as text, whatever it contains, and is never written to a log.

Until Phase 5 matching was a plain word match against the sample catalogue ([ADR 0014](adr/0014-interim-catalogue-in-the-api.md)). Since Phase 5 it is search proper, with suggestions, filters and orders: see section 13. The results page lists matching categories and products, says how many of each matched and labels the products as demo.

### Search engines and sharing

Every page has a title ending in the site name, a description, a share preview (title, description and the 1200 by 630 picture), `lang="en-IN"` and a viewport setting. The home page, the categories, the buyer types, help, contact and the policies also name their canonical address. Every page asks search engines not to index it until the owner opens the site, and even then demo products, search results, draft policies and planned pages stay out ([ADR 0015](adr/0015-search-engine-visibility.md)).

### Checks that run on every `npm run test:e2e`

All against the production build, in Chromium. `e2e/layout.spec.ts` runs at 360, 768, 1024 and 1440 px; the rest run at 360 and 1440, except where a check does not depend on the width.

| Check | Where |
|---|---|
| 17 kinds of page at four widths: loads without console errors or failed requests, nothing sticks out sideways, no text is cut off, one `h1`, the three landmarks, axe (WCAG 2.0, 2.1 and 2.2, levels A and AA), and a picture saved for a person to look at | `e2e/layout.spec.ts` |
| Header, category bar, menu drawer, keyboard order and focus ring, breadcrumb, footer, account frame, back-office frame | `e2e/navigation.spec.ts` |
| Home, categories, buyer types, product pages for every sample product, help, contact, policies | `e2e/storefront.spec.ts` |
| Search: results, no results, blank, too long, markup typed as text, pending state, keyboard only | `e2e/search.spec.ts` |
| Every link on the site leads to a page that exists; every page has a title, a description and one main heading; no page claims stock, ratings, sales, discounts, delivery times, guarantees or certifications; every planned route is labelled and has no form or button | `e2e/links.spec.ts` |
| Titles, descriptions, canonical addresses, share previews, robots.txt, sitemap.xml, the `X-Robots-Tag` header | `e2e/seo.spec.ts`, `e2e/indexing-on.spec.ts` |
| Form fields, toasts, dialog, tabs, pagination, table, reduced motion | `e2e/design-system.spec.ts` |
| Every catalogue page when the API cannot be reached | `e2e/api-down.spec.ts` |
| The site with scripts switched off | `e2e/no-script.spec.ts` |
| Security headers, content policy, fonts from the site's own address only, nothing requested from another site, not-found answers | `e2e/foundation.spec.ts` |
| The system status page | `e2e/status.spec.ts` |

To add a kind of page to the visual check, add a line to `PAGES` in `e2e/layout.spec.ts`.

## 11. Built in Phase 3

Accounts, sign-in, business accounts and the first staff screens. The decisions behind them are in [ADR 0016](adr/0016-authentication-as-built.md).

### Components added

Each has a working example on `/design-system`, under "Form fields".

| Component | File | What it is for |
|---|---|---|
| `Checkbox`, `Textarea` | `components/ui/field.tsx` | The two form fields Phase 2 left out. Same label, hint and error wiring as `TextInput` and `Select` |
| `ValidatedForm`, `useFormKit`, `SubmitButton`, `FormActions` | `components/ui/form.tsx` | One way to build a form. The schema checks the fields in the browser as they are left, and the page server checks them again with the same schema. The form is an ordinary `<form method="post">`, so it works with scripts switched off |
| `ActionButton` | `components/ui/form.tsx` | A single button that changes something (delete an address, make it the default, sign out). It is a small form of its own with the token in it, never a link |
| `Section`, `DetailList` | `components/ui/section.tsx` | A boxed part of an account or staff page with its own `h2`, and a list of labelled values |
| `NarrowPage` | `components/layout/narrow-page.tsx` | The frame of the sign-in, registration and recovery pages: one column, at most 36 rem wide |
| `AddressFields`, `AddressBlock`, `BusinessFields`, `BusinessStatusPill` | `components/account/` | The address and business forms and how each is shown when read |

`DataTable`'s scrolling region is now `position: relative`. Without it, text that is hidden from sight but read out (`sr-only`) inside a table cell escaped the region and made a phone-width page 192 px too wide.

Still not built: Radio, Switch, QuantityStepper, Tooltip, Menu and Popover. No Phase 3 screen needed one.

### How a form behaves

- Every field has a visible label. An optional field says "(optional)" in its label; nothing relies on an asterisk.
- A field is checked when the visitor leaves it, and again when the form is sent. The message appears under the field and is tied to it with `aria-describedby`; the field is marked `aria-invalid`.
- When the server refuses a form, the page answers 422 (or the status of the refusal), keeps what was typed, and shows a summary above the fields: the message about the whole form and a list of the fields that are wrong, each a link to its field. The summary takes keyboard focus, so a screen reader reads it and the next Tab goes into the form.
- A password, a sign-in code or a token is never sent back to the page. After a refusal the password boxes are empty.
- While a form is being sent its button is disabled and says so, so it cannot be sent twice.
- After a change that worked, the page reloads its data and a message confirms what happened ("The address has been saved.", "The roles have been changed. The change is in the audit log.").
- Every form carries the token that proves it came from this site. A form that was open for too long, or was opened in another tab before signing in again, answers "This form had been open for too long, or was opened in another tab. Nothing was changed. Please send it again." and changes nothing.

### Screens

| Address | What it shows |
|---|---|
| `/register` | Name, email address, password (at least 12 characters). Afterwards: "check your email", the same whether or not the address already had an account |
| `/verify-email` | With a link: a button that confirms the address. Without one, or with a link that no longer works: a form that sends a new link |
| `/login` | Email address and password. One message for a wrong address, a wrong password and a locked account. Notices for "signed out", "password changed" and "address confirmed" |
| `/login/code` | The six-digit code, for an account with two-step sign-in |
| `/logout` | A button that signs out. Opening the address signs nobody out |
| `/forgot-password`, `/reset-password` | Ask for a link; choose a new password with it |
| `/business/apply` | What a business account is; the application form once signed in; the current status for an account that already has a business |
| `/account` | Name, email address, business status, shortcuts to the pages below |
| `/account/profile` | Name and phone number; change password; switch two-step sign-in on (the key to type into an authenticator app, then a code) or off |
| `/account/addresses`, `/new`, `/:id` | The address list with the default marked, an empty state, add, change, make default, delete |
| `/account/business` | Status with what it means, the details, the note from the reviewer, and a correction form while the application is waiting or was sent back |
| `/admin/businesses` | Applications, oldest first, filtered by status, 25 to a page |
| `/admin/businesses/:id` | Details, members, the decision form (a note is required), add or remove a buyer |
| `/admin/settings` | Everyone with a staff role, by name, 25 to a page; give or take away roles with a reason; reset someone's two-step sign-in with a reason |
| `/admin/audit` | The audit log, newest first, filtered by action |

Two-step sign-in is set up by typing a key into the authenticator app, or by opening the `otpauth://` address on the same device. There is no QR code: drawing one needs either a library or an image from another site, and neither has been reviewed. It is listed under known issues in [PROJECT_STATUS.md](PROJECT_STATUS.md).

### States

| State | Where | What the visitor sees |
|---|---|---|
| Signed out, private page | `/account/*`, `/admin/*`, planned pages included | Sent to `/login`, and back to the page asked for after signing in. Only an address on this site is accepted as the way back |
| Signed in, sign-in page | `/login`, `/register` | Sent to `/account` |
| Session ended while a page was open | Any form on a private page | Sent to `/login`, then back to the page |
| Not allowed | A staff page opened by a customer, or by staff without the role | 403 "This page is not available to your account", inside the store frame for a customer and the back-office frame for staff. The back-office menu is never shown to someone who is not staff |
| No such record | An address or business that does not exist, or belongs to someone else | 404, the same for both |
| Link no longer valid | `/verify-email`, `/reset-password` | One message for expired, used and wrong, with the form that sends a new link |
| Accounts unavailable | Any page that needs the session when the API cannot be reached | 503 "This page is unavailable right now" with a reference. Catalogue pages still open, without the account links |
| Empty | Address list, business list, audit log, staff list | `EmptyState` with what to do next where there is something to do |

The header shows "Sign in" to a visitor and "Account" to someone signed in. The menu drawer has a "Your account" group with "Sign in" and "Create an account", or the account links and "Sign out". The back-office frame shows only the entries the signed-in member of staff may open, and has no seller entry.

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| Registration, the emailed link (read from the local mail catcher), sign-in, wrong and locked sign-in, sign-out, password recovery, the same flows with scripts switched off | `e2e/auth.spec.ts` |
| Every private page and API route refuses a visitor; staff pages refuse a customer and staff without the role; forged, missing and cross-site form tokens; another account's address and business; a business that is not verified cannot get business terms | `e2e/access.spec.ts` |
| Profile, password, addresses, two-step sign-in | `e2e/account.spec.ts` |
| Applying, staff approving, sending back, suspending, members | `e2e/business.spec.ts` |
| Staff roles with reasons, no way to change one's own roles, the reserved seller role, the audit log | `e2e/staff.spec.ts` |
| 26 more kinds of page in the four-width check (41 in all), opened as a visitor, a customer, a business owner, an applicant, sales staff and an administrator, the two 403 pages included | `e2e/layout.spec.ts` |

The Phase 2 checks were extended: the link crawl now also runs signed in as an administrator over the account and back-office pages; the scripts-off, search-engine and API-down checks cover the new pages.

A browser test that changes data registers its own account through the real pages and the mail catcher. The seeded demo accounts are used to sign in and to act on those test accounts; their own details are never changed, so the tests can run in any order and more than once.

## 12. Built in Phase 4

The catalogue in the database, the staff screens that manage it, and what the store now shows of it. The decisions behind them are in [ADR 0017](adr/0017-catalogue-as-built.md).

### Components added

| Component | File | What it is for |
|---|---|---|
| `FileInput` | `components/ui/field.tsx` | Choosing one file, with the same label, hint and error wiring as the other fields. Example on `/design-system`, under "Form fields" |
| `ValidatedForm upload`, `kit.file()` | `components/ui/form.tsx` | A form that carries a file. The schema checks the file's name ending and size in the browser and again on the page server |
| `PublicationPill`, `OnOffPill`, `Outcome`, `SpecificationFields` | `components/admin/catalogue.tsx` | A product's state; a yes/no state; the line that says what became of the last thing sent from a section; one field for each specification a category asks for |
| `VariantFields`, `CategoryWordingFields` | `components/admin/` | The fields of a size, and of a category, shared by the "add" and "change" forms |

Still not built at the end of Phase 4: Radio, Switch, QuantityStepper, Tooltip, Menu, Popover, ImageGallery and VariantPicker. The product page showed one picture and listed its sizes in a table. Phase 5 replaced the table with a chooser and added the gallery (section 13).

### The store

| Address | What changed |
|---|---|
| `/p/:slug` | The description, the specifications, a table of the sizes and packs with the code, pack, price, prices for larger quantities and order quantities of each, and the first approved picture. Without a picture: the category's drawing, with the caption that it is not a photograph. An item sold by quotation only shows "Price on quotation". Still no control that buys |
| Product card | The brand where there is one; "One of N options" when the price shown is only the first size's; "Price on quotation" in place of an amount |
| `/c/:category` | Subcategories, where a category has them; the parent in the breadcrumb of a subcategory; a category's list includes its subcategories' products. The section is headed "Products", with a line about the "Demo" label when a sample product is in it |

A product or category that is not public answers 404, the same page as an address that never existed.

### Staff screens

| Address | What it shows |
|---|---|
| `/admin/catalogue` | Every product in any state, most recently changed first, 25 to a page. Filter by state, find by title or code. "New product" and "Import from a file" |
| `/admin/catalogue/new` | Title, category, brand, "sample data". Creates a draft and opens it |
| `/admin/catalogue/:id` | Four sections. **Publication**: the state, what stops it from being published, and the steps the state allows (send for review; publish or send back with a reason; take out of the store with a reason; publish again). **Details**: title, category, brand, description, the category's specifications, home page, sample data. **Sizes and packs**: a table, and "Add a size or pack". **Pictures**: each with its preview, source and right to use, "Approve" and "Remove", and the upload form. A product that has never been public can be deleted, after ticking a box |
| `/admin/catalogue/:id/variants/new`, `/:variantId` | A size: code, name, pack, how it is sold, price in rupees, order quantities, status, its own specifications. On an existing size: its prices for larger quantities, for everyone or for verified businesses |
| `/admin/catalogue/import` | How the file is read, the upload, and the files checked so far |
| `/admin/catalogue/import/:id` | The result of the check: rows ready and rejected, how many products they make, every row with its reasons, filtered by result. "Import N products as drafts", and "Download the rejected rows" |
| `/admin/categories` | Every category with its state, products and specifications. An administrator has the form that adds one, with a reason; other staff are told why they have none |
| `/admin/categories/:id` | Wording and place; "In the store" (show, hide, restrict: administrators, with a reason); its specifications, with add, change and remove, and those taken over from its parent |
| `/admin/brands` | Brands with their state and number of products; add, rename, mark as not in use |

How these screens behave:

- A price is typed in rupees ("240" or "240.50") and stored in paise. A product code is turned into capitals.
- What stops a product from being published is listed on its page at all times, in words staff can act on, not only when "Publish" is pressed.
- A step that cannot be undone or is felt in the store (taking out, sending back, hiding a category) asks for a reason, which goes into the audit log. Deleting asks for a tick.
- When the category of a product changes, its specification fields start empty: each category has its own.
- A specification given for the whole product is not asked for again on a size.
- After a save the fields show what is stored, not what was typed.
- A file is checked for its name ending and size before it is sent, and for what it really is by the API.
- A form above its size limit answers 413. The browser's own check stops an oversized file before that, so the plain error page is seen only with scripts switched off.

### States

| State | Where | What staff see |
|---|---|---|
| Not allowed | A catalogue page opened by staff of another role or by a customer | 403 "This page is not available to your account" |
| No such record | An id that names no product, size, import or category | 404 |
| Refused by a rule | Publishing an incomplete product, deleting one that has been public, a code in use, overlapping quantity prices, removing a specification that products use | The API's sentence, beside the field it is about or above the section |
| Empty | No products, no sizes, no pictures, no quantity prices, no imports, no rejected rows | A sentence in place of the rows, saying what to do next where there is something to do |
| Catalogue unavailable | The API cannot be reached | 503, with `ErrorState` and a reference where the content would be |

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| A product from draft to the store and out again through the screens; the staff list and its search; what is refused (incomplete product, short title, code in use, price that is not an amount, quantity price that is not lower); deleting a draft | `e2e/catalogue.spec.ts` |
| A file that is not a picture, a kind that is not accepted, a real picture: waiting, approved, shown in the store, removed | `e2e/catalogue.spec.ts` |
| An import: a file that is not CSV, a heading row that is wrong, the preview with rejected rows, the downloaded report, the commit as drafts, the same file again | `e2e/catalogue.spec.ts` |
| Categories and brands: an administrator adds a category that starts hidden and gives it specifications; catalogue staff cannot add, hide or restrict one, by page or by API; a brand name is used once | `e2e/catalogue.spec.ts` |
| Staff of another role and customers are refused by every catalogue page and route | `e2e/catalogue.spec.ts`, `e2e/access.spec.ts` |
| Eight more kinds of page in the four-width check, and the pages with an id (product, size, import result, category) checked for width and accessibility inside their own tests | `e2e/layout.spec.ts`, `e2e/catalogue.spec.ts` |

A browser test that publishes a product does so for a moment only: the product is marked as sample data, has a `DEMO-` code and is taken out of the store before the test ends, because the storefront tests run beside it and expect a catalogue of demo products.

## 13. Built in Phase 5

Finding a product: search proper with suggestions, lists that can be narrowed and put in order, and a product page that follows the chosen size. The decisions behind them are in [ADR 0018](adr/0018-discovery-as-built.md).

### Components added

| Component | File | What it is for |
|---|---|---|
| `FilterPanel`, `FilterForm` | `components/catalogue/listing-controls.tsx` | The filters of a list: a group of tick boxes for each brand and specification that occurs in it, each value with the number of products it would leave; a price range in whole rupees; one "Apply filters" button and "Clear filters". On search results also the categories, one at a time. Beside the list from 1024 px, folded behind one "Filters" line below that |
| `SortForm` | same | The order of a list: a choice and a "Sort" button. It carries the filters that are on |
| `ActiveFilters` | same | Each filter that is on, as a link that takes it off, and "Clear filters" |
| `OptionChooser` | `components/catalogue/option-chooser.tsx` | A choice among a few sizes or packs, each a link to the same page with that choice in its address. An option that cannot be ordered is drawn with a dashed edge and says "Unavailable" in words |
| `SearchForm` suggestions | `components/layout/search-form.tsx` | The search box lists matching categories and products while the visitor types (the combobox pattern). A sample product carries its "Demo" label in the list |

Each has a working example on `/design-system`, under "Product lists and choices"; the search box in that page's own header is the example for suggestions. The inventory's `VariantPicker` is `OptionChooser`, `PinCheck` and `SpecTable` are parts of the product page, and `ImageGallery` is the product page's picture with its row of thumbnails. Still not built: Radio and Switch as components of their own, QuantityStepper, Tooltip, Menu, Popover.

### The store

| Address | What changed |
|---|---|
| `/c/:category` | The filter panel, the number of products ("5 products", "3 products with these filters", "Showing 25 to 48 of 60 products"), the order ("Store order", name, price up or down, newest), the filters that are on, and pages of 24. The note that filters were not built is gone |
| `/search` | The same controls, with "Best match" as the order of its own and the category as a first filter; a category's specifications are offered once the results are of that category. When nothing matched as typed and a nearby spelling did, a note says which spelling the results are for |
| Header search box | Suggestions from two characters, a quarter of a second after the typing stops: up to three categories, then up to six products with their codes. Arrow keys move through them, Enter opens the marked one or else searches, Escape closes the list and keeps the text |
| `/p/:slug` | "Choose a size or pack" in place of the table of sizes; the code, price, pack, order quantities, availability and specifications of the chosen size; "Prices for larger quantities" for that size; a check of whether the store delivers to a PIN code; every specification the category asks for, with "Not specified" where the product gives none; up to four related products with the rule stated; the pictures as a gallery when there are several |

How these behave:

- **Every choice is in the address** (`sort`, `brand`, `attr`, `price_min`, `price_max`, `page`, `variant`, `image`, `pin`), is read from it by the server, and is dropped without an error if it makes no sense. A list or a product page can be reloaded, linked to and reached with the back button exactly as it was.
- **Nothing is applied on a tick.** The visitor ticks what they want and presses "Apply filters"; the page does not move while they choose. On a phone the panel folds away again once the new list is shown.
- **Everything works without scripts**: the filter and order forms and the PIN check are ordinary GET forms, the size options and filter chips ordinary links.
- A new list moves keyboard focus to the content, as every page change does. Choosing a size or a picture, and checking a PIN code, do not: focus stays on the control, the page stays where it is scrolled, and the history gets no new entry, so "back" leaves the product.
- The page **says what it does not know**. Availability reads "On sale. The store does not keep stock figures yet". An unavailable size shows "Not available to order" and no price. The delivery answer gives the town and says "Delivery charges and times are not set yet, so none is shown"; sample PIN codes carry the "Demo" label.
- There is still no control that buys. The only button of a product page is "Check", for a PIN code.
- The line that reads the number of suggestions to a screen reader is a polite live region without the role "status": it is in the header of every page, and that role is kept for the one message of the page itself.
- A table of few short columns is marked `narrow` and has no minimum width, so all of it is in sight on a phone. "Prices for larger quantities" is one; the wide tables of the back office still scroll sideways inside their frame.

### States

| State | Where | What the visitor sees |
|---|---|---|
| Filters leave nothing | A category or a search with filters on | "No products match these filters", the filters still listed so that each can be taken off, and "Clear filters" |
| Past the last page | `?page=` beyond the end | "There is no page N of this list", how many pages there are, and "Go to the first page". Status 200 |
| Nothing found | A search with no match and no nearby spelling | "No results for …" with the search box again (as in Phase 2) |
| Another spelling used | A search that matched only after correction | A note above the results: "Showing results for “hinge”. Nothing matched “hinje” as it was typed" |
| No suggestions | One character, no match, or the request failed | No list and no message: Enter still searches |
| Not a PIN code | `?pin=` that is not six digits | "Enter a six-digit PIN code, such as 560001." beside the field |
| Not delivered to | A PIN code that is not on the list or is paused | "We do not deliver to … yet" |
| A size that does not exist | `?variant=` naming no size of this product | The first size, with no error |
| Catalogue unavailable | The API cannot be reached | 503 with `ErrorState` where the content would be. If only the filters, the related products or the delivery check fail, the rest of the page is shown and that part says so |

### Search engines

A category's own address is the only one of its lists that may be indexed and that names itself as canonical. With a filter, an order or a later page it is `noindex` and names no address. A product page with a size, picture or PIN code chosen names `/p/:slug` as its canonical address. Search results are never indexed. None of this is visible until the owner opens the site ([ADR 0015](adr/0015-search-engine-visibility.md)).

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| Two categories with different specifications offer different filters; values of one filter widen and another filter narrows; each filter can be taken off; the price range; filters that leave nothing; nonsense in the address; the same list without scripts | `e2e/discovery.spec.ts` |
| The orders of a list, kept together with the filters; back and forward bring back filters, order and ticks; pages of a long list and a page past the end | `e2e/discovery.spec.ts` |
| Suggestions: what is listed, arrow keys, Enter, Escape, a click, and no list when the request fails | `e2e/discovery.spec.ts` |
| Search by code, part of a code and a size's code; by specification value, brand, synonym and plural; the nearest spelling and the note about it; category and specification filters on results; best match and other orders | `e2e/discovery.spec.ts` |
| The chosen size sets code, price, pack, quantity prices and specifications; its address shows it again, without scripts too; choosing does not fill the history; an unavailable size shows no price; "Not specified"; related products; no control that buys and no claim about stock or delivery times | `e2e/discovery.spec.ts` |
| The delivery check: delivered to, not on the list, paused, not a PIN code, and without scripts | `e2e/discovery.spec.ts` |
| No public answer carries a business price, a cost or a stock figure | `e2e/discovery.spec.ts` |
| Ten more kinds of page in the four-width check: filtered lists, a list with nothing left, two pages of results, another spelling, a product with a size and a PIN code chosen, an unavailable size, a refused PIN code, and the design-system examples with choices made | `e2e/layout.spec.ts` |
| A filtered, sorted or later category page is kept from search engines and names no address | `e2e/seo.spec.ts`, `e2e/indexing-on.spec.ts` |

## 14. Built in Phase 6

Stock, suppliers and delivery: nine staff screens, and two lines of the product page that now speak from the store's own records. The decisions behind them are in [ADR 0019](adr/0019-stock-suppliers-and-delivery-as-built.md).

### Components added

| Component | File | What it is for |
|---|---|---|
| `StockStatePill` | `components/admin/stock.tsx` | The state of a stock record in words and colour: "Available", "Low", "None available". Staff wording: the store's "In stock" is kept for the product page |
| `FilterLinks` | same | A row of links that each show one view of a list (All, Low, None available; the pages of the inventory), the current one marked with `aria-current`. Links, so a view has an address and works without scripts |
| `StockItemName`, `Sku` | same | A size as a table names it: its title as a link, its code in tabular figures, and "Demo product" in words for a sample product |
| `SupplierStatusPill`, `SupplierFields` | `components/admin/supplier.tsx` | A supplier's status, and the fields of its record |
| `MethodFields` | `components/admin/delivery.tsx` | The fields of a delivery method; the weight is typed in kilograms and the length in millimetres |
| `DeliveryOptions` | `components/catalogue/delivery-options.tsx` | The delivery methods for a PIN code as the product page lists them: the name, the charge for each order value, whether the chosen size fits, and "Demo" where the method is sample data |

`StockStatePill`, `FilterLinks` and `DeliveryOptions` have working examples on `/design-system`. The variant form gained a group "Packed for sending" (weight in grams, longest side in millimetres, both optional).

### Staff screens

All for inventory staff and administrators, inside the staff frame; anyone else gets the "no access" page with status 403. They are reached from "Inventory", "Suppliers" and "Delivery areas" in the sidebar, under "Stock and supply".

| Address | What it shows and does |
|---|---|
| `/admin/inventory` | Stock records by product code: on hand, held, available, low-stock level and state. Search by title or code, a warehouse choice, and the views All, Low (n) and None available (n). A note says how many sizes on sale have no stock record, with a link to them |
| `/admin/inventory/untracked` | Sizes on sale that have no stock record, each with a link that fills the form below it: "Start keeping stock of a size" (code, warehouse, packs there now, low-stock level) |
| `/admin/inventory/:id` | One record. "Figures" (on hand, held, available, state, and whether the history adds up to them); "Change the packs in the warehouse" (add, remove or set, a reason from a list, and what happened in the member of staff's own words); "Low-stock level"; "Held back for orders"; "History", newest first, with who made each change |
| `/admin/inventory/warehouses` | Warehouses, with a form to add one and one to change each (name, PIN code, in use or not) |
| `/admin/suppliers` | Suppliers by name with their status, a search, a filter by status, and "Add a supplier" |
| `/admin/suppliers/:id` | "Record" (name, contact, notes); "Approval" (status, the last decision and who made it; an administrator has the buttons, with a reason); "What it supplies" (sizes with the supplier's own code, the days it needs and what the store pays, each changeable and removable) |
| `/admin/delivery` | The PIN codes the store delivers to, with town, state, area and whether delivery is on. Search, a filter by area, "Add PIN codes" (pasted in any number up to 200, one place at a time) and a form to change one |
| `/admin/delivery/methods` | Delivery methods in the order customers see them, with their limits and how many charges each has; "Add a delivery method" |
| `/admin/delivery/methods/:id` | "Method" (name, largest weight and length, order, in use or not) and "Charges": the charge for an area from an order value upwards, set and removed one at a time |

How these behave:

- **A change needs its reason where it matters.** A stock adjustment takes a reason from the list and a note of at least five characters; a supplier decision takes a reason. Both are kept: the note in the history, the reason in the audit log.
- **The page says why something is refused**, beside the field: "There are only N on hand" when a removal would go below what is held, "The record already holds this many" for a change that changes nothing, "There is no size or pack with this product code".
- **What a role may not do is not offered.** Inventory staff see "Only an administrator can approve or suspend a supplier" where the buttons would be. A supplier that is not approved shows no form for adding a size, and says why.
- **Nothing is deleted that has a history.** A warehouse and a delivery method are taken out of use, a PIN code is paused, a supplier is suspended. Only a supplied item and a charge can be removed outright.
- **A supplier is a record, not a party to the store.** No page offers it an account, a sign-in or a listing, and the words used for it are "supplier" and "supplies" throughout.
- Money is typed in rupees and weights in kilograms; the server stores paise and grams. A sample product, method, warehouse or PIN code carries "Demo" in words wherever its code is shown, the audit log included.
- After a save the form shows what is stored, and a green line under the heading says what was done. A form that edits one row of a list opens under the list at an address of its own (`?edit=…`), so it works without scripts and can be reloaded.

### The store

| Address | What changed |
|---|---|
| `/p/:slug` | "Availability" for the chosen size: "In stock. The store does not show how many there are", "Out of stock. None can be had at present", or "On sale" with the plain statement that the store keeps no stock record of the size. A sample product adds "This is demo stock". The delivery answer lists the methods for the PIN code with their charges and, for the chosen size, whether its parcel fits ("One pack of this size can be sent this way", "… is too heavy for this method", "… is too long for this method", or that the store has not recorded the packed weight or length of the size and so cannot say) |
| `/help`, `/policy/delivery` | Say that the PIN code check exists, that charges shown are sample data until the owner sets them, and that no delivery time is given |

- **A word, never a number.** No public page or answer says how many packs there are, and "low" is for staff only. A size that is out of stock stays listed with its price: saying so is more use than hiding it.
- **No charge is not "free".** Where the store delivers but has set no charge, the page says "No delivery charge is set for this area yet, so none is shown".
- **No delivery time, anywhere.** The answer ends "The store states no delivery time: none has been agreed with a carrier". A supplier's "days needed" is a note for buying and is shown to staff only.
- A card and a list still say nothing about stock. There is still no control that buys; the note on the product page now names Phase 7.

### States

| State | Where | What is shown |
|---|---|---|
| No stock records | `/admin/inventory` with nothing kept yet | "No stock is kept yet. Add a warehouse, then start keeping stock of a size" |
| Nothing in a view | A view or a search with no such record | "No stock record matches. Change the filter or what you searched for" |
| Every size has a record | `/admin/inventory/untracked` | "Every size on sale has a stock record" |
| History does not add up | `/admin/inventory/:id`, if it ever happens | A red note in "Figures" with both sets of numbers. The worker logs the same at error level |
| Supplier waiting | `/admin/suppliers/:id` | "Waiting for approval", and no form for supplied sizes |
| Method with no charge | `/admin/delivery/methods/:id` | "No charge is set: this method is offered nowhere" |
| No methods at all | `/admin/delivery/methods` | "Until there is one with a charge, the store tells nobody what delivery costs" |
| Record not found | An id that names nothing | 404 inside the staff frame, as for a product |
| Data unavailable | The API cannot be reached | 503 with `ErrorState` where the list or record would be; the frame stays |
| Delivered to, no charge set | Product page, a PIN code in an area without a rate | The town, and "No delivery charge is set for this area yet, so none is shown" |
| Parcel does not fit | Product page, a size over a method's limit | The method is still listed with its charges, and says that the packs are too heavy or too long for it |

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| Stock of a size from start to end: a record opened with a count, refused changes and their messages, an adjustment with its reason in the history, the low level, what the storefront then says, a second record refused, the warehouse retired | `e2e/inventory.spec.ts` |
| Who may: catalogue staff and customers are refused every stock, supplier and delivery page and route; inventory staff reach them all | `e2e/inventory.spec.ts`, `e2e/access.spec.ts` |
| A supplier: added by inventory staff, approved by an administrator in a browser of their own, a size put on its record, its terms changed, removed; nothing of it in any public page or answer; no account, sign-in or public address for suppliers | `e2e/inventory.spec.ts` |
| Delivery: PIN codes added and paused, a method with a weight limit, charges by order value, and what the product page then answers for a size that fits, one too heavy and an area with no charge | `e2e/inventory.spec.ts` |
| Sample stock, methods and PIN codes carry their "Demo" label in the back office | `e2e/inventory.spec.ts`, `e2e/links.spec.ts` |
| The product page says in stock, out of stock or nothing known, as the records say, and never a number; the delivery answer lists methods and charges and no time; whether the chosen size fits each method | `e2e/discovery.spec.ts` |
| No page claims a stock figure, a delivery time or a free delivery; "in stock" is allowed on a product page only | `unfoundedClaimsIn` in `e2e/support.ts`, used by the storefront tests and the link crawl |
| Seventeen more kinds of page in the four-width check (75 in all): the nine staff screens with their views and forms open, the refusal for the wrong role, and three product pages (out of stock, no stock record, a parcel that does not fit) | `e2e/layout.spec.ts` |

## 15. Built in Phase 7

The cart, the checkout and the page of a placed order, the "Add to cart" form of the product page, and the count in the header. The decisions behind them are in [ADR 0020](adr/0020-cart-checkout-and-orders-as-built.md).

### Components added

| Component | File | What it is for |
|---|---|---|
| `OrderLines` | `components/checkout/order-parts.tsx` | The lines of an order as the checkout and the order page show them: title, size, pack, product code, "Demo product" and "demo price" in words for a sample product, the price of one pack, the packs and the amount. Read only |
| `LineIdentity` | same | What a line is, as the cart, the checkout and an order name it. It does not repeat the pack when the size's name is the pack |
| `Totals` | same | Goods, delivery (with the method's name, or "Not known yet" before a method is chosen), tax as "Not shown", and the total. Every figure is one the server sent; the component adds nothing up |
| `BasketMethods` | same | The delivery methods for a whole cart at a PIN code: the charge, or the reason a method cannot take this cart, and "Demo" for a sample method |
| `RadioRow` | `routes/checkout.tsx` | One choice of a group as a row with a 44 px target: an address, or a delivery method with its charge |

`OrderLines`, `Totals` and `BasketMethods` have working examples on `/design-system`, under "Cart and order". The header's cart link carries the number of lines of the cart, read out as "Cart, 3 lines" and shown as "99+" past 99.

### Screens

| Address | Who | What it shows and does |
|---|---|---|
| `/p/:slug` | Anybody | "Add to cart": a box for the number of packs, which starts at the size's smallest order and says the rule under it ("This size is sold from 2 packs, in steps of 2"), and the button. A size that cannot be ordered has a sentence in its place and no control: unavailable, sold on quotation only, out of stock, or no stock record |
| `/cart` | Anybody | Each line with its size, pack, product code, price of one pack for the quantity chosen and amount; a quantity box with "Update", and "Remove". "Delivery to your PIN code": what delivering this cart there costs. "Summary": the goods total and "Go to checkout" |
| `/checkout` | Signed in | "Delivery" (the delivery address and the method, as radio buttons, and the address the bill goes to; "Update" keeps them and works the order out again); "What you are ordering"; "Order total" with "Billed to"; "Place the order" (the tick box for the terms of sale and the returns policy, both linked, the statement that no payment is taken, and the button) |
| `/checkout/order/:id` | Its buyer | "Order SO-…": "Where it stands" (waiting for payment and until when, cancelled, or lapsed); "What was ordered"; "Delivery" (both addresses and the method, as they were when the order was placed); "Order total"; and "Cancel this order", or "Order again" once the order is closed |
| `/account/addresses/new?next=/checkout` | Signed in | The address form, which comes back to the checkout after saving or cancelling |

How these behave:

- **The page shows amounts; it works none out.** Every price, amount and total was sent by the server for that page. A form sends a product code, a number of packs, the buyer's choice of address and method, and a tick. None sends an amount, and an amount that is sent is ignored.
- **A quantity is checked by the server and refused in words**, beside the box: "This size is sold from 2 packs, in steps of 2", "The store does not have this many packs at present. Try a smaller quantity", "This size is out of stock". A refusal never says how many there are.
- **A cart is not emptied behind the buyer's back.** A line that can no longer be ordered stays, with a yellow note saying why (no longer sold, no longer sold in this quantity, out of stock, not enough stock, no stock record) and what to do. "Go to checkout" is replaced by "Put right the lines marked above".
- **A price that changed is pointed out.** The cart line says "The price of this line has changed. One pack was ₹210 when you were last shown it and is ₹230 now", and the checkout says the same, until the buyer presses "I have seen the new prices", changes the quantity, or places an order.
- **A visitor is asked to sign in only at the checkout**, and is told so under the button. After signing in the visitor's cart is in the account's cart; a size in both keeps the larger quantity. If that did not happen at sign-in, the cart offers "Add them to my cart".
- **The checkout says what stands in the way**, as a list in place of the "Place order" button: no address, an address the store does not deliver to, no delivery method for this order, a method still to be chosen, a cart line that cannot be ordered. Each names what to do. A delivery method that cannot take the order is listed with the reason and has no radio button.
- **An order is placed only as it was shown.** If a price, the stock, an address or a charge changed between the page and the press, nothing is ordered; the page shows the order as it now is, says "Something about this order changed after it was shown to you … Nothing was ordered", and the tick box is empty again, so that agreeing to the changed order is something the buyer does.
- **Pressing twice places one order.** The form carries a key made with the page; the second press gets the order the first one placed.
- **Nothing says "paid".** The checkout says "No payment is taken. The order is placed and waits …"; the order page says "No payment has been taken" while it waits, and "Nothing was charged" once it is cancelled or lapsed. No address or parameter changes what the page says: it shows the status the server holds.
- **An order waits for a stated time**, shown as a date and time, and holds its goods until then. The cart is kept: while the order waits, the cart and the checkout say so and link to it; afterwards the buyer can check out again at the prices then.
- **No delivery time, and no "free".** The delivery answers end "The store states no delivery time". Tax is "Not shown", and the pages say that this is not a tax invoice.
- All four pages work with scripts switched off: every control is a form or a link, and a refused form comes back with its message and what was typed.

### States

| State | Where | What is shown |
|---|---|---|
| Empty cart | `/cart` with nothing in it | "Your cart is empty. Add a product from its page and it will be listed here", with a link to the categories |
| Line cannot be ordered | `/cart`, `/checkout` | The yellow note on the line; no price is stated for a size that is no longer sold; the summary says to put the marked lines right, and its figure is headed "Goods that can be ordered" and says that the line is not counted. At the checkout no total is shown until the line is put right: a sum that leaves a listed line out would read as a wrong total |
| Price changed | `/cart`, `/checkout` | The blue note on the line with both prices, and "I have seen the new prices" |
| Visitor's items waiting | `/cart`, signed in, with a visitor's cart in the browser | "You chose some items before you signed in", with "Add them to my cart" |
| Quantity refused | `/p/:slug`, `/cart` | The message beside the box, the box keeping what was typed; the page is read again, so a size that went out of stock says so |
| PIN code not delivered to | `/cart` | "We do not deliver to 999999 yet"; a PIN code that is not six digits gets "A six-digit PIN code" |
| Not signed in | `/checkout`, `/checkout/order/:id` | The sign-in page, which comes back to the address asked for |
| Nothing to order | `/checkout` with an empty cart | "Your cart is empty", with a link to the cart; no form |
| No address | `/checkout` | "You have no saved address yet. Add one to go on", with "Add an address", which comes back to the checkout |
| Not ready | `/checkout` | "This order cannot be placed yet", with the list of what stands in the way; no tick box and no button |
| Order changed | `/checkout`, after "Place order" | The red note with what happened and that nothing was ordered; the order as it is now; the tick box empty |
| An order is waiting | `/cart`, `/checkout` | "Order SO-… is waiting for payment", until when, and a link to it. No second order can be placed |
| Waiting, cancelled, lapsed | `/checkout/order/:id` | The status in words with its date, and what follows from it |
| Another buyer's order, or none | `/checkout/order/:id` | 404, the same for both |
| Data unavailable | The API cannot be reached | 503 with `ErrorState` where the cart or the order would be; the header and footer stay, and the header shows the cart link without a count |

### Wording changed elsewhere

- The strip above the header says "Demo: sample products and prices. No payment is taken", and the footer "No payment is taken and nothing is delivered". Until Phase 7 both said that orders are not taken.
- `/help` gained "Can I pay for an order?" and says where the cart is; `/policy/delivery` says that the cart and the checkout show the charge for an address; `/policy/privacy` lists what the demonstration keeps (accounts, addresses, carts and orders) and the three cookies it sets (session, form token, cart), all necessary and none for tracking.

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| A visitor fills a cart, is refused a quantity the size is not sold in and one the store does not have, sees the price for a quantity band, checks a PIN code, signs in and finds the cart in the account, adds an address, chooses a method, is refused without the tick, places the order and cancels it. No page of the path says "paid", and no parameter in the address makes one say so | `e2e/cart.spec.ts` |
| A visitor's cart left in the browser is added to the account's from the cart page; a line is removed | `e2e/cart.spec.ts` |
| A cart cannot be read or changed by anybody else: another browser sees an empty cart, and another's line is 404 | `e2e/cart.spec.ts` |
| A price changed after the checkout was shown: nothing is ordered, the page explains, the tick box is empty, and the order placed after agreeing carries the new price | `e2e/cart.spec.ts` |
| Stock that ran short: refused at the moment of placing, marked on the cart line, and "out of stock" when none is left, never with a number | `e2e/cart.spec.ts` |
| An address the store does not deliver to cannot be ordered to; choosing another address makes the order placeable; the bill can go elsewhere | `e2e/cart.spec.ts` |
| The same form sent twice places one order; a forged hash or an amount in the form places none | `e2e/cart.spec.ts` |
| An order holds its goods, stops a second order, and lapses when its time is up, giving the goods back (the browser tests run with a payment window of 90 seconds) | `e2e/cart.spec.ts` |
| An order is shown to its buyer only: 404 for another account, the sign-in page for a visitor | `e2e/cart.spec.ts`, `e2e/access.spec.ts` |
| With scripts off: a product is added, the quantity changed, the checkout asks for sign-in, the line is removed | `e2e/no-script.spec.ts` |
| The product page has two forms and no other control: the PIN code check and "Add to cart"; a size that cannot be ordered has none | `e2e/storefront.spec.ts`, `e2e/discovery.spec.ts` |
| Five more kinds of page in the four-width check (80 in all): the empty cart, a cart with lines, the checkout with a method to choose, the checkout ready to place, and an order waiting for payment | `e2e/layout.spec.ts` |

## 16. Built in Phase 8

Paying for an order, the pages of an order in the account, the order summary, returns, and the order desk of the back office. The decisions behind them are in [ADR 0021](adr/0021-payments-and-order-lifecycle-as-built.md).

### Components added

| Component | File | What it is for |
|---|---|---|
| `OrderTimeline` | `components/checkout/order-progress.tsx` | The steps an order has taken, oldest first, each with when and by whom ("by you", "by the store"). It lists what has happened and nothing that is still to come |
| `PaymentFacts` | same | Where paying stands, in the server's words: the state, what was received and when, the provider, what was refunded and what is on its way back. "Paid" appears only as the server's state |
| `ShipmentFacts` | same | The shipment: its state, the carrier and its reference, when it was sent and delivered. It ends "The store states no delivery time" |
| `RefundList` | same | Each refund with its amount, where it stands and why it was made |
| `SimulatorNote` | same | The sentence, with the "Demo" label, that goes wherever a simulated payment is mentioned: "Payments on this build go through a payment simulator. No money moves" |
| `OrderStatusPill`, `ShipmentStatePill`, `ReturnStatePill`, `RefundStatusPill` | `components/admin/orders.tsx` | A state in words with a tone. The word carries the meaning; the colour repeats it |
| `PaymentsTable`, `PaymentReviewNotice`, `RefundsTable`, `OrderHistory` | same | Every attempt to pay with what can still be refunded; why a payment waits for staff; the refunds; and the history with who took each step and why |

The buyer's parts have working examples on `/design-system` under "Cart and order", and the staff parts under the back-office examples.

### Screens for the buyer

| Address | Who | What it shows and does |
|---|---|---|
| `/checkout/order/:id` | Its buyer | While the order waits: "Pay for this order" with the amount, until when it waits, where the last attempt stands, the simulator note and "Pay now"; "Cancel this order". With no payment provider it says that the store cannot take payments. Once the server calls the order paid for, the page leads to the order in the account |
| `/sandbox/payment/:ref` | Whoever has the address | The simulator's page, labelled "Demo": a warning that it is a simulator and that no money moves, the order's reference and the amount, and six buttons, one for each thing a provider can report. No field of any kind. Used once; afterwards it says so and links back |
| `/checkout/payment-result?order=` | Its buyer | What the store has been told: waiting to hear, failed (with "Try again"), not finished, a payment that could not be used, or an order that was closed. While waiting it asks again every few seconds and offers "Check again". When the order is paid for it leads to the confirmation |
| `/order-confirmation/:id` | Its buyer | "Order SO-… is confirmed": the amount received, the simulator note, what happens next (without a delivery time), and links to the order and its summary. An order that is not paid for is sent back to its own page |
| `/account/orders` | Signed in | The buyer's orders, newest first: reference, date, state, what was ordered, total |
| `/account/orders/:id` | Its buyer | "Where it stands" with what can be done now ("Pay now", "Order summary", "Return goods" and until when); "What has happened"; "Payment" with its refunds; "Shipment"; "What was ordered"; "Delivery"; "Returns asked for"; "Order total"; and "Cancel this order" while the server allows it |
| `/account/orders/:id/summary` | Its buyer | The order summary: its number, "Order summary. This is not a tax invoice", the trading name (and that it is not a legal name), how and when it was paid, lines, addresses, amounts. "Print" |
| `/account/returns/new?order=` | Its buyer | The lines that can still go back, each with a box for the number of packs (0 to what the server allows), a reason, a note. No amount is asked for or sent |
| `/account/returns` | Signed in | Each return: its state, the reason, what the store wrote, the value of the goods and the refund |

### Screens for staff

| Address | Who | What it shows and does |
|---|---|---|
| `/admin/orders` | Orders, support, admin | Find by part of a reference, by state, or "Needs attention" (a payment for the order waits for staff), with a count of those |
| `/admin/orders/:id` | The same; changing needs orders or admin | "Where it stands"; "Move the order on" with the one step that is open: "Start packing", "Hand to the carrier" (carrier and its reference), "Mark as delivered"; the order's lines, delivery and total; "Payments" with a refund form under a payment that waits for staff; "Refunds"; "Returns"; "Cancel the order" with a reason; "History". Support staff see everything and no control |
| `/admin/shipments` | Orders, support, admin | Shipments by state, with carrier and reference |
| `/admin/returns`, `/admin/returns/:id` | Orders, support, admin | Returns by state. One return: what is to come back and why; "Accept" with a note to the buyer, or "Refuse" with a reason the buyer sees; "Goods received: refund", for orders and admin only |

How these behave:

- **Only the server says "paid".** The pages read the order and show its state. Nothing in an address changes what they say, and the confirmation page does not open for an order that is not paid for.
- **A simulated payment is always called one.** The simulator's page, the order pages, the confirmation, the summary and the emails all say that it is a simulator and that no money moves. The strip above the header says "Sample products and prices. Payments are simulated: no money moves", and the footer "Payments are simulated: no money moves and nothing is delivered".
- **No card, bank or UPI field exists anywhere.**
- **"Nothing was charged" is said only when nothing was.** An order that money came in for says what was received and shows the refund.
- **A step is offered only when the server says it is open**, to a person who holds the role. A step that somebody else took in the meantime is refused in words, and the page shows the order as it now stands.
- **A step that undoes something takes a reason**: cancelling an order, refunding a payment, refusing a return. The reason is kept in the history or shown to the buyer, as the form says.
- **No form names an amount to refund.** The page states what the server will refund and the form sends a reason.
- **No delivery time is stated**, and a return window is given as a date, not a promise.
- Every page works with scripts switched off, except that the payment result page then does not ask again by itself: "Check again" is a link.

### States

| State | Where | What is shown |
|---|---|---|
| Waiting for payment, nothing tried | `/checkout/order/:id` | "No payment has been taken yet", the amount and "Pay now" |
| A payment was started | `/checkout/order/:id`, the result page | "A payment was started and the store has not heard from the payment provider yet" |
| Failed, or not finished | The result page, the order's page | "The payment did not go through … Nothing was taken. The order still waits for payment", with "Try again" |
| A payment that could not be used | The result page, the order's pages | "A payment was received that could not be used for this order … The store will refund it. You need do nothing" |
| No payment provider | `/checkout/order/:id` | "The store cannot take payments at present", and no button |
| Cancelled or lapsed, nothing received | `/checkout/order/:id` | "Nothing was charged", and "Order again" |
| Cancelled or lapsed, money received | The same | What was received, and the refund once there is one |
| The simulator's page used | `/sandbox/payment/:ref` | "This payment page has been used", with a link back |
| No orders, no returns | `/account/orders`, `/account/returns` | An empty state that says where each begins |
| Nothing can be returned | `/account/returns/new` | "Nothing of this order can be returned", and no form |
| Another buyer's order or return, or none | Every page above | 404, the same for both |
| Nothing to do | `/admin/orders/:id` | A sentence saying why: the order waits for its payment, or it is closed |
| Without the role | `/admin/orders` and the rest | 403 in the store's frame, as for every staff page |
| Data unavailable | Every page above | 503 with `ErrorState`; the frame stays |

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| An order is paid for through the simulator's page, confirmed, packed, sent and delivered by order staff in a second browser; two of its three packs are returned, accepted, received and refunded. Each page is checked for width, accessibility and unfounded claims, and each of the five emails arrives once | `e2e/payments.spec.ts` |
| A failed payment and an unfinished one take nothing and leave the order waiting; no address makes the order look paid; a success reported twice confirms once, with one email; the paid order is cancelled by its buyer, refunded in full, and its goods are back on sale | `e2e/payments.spec.ts` |
| A payment for another amount confirms nothing and waits for staff; support staff can read the order and change nothing, by button or by request; order staff refund it with a reason | `e2e/payments.spec.ts` |
| A payment reported after its order was cancelled does not bring the order back and does not take its goods; the page that was waiting says that the order was cancelled and that a payment which still arrives is refunded, and says what was received once it is opened again; staff refund it once, and an amount in the request is not read | `e2e/payments.spec.ts` |
| A paid order's pages, summary and returns are its buyer's alone: 404 for another account, 403 in the back office, the sign-in page for a visitor | `e2e/payments.spec.ts`, `e2e/access.spec.ts` |
| A message to the payment webhook without the provider's signature is refused and confirms nothing | `e2e/payments.spec.ts` |
| Without scripts, "Pay now", the simulator's button and "Check again" are an ordinary form and links, and the order is confirmed | `e2e/no-script.spec.ts` |
| Eighteen more kinds of page in the four-width check (98 in all): the simulator's page, a failed payment, the confirmation, the order summary, a delivered order, the list of orders, the return form, the list of returns, the empty lists, the staff lists, an order and a return as order staff see them, an order as support staff see it, and the refusal | `e2e/layout.spec.ts` |

## 17. Built in Phase 9

Business buyers can ask for a quotation, staff can write it, and the buyer can accept it. A verified business sees its own prices. No credit and no payment terms: an accepted quotation ends in an order that is paid for like any other. Why it is built this way is in [ADR 0022](adr/0022-business-purchasing-and-quotations-as-built.md). Every page is rendered on the server and works with scripts switched off.

### Components added

| Component | File | What it is for |
|---|---|---|
| `QuoteRequestLink`, `BusinessPriceSection`, `BuyingForNote`, `QuoteFromCart`, `BusinessQuoteLinks` | `components/quotes/business-parts.tsx` | The way into a request from a product or a cart; the business price of a size; "Buying for …"; the links from the company profile |
| `QuoteRequestForm` | `components/quotes/request-form.tsx` | The rows of a request: a product code or a description, packs and a note |
| `OutcomeNote`, `AcceptForm`, `ChangesForm`, `DeclineForm` | `components/quotes/quote-actions.tsx` | What accepting would lead to, and the three steps a buyer can take |
| `QuoteRequestLines`, `QuotedLines`, `QuoteAmounts`, `QuoteTermsText`, `QuoteHistory`, `QuoteRevisionList` | `components/quotes/quote-parts.tsx` | What was asked, what was quoted, the amounts, the terms and what happened |
| `PrintButton` | `components/ui/print-button.tsx` | Prints a document page |
| `QuoteStatusPill`, `FollowUpPill`, `QuoteQueue`, `RequestedLines`, `AcceptancePreview`, `RevisionContent`, `PublishedRevision`, `PublishedRevisions`, `AdminQuoteHistory` | `components/admin/quotes.tsx` | The staff queue and one request as staff see it |
| `DraftEditor`, `SavedDraft` | `components/admin/quote-draft.tsx` | Writing a revision, and the draft as saved |

Working examples are on `/design-system` under "Quotations and business prices".

### Screens for the buyer

| Address | Who | What it shows and does |
|---|---|---|
| `/business` | Anyone; may be indexed | What the store does and does not offer a business, and the way on: the request form and, signed in, the quotations |
| `/bulk-quote` | Anyone; never indexed | Signed out: how it works, with "Sign in" and "Create an account". Signed in: rows "Item 1" and on, each with "Product code" or "Or a description", "Packs" and "Note"; "Delivery PIN code", "Note for the whole request", "Send the request". `?sku=` fills a size in and `?from=cart` the cart |
| `/account/quotes` | Signed in | The buyer's requests and quotations, ten a page, by state |
| `/account/quotes/:id` | Its buyer | What was asked, the quotation in force and its history. "Accept the quotation" with "Deliver to", "Send the bill to", "Your purchase-order reference" and a box "I have read this quotation and its terms, and I accept them". "Ask for changes", "Decline", and withdrawing a request that has no quotation yet |
| `/account/quotes/:id/revisions/:revisionNo` | Its buyer | One revision as a document, to print |
| Product, cart and checkout | A verified business's member | The business price with the badge "Business price", and "Buying for …" |
| Product and cart | Anyone | "Request a quotation for this size" and "Ask for a quotation for these items" |
| Order pages | Its buyer | "Placed for", "Your purchase-order reference" and "Made from quotation" where they apply |
| `/account`, `/account/business` | Signed in | A "Quotes" card, and a "Quotations" section on the company profile |

Before the buyer agrees, the page says which of two things accepting does: "Accepting places an order that you then pay for", with the button "Accept and place the order", or "Accepting places no order yet: our team gets in touch", with "Accept the quotation". The terms are headed "Draft terms, not yet approved by the business owner" (decision D30).

### Screens for staff

| Address | Who | What it shows and does |
|---|---|---|
| `/admin/quotes` | Sales, orders, support, admin | The queue, filtered by state with counts for what waits for staff; "Find by part of a quotation number" |
| `/admin/quotes/:id` | The same; changing needs sales or admin | "Who asked, and where it goes", "What was asked for", "The acceptance" with "Mark as followed up", "Write revision N" with "Save draft" and "Publish revision N", "The draft as saved", "Published revisions", "Close the request", "History" |
| `/admin/orders/:id` | As in Phase 8 | "Where it stands" also shows "Placed for the business", "Made from quotation" and "Buyer's purchase-order reference" |

A draft names the price of one pack. No form names a total.

### States

| State | Where | What is shown |
|---|---|---|
| No requests | `/account/quotes` | "No requests yet" |
| Signed out | `/bulk-quote` | How it works, and the way to sign in; account and staff pages ask for sign-in |
| A newer revision exists (`QUOTE_REVISION_STALE`) | `/account/quotes/:id` | "The store sent a newer quotation after this page was opened. Nothing was done. The quotation below is the one in force now: read it, then decide." |
| The date passed (`QUOTE_EXPIRED`) | The same | "The date until which this quotation could be accepted has passed. Nothing was done. Send a new request if you still need the goods." |
| Already closed (`QUOTE_NOT_OPEN`) | The same | "This can no longer be done: the quotation was already accepted, declined, withdrawn or closed. The page now shows where it stands." |
| Figures do not add up (`QUOTE_INVALID`) | The same | "The figures of this quotation do not add up, so it cannot be accepted. Nothing was accepted or charged. Ask for changes, so that the store sends a corrected quotation." |
| The outcome changed (`QUOTE_CHANGED`) | The same | "What accepting leads to has changed since the page was shown to you. Nothing was accepted or charged. Read below what would happen now, and accept again if you agree." |
| A size cannot be ordered (`QUOTE_LINE_UNAVAILABLE`) | The same | "A size on this quotation can no longer be ordered. Nothing was accepted or charged. Ask for changes, and the store can send a new quotation." |
| Not enough stock (`INSUFFICIENT_STOCK`) | The same | "The store cannot supply everything on this quotation now. Nothing was accepted, set aside or charged. Ask for changes, for example a smaller quantity, or try again later." |
| The business cannot be acted for (`QUOTE_COMPANY_ACCESS`) | The same | "This quotation was made for a business you can no longer act for, or that is no longer verified. Nothing was accepted or charged. Your company profile shows where the business stands." |
| The address is gone (`NOT_FOUND`) | The same | "The address you chose is no longer in your address book. Nothing was accepted or charged. Choose another address and accept again." |
| Staff, closed meanwhile | `/admin/quotes/:id` | "This can no longer be done: the quotation was accepted, declined, withdrawn, closed, followed up, or its date passed. Nothing was changed. The page now shows where it stands." |
| Staff, the draft changed | The same | Saving or publishing is refused in words; nothing is overwritten and what was typed stays in the form |
| Staff without the right to write | The same | Everything is shown and no control; a forced request: "Only sales staff and administrators can change a quotation. Nothing was changed. You can read everything on this page." |
| Another buyer's quotation, or none | Buyer pages | 404, the same for both |
| Data unavailable | Every page above | 503 with `ErrorState`, for example "This quotation could not be loaded"; the frame stays |

### Wording changed elsewhere

The help page has a topic on quotations. The account overview and the company profile link to the quotations.

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| From a business profile to an order: review, request, revised offer, acceptance and order | `e2e/quotes.spec.ts` |
| An item described in words makes no order, and staff record the follow-up | `e2e/quotes.spec.ts` |
| A visitor reads how it works, signs in and comes back with the size filled in; errors are said beside their rows | `e2e/quotes.spec.ts` |
| Decline, withdraw and close; refused acceptance: stale, duplicate, goods gone, offer withdrawn, outcome changed, suspended business; another business sees nothing | `e2e/quotes.spec.ts` |
| The staff desk is closed to customers and other roles and read-only for order and support staff; a draft a colleague changed is not overwritten | `e2e/quotes.spec.ts` |
| A request is sent, found and accepted without scripts | `e2e/quotes.spec.ts` |
| Business and ordinary buyers each see, order and pay their own price; a waiting or suspended business pays the ordinary price; the business page | `e2e/business-buying.spec.ts` |
| The quotation pages at four widths (29 kinds of page with those of business buying); the private addresses; the link crawl | `e2e/layout.spec.ts`, `e2e/access.spec.ts`, `e2e/links.spec.ts` |

A quotation whose date has passed is not shown in a browser test: the API tests move the stored date (`test/quotes.int-spec.ts`).

## 18. Built in Phase 10

Staff have a dashboard, customer records, support notes, reports, fuller lists and shipment tracking with a carrier simulator. Why it is built this way is in [ADR 0023](adr/0023-back-office-and-dispatch-as-built.md). Who may open each page comes from `packages/contracts`, the same lists the API uses. Every page works with scripts switched off.

### Components added

| Component | File | What it is for |
|---|---|---|
| `DashboardFigures` | `components/admin/dashboard.tsx` | Counted figures, each a link to its list |
| `AccountStatusPill`, `CustomersTable`, `CustomerDetails`, `CustomerBusiness`, `CustomerRecords`, `AccountStateSection` | `components/admin/customers.tsx` | Finding a customer, one account, and suspending or reinstating it |
| `SupportNoteList`, `SupportNotes` | `components/admin/support-notes.tsx` | Notes on a customer or an order |
| `ReportSection` | `components/admin/reports.tsx` | One report: its choices, the row count and the download |
| `CarrierSimulatorNote`, `SimulatedHandOver`, `StaffTrackingEvents`, `ShipmentReviewNotice`, `TrackingSection` | `components/admin/tracking.tsx` | Tracking a shipment and deciding a delivery problem |
| `TrackingEvents` | `components/checkout/tracking-events.tsx` | What the carrier reported, as the buyer sees it |
| `ListSearch`, `OneBuyer` | `components/admin/lists.tsx` | The search above a staff list, and a list narrowed to one buyer |

Examples are on `/design-system` under "Cart and order": "The tracking of a shipment, for staff and for the buyer", "The search above a staff list", "The staff dashboard" and "How an account stands, and the support notes about it". There is no separate example of a report section.

### Screens for the buyer

| Address | Who | What it shows and does |
|---|---|---|
| `/account/orders/:id` | Its buyer | "What the carrier reported", in fixed words. No time to come is stated |

### Screens for staff

| Address | Who | What it shows and does |
|---|---|---|
| `/admin` | Any staff | The dashboard: figures counted when the page is read, each leading to its list, "Includes demo data" where sample records are counted, "Counted on …". A role sees the figures whose lists it may open. Staff land here after signing in |
| `/admin/customers` | Support, orders, sales, admin | "Find a customer" by name, email address or order number. Nobody is listed until a search is made |
| `/admin/customers/:id` | The same; suspending needs admin | The account, business, orders, returns, quotations and support notes. "Suspend the account" and "Reinstate the account", with a reason |
| `/admin/orders/:id` | As in Phase 8 | Also "Tracking": "Hand to the carrier" or "Hand to the carrier simulator" (headed "This is a demonstration"), "Record it", "Advance the simulated consignment", "Simulate a delivery problem", "This shipment needs a decision". Support staff see the events and no control. Support notes on the order |
| `/admin/reports` | Orders, inventory, sales, admin, each its own reports | "First day", "Last day", "Count the rows", "Download the file" |
| `/admin/reports/:report/file.csv` | The report's roles | The CSV file, with a `demo` column; the download is audited |
| Staff lists | As before | Search, filters and pages in the address. The order list has six columns, the shipment list five |

The menu groups are Overview, Orders, Catalogue, Stock and delivery, People and Records.

### States

| State | Where | What is shown |
|---|---|---|
| Nothing looked up | `/admin/customers` | "Nobody has been looked up yet" |
| No note | `/admin/orders/:id` | "Nobody has written a note about this order yet." |
| No figures for the role | `/admin` | "There are no figures for your roles" |
| No report for the role | `/admin/reports` | A sentence saying there is none |
| No row fits, or too many | `/admin/reports` | "No row fits what is chosen"; "There are too many rows for one file". A file is never cut short |
| Signed out, or a customer | Staff pages | The sign-in page, or 403 |
| Without the role | Staff pages | 403 in the store's frame |
| A staff account on the customers page | `/admin/customers/:id` | It is not suspended here; the page points to Settings |
| No such customer | The same | 404 |
| Data unavailable | Every page above | 503 with `ErrorState`: "The figures could not be loaded", "The customers could not be loaded", "This customer could not be loaded", "The reports could not be loaded" |

Phase 10 added no new problem code.

### Wording changed elsewhere

Staff who sign in through the form arrive at `/admin`; a customer arrives at the account.

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| For each role: the menu, the pages and every staff route of the API; customers and visitors get nothing; read-only staff see no control and a forged post is refused | `e2e/backoffice.spec.ts` |
| Every dashboard figure equals the total of its list, moves by one with an order, and is shown by role | `e2e/backoffice.spec.ts` |
| Customers are found and shown by role; support notes stay in order and out of the customer's and the audit log's sight; suspend and reinstate with a reason | `e2e/backoffice.spec.ts` |
| Reports by role, counted, downloaded and audited; the rejected rows of an import as a file; a choice that makes no sense is said beside its box; a formula is disarmed | `e2e/backoffice.spec.ts` |
| Staff lists search, filter and page without scripts; the audit log narrowed to days and to one record; no unused control; where staff land after signing in | `e2e/backoffice.spec.ts` |
| An order is sent through the carrier simulator to delivery; a delivery problem is decided; two staff at once; support decides nothing; refunds are audited | `e2e/dispatch.spec.ts` |
| With no carrier connected: staff name the carrier, record its reports by hand and mark the delivery; a problem is recorded and resolved by hand. Runs against a second API with `CARRIER_PROVIDER=manual` | `e2e/manual-carrier.spec.ts` |
| The staff pages of this phase at four widths (46 kinds of page with the order pages); the private addresses; the link crawl | `e2e/layout.spec.ts`, `e2e/access.spec.ts`, `e2e/links.spec.ts` |

Not shown in a browser test: a report above the 5,000-row limit (`test/exports.int-spec.ts` covers the refusal), and giving a shipment up where the carrier is typed by hand (shown with the simulator).

## 19. Built in Phase 11

Wish lists, purchase lists, reordering, brand pages, collections, a comparison and a better order of search results. Why it is built this way is in [ADR 0024](adr/0024-saved-lists-brands-collections-and-search-as-built.md). A saved list holds a product, a size and a number of packs, never a price. Every page works with scripts switched off.

### Components added

| Component | File | What it is for |
|---|---|---|
| `KeepForLater` | `components/catalogue/save-controls.tsx` | Saving a product to the wish list or a purchase list |
| `CompareLink`, `ComparisonUnderWay`, `CompareTable` | `components/catalogue/compare.tsx` | Choosing products and setting them side by side |
| `BrandTile`, `BrandGrid`, `CollectionTile`, `CollectionGrid`, `CollectionsSection` | `components/catalogue/browse-cards.tsx` | Brands and collections |
| `ProductList` | `components/catalogue/product-list.tsx` | A list of products with its paging |
| Structured data | `components/catalogue/structured-data.tsx` | What a search engine is told, only when the site is open to them |
| `RefusedAlert`, `CartAdditionsAnswer`, `OrderAgain`, `PurchaseListLineFacts`, `PurchaseListLineCard` | `components/account/lists.tsx` | Lists, and what happened to each line put into the cart |
| `CollectionWordingFields` | `components/admin/collection-fields.tsx` | The title and words of a collection |

Examples are on `/design-system` under "Comparing, keeping and ordering again" and "Brands and collections" (the second appears only where the store has a brand or a collection). There is no separate example of the collection fields.

### Screens for the buyer

| Address | Who | What it shows and does |
|---|---|---|
| `/compare` | Anyone; never indexed | Up to four products in the address, side by side with the specification values the API sent. Compare links are on lists and product pages |
| `/p/:slug` | Anyone | "Keep for later": "Save to wish list", "Add to the list"; a visitor sees "Sign in to save this product" |
| `/account/wishlist` | Signed in | Saved products at today's price, "Move to cart" and "Remove". At most 100 |
| `/account/purchase-lists` | Signed in | The lists, "Create the list" with "Name of the list". At most 20 |
| `/account/purchase-lists/:id` | Its owner | The lines and their state, "Add the whole list to the cart", and deleting after "Yes, delete the list". At most 50 lines; no total |
| `/account/orders/:id` | Its buyer | "Order again": "Put these in my cart", then "What happened to each line" and "Go to your cart". Nothing is ordered or charged |
| `/brands`, `/brands/:slug` | Anyone | Brands with a product on sale; one brand's products with filters |
| `/collections`, `/collections/:slug` | Anyone | Collections staff made, in their order, with "The store's staff chose the products shown here." |
| `/` and the footer | Anyone | "Shop by job" on the home page; "Collections" and "Brands" in the footer's "Shop" group |

### Screens for staff

| Address | Who | What it shows and does |
|---|---|---|
| `/admin/collections` | Catalogue, admin | The collections and "Add a collection". A new one is hidden |
| `/admin/collections/:id` | The same; showing and hiding need admin | Save the words, add a product by its code, move it up or down, remove it. "Show this collection" and "Hide this collection" take a reason. At most 60 products |

### States

| State | Where | What is shown |
|---|---|---|
| Nothing to compare | `/compare` | "Nothing to compare yet", with "Browse categories" |
| A fifth product | `/compare` | "No more than 4 products fit side by side. Remove one to add another." |
| Something left the store | `/compare`, lists | "Some of what you chose is not shown", or the line stays and says why |
| No brand, no collection | `/brands`, `/collections` | "No brands yet", "No collections yet" |
| Filters match nothing | `/brands/:slug` | "No products match these filters", with "Clear filters" |
| A page past the last | `/brands/:slug` | "There is no page N of this list", with "Go to the first page" |
| A full wish list or too many lists | Product and list pages | The limit in words |
| A name already used | `/account/purchase-lists` | "You already have a list with this name." |
| A size sold on quotation only | Product page | "This size is sold on quotation only, so it cannot be put on a purchase list." |
| The chosen list is gone | Product page | "That list is no longer there. Choose another." |
| The collection changed meanwhile | `/admin/collections/:id` | "The products of this collection have changed. Reload the page and try again." |
| Catalogue staff and visibility | The same | "Only an administrator can show or hide a collection." |
| Signed out | Account pages; saving | The sign-in page; a `GET` saves nothing |
| Another account's list, a hidden collection, an unknown brand | Their pages | 404 |
| Data unavailable | Every page above | 503 with `ErrorState`, for example "Your wish list could not be loaded" or "The brands could not be loaded" |

Phase 11 added no new problem code.

### Wording changed elsewhere

The account menu's "Wishlist" and "Purchase lists" and the drawer's "Collections" and "Brands" lead to built pages.

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| Wish list: sign-in, no `GET` saves, move to cart, a refused or withdrawn product, owner only | `e2e/saved.spec.ts` |
| Purchase lists: made, filled, changed, put in the cart, deleted; lines that cannot be ordered; limits; another account | `e2e/saved.spec.ts` |
| Ordering again only fills the cart; another account's order cannot be; lists work without scripts | `e2e/saved.spec.ts` |
| Comparison: attributes, the fifth product, the address only, never indexed, without scripts | `e2e/browse.spec.ts` |
| Brand pages; collections in public and for staff, a long one a page at a time, a changed order not overwritten; order of search results | `e2e/browse.spec.ts` |
| The HTML the server sends for public, private and arranged pages; the sitemap; how built files are kept | `e2e/rendered-seo.spec.ts` |
| With indexing switched on: a category describes its place in the store; samples, choices and searches name no address; the browser accepts the structured data under the content policy | `e2e/indexing-on.spec.ts` |
| The pages of this phase at four widths; the private addresses; the link crawl | `e2e/layout.spec.ts`, `e2e/access.spec.ts`, `e2e/links.spec.ts` |

## 20. Built in Phase 15

The home page as the owner approved it: a kitchen cabinet that assembles as the visitor scrolls, then the shopping sections. Why it is built this way is in [ADR 0026](adr/0026-landing-page-cabinet-story-as-built.md).

### The page, from top to bottom

| Part | Heading | What it shows and does |
|---|---|---|
| Start | "The right fitting, in the quantity the job needs" | "Browse categories" and "Request a bulk quote", and a note that the products are samples when one is on the page |
| Doors | "Hinges first" | The hinge, its pack and price, links to its categories |
| Drawers | "Slides, handles, a tray" | A handle and a tray |
| Sink and wall | "Water in, towels up" | An elbow, a hose, a bracket and a towel rail |
| Bolts | "Fifty means fifty" | Fifty bolts laid out and counted; general words instead when the store's pack does not hold 50 |
| Your room | "What are you fitting out?" | Four choices ("Everything", "A home", "An office", "A project") that light the fittings, and links to the buyer-type pages |
| Below the story | "Eight categories, one store", "Shop by job", "See what is in the pack", "Buying for a project? Send one list.", "Before you order" | Categories (counted from the store's list), collections, products drawn as the pieces of one pack, bulk quotations, help |

### Components added

All in `apps/web/app/components/landing/`.

| Component | File | What it is for |
|---|---|---|
| `CabinetStory` | `cabinet-story.tsx`, `use-story.ts` | The six chapters, and the script that moves the cabinet |
| `CabinetScene` | `cabinet-scene.tsx`, `scene/` | The cabinet |
| `StoryRail` | `story-rail.tsx` | The bar under the story: Back and Next, and a way past the story. Wide: a mark for each chapter. On a phone, while the story runs: the name of the chapter over a bar of six parts; without scripts, the marks |
| `ProductRow` | `product-row.tsx` | A product in a chapter: "Demo", name, pack, price |
| `ShopSections`, `CategoryStrip`, `PackTile`, `BulkBand`, `HelpColumns` | Files of the same names | The sections below |
| `PackSymbol` | `pack-symbols.tsx` | The drawings of single pieces |

`CollectionsSection` gained the look `ruled`. Examples of the rail, a product row, a pack tile and the palette are on `/design-system` under "Cabinet story". The cabinet itself has no example there.

### Layouts

| Window | Layout |
|---|---|
| Wide: at least 1024 px wide, 480 px high and five to four in shape | The cabinet fills the stage, the words stand on the left |
| Everything else, tablets held upright included | The cabinet in a band under the header, the words below it, the bar at the bottom |
| Less than 480 px high | Plain page: nothing pinned, nothing moves |

In the layout with the cabinet above the words, the parts are named in every chapter but the opening. The six kinds of fitting go by the short names of the menu (`navLabel`) there. Below 360 px the text of the buttons gets smaller, down to 13 px, so that they keep to one row.

On the home page the header's board stays at the top of the window: 72 px with the wall above it from 768 px wide, 60 px below that, one row at every width. The demo strip scrolls away.

### Palette and type

Peacock blue and orange, Archivo, square corners. Made for this page, and since 26 December 2026 the look of the whole store: the values are in section 22. The status colours and the "Demo" badge are unchanged.

Contrast, worked out with the WCAG formula:

| Pair | Ratio |
|---|---|
| Ink on canvas, surface, sunken | 13.59, 15.57, 11.48 |
| Muted ink on canvas, surface, sunken | 6.96, 7.97, 5.88 |
| White on the band, on the stage #00525b | 10.57, 8.91 |
| Pale text #d5eae7 on the stage, on the bar | 7.10, 8.43 |
| Ink on the accent, on its hover | 5.51, 6.97 |
| Link on canvas, surface, sunken | 7.78, 8.91, 6.57 |
| Focus ring on canvas; white ring on the band | 7.78; 10.57 |

Orange is never used for text, and white is never set on orange (2.82).

### States

| State | What is shown |
|---|---|
| Less motion asked for, or a device found too slow | A still picture for each chapter, and "On this device the cabinet is shown step by step." |
| No scripts | The opening cabinet, all words and links; no choices |
| A product the public may not see | Its row is left out |
| The catalogue does not answer | 503. The story keeps its words, without products; two notices stand where the categories and the products would be |
| Opened at a chapter's address (`/#drawers`) | The opening picture until the script starts, then that chapter |

### Checks added to `npm run test:e2e`

| Check | Where |
|---|---|
| The technique under the production content policy; chapters, controls, choices, less motion; the pinned band; the palette | `e2e/landing.spec.ts` |
| The page at four widths, and chapters at rest | `e2e/layout.spec.ts`, `e2e/story.ts` |
| Without scripts; without the API; the new headings and names | `e2e/no-script.spec.ts`, `api-down.spec.ts`, `storefront.spec.ts` |

## 21. The plywood header (26 December 2026)

Chosen by the owner from three drawings. The decision is [ADR 0029](adr/0029-the-plywood-header.md). It is the header of every store page; the back office keeps its own.

| Width | On the board, from the left |
|---|---|
| From 1024 px | Name, Products, Shop by need, Brands, Bulk quote, a short search field, Sign in or Account, Cart |
| 768 to 1023 px | Name, a short search field, account, Menu, cart |
| Below 768 px | Name, search (magnifier), account, Menu, cart |

| Part | Behaviour |
|---|---|
| Products | A panel with the categories, each with its drawing and short name, then "All categories". The one being viewed is underlined |
| Shop by need | A panel with the three kinds of buyer and what each covers, then "Collections" |
| Closing a panel | Escape (the focus goes back to the word), a press or the focus elsewhere, the other menu, a link that was followed |
| Search | While in use, a panel under the board: what it searches, a large box, the button, the suggestions under it. Escape closes the list, then the panel |
| Cart | On the accent, with the number of lines on its icon |
| No scripts | Both menus and the search open; "Menu" leads to all categories |
| The categories could not be loaded | Products holds "All categories" only |

| Token | Value | Use |
|---|---|---|
| `ply` | #f0deba | The board; a link of a panel under the pointer |
| `ply-pale` | #fffaf0 | The panels |
| `ply-mid`, `ply-line` | #dcb77c, #8d6233 | The plies at the edge, the lines of a panel |

`palette.spec.ts` holds the contrast of the text (more than 7 to 1) and of the drawings and the focus ring (more than 3 to 1) on the board, in both palettes.

## 22. The colours of the store

Decided by the owner on 26 December 2026; why is in [ADR 0030](adr/0030-peacock-palette-for-the-store.md). The class `palette-peacock` of `app.css`, on `<body>` of every page in the store's frame, gives the tokens of section 2 these values.

| Token | Value | Contrast |
|---|---|---|
| `canvas` | `#EAF1F0` | |
| `surface` | `#FFFFFF` | |
| `sunken` | `#CFE1DF` | |
| `ink` | `#06282D` | 13.59 on canvas, 15.57 on surface, 11.48 on sunken |
| `ink-muted` | `#36565A` | 6.96 on canvas, 7.97 on surface, 5.88 on sunken |
| `band` | `#00464E` | White on it: 10.57 |
| `border` | `#9FB4B6` | Decorative only |
| `border-strong` | `#5D7275` | At least 3 on canvas and surface |
| `accent` | `#FF6B42` | `ink` on it: 5.51 |
| `accent-hover` | `#FF8F6D` | `ink` on it: 6.97 |
| `link`, `focus` | `#00525B` | 7.78 on canvas, 8.91 on surface, 6.57 on sunken |

- Text and headings are Archivo. A heading of the page is at weight 750 and 112 % width.
- Corners are square. Pills stay round.
- The status pairs, the code typeface, the type scale, the spacing and the shadows are those of section 2.
- The back office keeps the values of section 2.
- Only the home page pins the header's band (`handle = { band: 'pinned' }`).
