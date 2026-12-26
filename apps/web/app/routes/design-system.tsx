import {
  SEARCH_SORTS,
  STOCK_STATES,
  type BasketDeliveryOption,
  type DeliveryOption,
  type ListingFilters,
  type ProductSummary,
} from '@app/contracts';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { ExampleDashboard, ExampleSupportNotes } from '~/components/admin/backoffice-examples';
import {
  ExampleOrderHistory,
  ExampleOrderPayments,
  ExampleOrderStates,
} from '~/components/admin/orders-examples';
import { ExampleStaffQuote } from '~/components/admin/quotes-examples';
import { FilterLinks, StockStatePill } from '~/components/admin/stock';
import { ExampleListSearch, ExampleTracking } from '~/components/admin/tracking-examples';
import { ExampleKeeping } from '~/components/account/lists-examples';
import { BrandGrid, CollectionGrid } from '~/components/catalogue/browse-cards';
import { CategoryCard } from '~/components/catalogue/category-card';
import {
  CategoryIllustration,
  ILLUSTRATED_CATEGORIES,
} from '~/components/catalogue/category-illustration';
import { DeliveryOptions } from '~/components/catalogue/delivery-options';
import { ActiveFilters, FilterForm, SortForm } from '~/components/catalogue/listing-controls';
import { OptionChooser } from '~/components/catalogue/option-chooser';
import { ProductCard, ProductGridSkeleton } from '~/components/catalogue/product-card';
import {
  BasketMethods,
  OrderLines,
  Totals,
  type LineFacts,
} from '~/components/checkout/order-parts';
import {
  OrderTimeline,
  PaymentFacts,
  RefundList,
  ShipmentFacts,
} from '~/components/checkout/order-progress';
import {
  EXAMPLE_PAYMENT,
  EXAMPLE_PAYMENT_UNAVAILABLE,
  EXAMPLE_REFUNDS,
  EXAMPLE_SHIPMENT,
  EXAMPLE_TIMELINE,
} from '~/components/checkout/order-progress.examples';
import { PackTile } from '~/components/landing/pack-tile';
import { ProductRow } from '~/components/landing/product-row';
import { STORY_COLOURS } from '~/components/landing/story-colours';
import { StoryRail } from '~/components/landing/story-rail';
import '~/components/landing/landing.css';
import '~/components/landing/shop.css';
import {
  ExampleBusinessPrices,
  ExampleQuotation,
  ExampleQuoteSteps,
} from '~/components/quotes/quotes-examples';
import { StatusPill } from '~/components/status-pill';
import { Button, ButtonLink } from '~/components/ui/button';
import { LinkCard } from '~/components/ui/card';
import { Dialog } from '~/components/ui/dialog';
import { Alert, Badge, EmptyState, ErrorState, Skeleton, Spinner } from '~/components/ui/feedback';
import { Checkbox, FileInput, Select, Textarea, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { Icon, ICON_NAMES } from '~/components/ui/icon';
import { Breadcrumb, PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DetailList, Section as BoxedSection } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { Tabs } from '~/components/ui/tabs';
import { useToast } from '~/components/ui/toast';
import { dataOr } from '~/lib/api-result';
import { getBrands } from '~/lib/brands.server';
import { getCollections } from '~/lib/collections.server';
import { getCategories, getProducts } from '~/lib/catalogue.server';
import { exampleFormSchema } from '~/lib/form-schemas';
import { assembleStory, storyRow } from '~/lib/landing';
import { acceptedFor, failureFor, successFor } from '~/lib/form-state';
import { checkForm, readForm, rejected, success } from '~/lib/forms.server';
import { formatMoney, formatPack, keepUnitsTogether } from '~/lib/format';
import { readListingState } from '~/lib/listing';
import { pageMeta, siteOf } from '~/lib/seo';
import { getSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/design-system';

const TITLE = 'Design system';

/** A reference page for the people building the site, not for search engines. */
export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: 'The colours, type, spacing and components the site is built from.',
    indexable: false,
  });
}

/**
 * The cards and the table are shown with real entries of the demo catalogue, so that every
 * link on this page leads somewhere. Without the API those two examples are left out.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const [categories, products, session, brands, collections] = await Promise.all([
    getCategories(server),
    getProducts(server, { featured: true, pageSize: 3 }),
    getSession(server),
    getBrands(server),
    getCollections(server),
  ]);
  return {
    brands: dataOr(brands, []).slice(0, 4),
    collections: dataOr(collections, []).slice(0, 3),
    category: dataOr(categories, [])[0],
    products: products.status === 'ok' ? products.data.items : [],
    // Every form carries the form token, the example included.
    csrfToken: session.status === 'ok' ? session.data.csrfToken : '',
  };
}

/**
 * The example form's server side: the same schema as in the browser, checked again. It asks
 * nothing of the API and saves nothing, which is the only reason it may skip the form token.
 */
export async function action({ request }: Route.ActionArgs) {
  const form = await readForm(request);
  const checked = checkForm(exampleFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const { packs, gift } = checked.data;
  return success(
    form,
    `${packs} packs checked${gift ? ', marked as a sample' : ''}. Nothing was saved.`,
  );
}

// --- Tokens -------------------------------------------------------------------------------
// Class names are written out in full: the stylesheet is built from the names found in the
// source, so a name assembled at run time would have no style.

/** Stands for a sample picture. A file of the site itself: a real one is never committed. */
const SAMPLE_IMAGE = {
  url: '/share-image.png',
  alt: 'The share picture of the site',
  width: 1200,
  height: 630,
  standIn: true,
};

const COLOURS = [
  { name: 'canvas', hex: '#FAF8F5', use: 'Page background', swatch: 'bg-canvas' },
  { name: 'surface', hex: '#FFFFFF', use: 'Cards, forms, bars', swatch: 'bg-surface' },
  { name: 'sunken', hex: '#F1EDE6', use: 'Picture wells, table heads, hover', swatch: 'bg-sunken' },
  { name: 'ink', hex: '#14213D', use: 'Text; the footer and other dark bands', swatch: 'bg-ink' },
  { name: 'ink-muted', hex: '#556070', use: 'Secondary text', swatch: 'bg-ink-muted' },
  { name: 'band', hex: '#14213D', use: 'The band of the header; the ink here', swatch: 'bg-band' },
  { name: 'border', hex: '#DDD6CB', use: 'Dividers and card edges', swatch: 'bg-border' },
  {
    name: 'border-strong',
    hex: '#7D8694',
    use: 'Edges of form controls',
    swatch: 'bg-border-strong',
  },
  { name: 'accent', hex: '#F59E0B', use: 'The main action of a view', swatch: 'bg-accent' },
  {
    name: 'accent-hover',
    hex: '#E08A00',
    use: 'The main action, pointed at',
    swatch: 'bg-accent-hover',
  },
  { name: 'link', hex: '#9A4B00', use: 'Links in text', swatch: 'bg-link' },
  { name: 'focus', hex: '#1D4ED8', use: 'Focus ring', swatch: 'bg-focus' },
] as const;

// The peacock palette of the home page: the class `palette-peacock` of app.css gives the
// tokens above these values. The swatches stand in a box that carries the class, so each of
// them shows the palette's colour through the same class name as above.
const PEACOCK_TOKENS = [
  { name: 'canvas', hex: '#EAF1F0', swatch: 'bg-canvas' },
  { name: 'surface', hex: '#FFFFFF', swatch: 'bg-surface' },
  { name: 'sunken', hex: '#CFE1DF', swatch: 'bg-sunken' },
  { name: 'ink', hex: '#06282D', swatch: 'bg-ink' },
  { name: 'ink-muted', hex: '#36565A', swatch: 'bg-ink-muted' },
  { name: 'band', hex: '#00464E', swatch: 'bg-band' },
  { name: 'border', hex: '#9FB4B6', swatch: 'bg-border' },
  { name: 'border-strong', hex: '#5D7275', swatch: 'bg-border-strong' },
  { name: 'accent', hex: '#FF6B42', swatch: 'bg-accent' },
  { name: 'accent-hover', hex: '#FF8F6D', swatch: 'bg-accent-hover' },
  { name: 'link', hex: '#00525B', swatch: 'bg-link' },
  { name: 'focus', hex: '#00525B', swatch: 'bg-focus' },
] as const;

// The colours that only the cabinet story uses are STORY_COLOURS of components/landing: they
// are plain properties of the palette's class, painted by classes of the story's stylesheet.

const STATUS_COLOURS = [
  { name: 'success', classes: 'bg-success-surface text-success', use: 'Done, in order' },
  {
    name: 'warning',
    classes: 'bg-warning-surface text-warning',
    use: 'Needs attention; demo data',
  },
  { name: 'danger', classes: 'bg-danger-surface text-danger', use: 'Failed, blocked' },
  { name: 'info', classes: 'bg-info-surface text-info', use: 'Notes; planned' },
  { name: 'neutral', classes: 'bg-neutral-surface text-neutral', use: 'Not applicable' },
] as const;

/** One line shown at every size. Its sizes stay with their units, as they do in product names. */
const TYPE_SAMPLE = keepUnitsTogether('Hinge, 100 × 75 mm, pack of 2: ₹180');

const TYPE_SCALE = [
  {
    name: '4xl',
    size: '40 px',
    classes: 'font-heading text-4xl font-semibold',
    font: 'Barlow Semi Condensed 600',
  },
  {
    name: '3xl',
    size: '32 px',
    classes: 'font-heading text-3xl font-semibold',
    font: 'Barlow Semi Condensed 600',
  },
  {
    name: '2xl',
    size: '24 px',
    classes: 'font-heading text-2xl font-semibold',
    font: 'Barlow Semi Condensed 600',
  },
  {
    name: 'xl',
    size: '20 px',
    classes: 'font-heading text-xl font-semibold',
    font: 'Barlow Semi Condensed 600',
  },
  { name: 'lg', size: '18 px', classes: 'text-lg', font: 'Inter 400' },
  { name: 'base', size: '16 px', classes: 'text-base', font: 'Inter 400' },
  { name: 'sm', size: '14 px', classes: 'text-sm', font: 'Inter 400' },
  { name: 'xs', size: '12 px', classes: 'text-xs', font: 'Inter 400' },
  { name: 'mono', size: '14 px', classes: 'font-mono text-sm', font: 'JetBrains Mono 500' },
] as const;

const SPACING = [
  { step: '1', size: '4 px', bar: 'w-1' },
  { step: '2', size: '8 px', bar: 'w-2' },
  { step: '3', size: '12 px', bar: 'w-3' },
  { step: '4', size: '16 px', bar: 'w-4' },
  { step: '6', size: '24 px', bar: 'w-6' },
  { step: '8', size: '32 px', bar: 'w-8' },
  { step: '12', size: '48 px', bar: 'w-12' },
  { step: '16', size: '64 px', bar: 'w-16' },
] as const;

interface ExampleBand {
  quantity: string;
  price: string;
}

const NARROW_COLUMNS: readonly Column<ExampleBand>[] = [
  { key: 'quantity', header: 'Packs in one order', rowHeader: true, cell: (row) => row.quantity },
  { key: 'price', header: 'Price of one pack', nowrap: true, cell: (row) => row.price },
];

const NARROW_ROWS: readonly ExampleBand[] = [
  { quantity: '1 to 4 packs', price: '₹130' },
  { quantity: '5 packs or more', price: '₹120' },
];

const TABLE_COLUMNS: readonly Column<ProductSummary>[] = [
  { key: 'title', header: 'Product', cell: (row) => row.title, rowHeader: true },
  {
    key: 'sku',
    header: 'Code',
    cell: (row) => <span className="font-mono">{row.sku}</span>,
    nowrap: true,
  },
  { key: 'pack', header: 'Pack', cell: (row) => formatPack(row.pack), nowrap: true },
  {
    key: 'price',
    header: 'Demo price',
    cell: (row) => formatMoney(row.price),
    align: 'right',
    nowrap: true,
  },
];

const PAGE_COUNT = 12;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-12 scroll-mt-4 first:mt-0">
      <h2 id={id} className="border-b border-border pb-2 text-2xl md:text-3xl">
        {title}
      </h2>
      <div className="mt-6 space-y-6">{children}</div>
    </section>
  );
}

/**
 * A list of small swatches: the colour, its name and its value. On a phone the value is left
 * to screen readers and each colour is one short line, because this page is long there. The
 * classes are ones the site's stylesheet holds anyway.
 */
function SwatchList({
  colours,
}: {
  colours: readonly { name: string; hex: string; swatch: string }[];
}) {
  return (
    <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-4">
      {colours.map((colour) => (
        <li key={colour.name} className="flex items-start gap-2">
          <span
            aria-hidden="true"
            className={`mt-0.5 size-4 shrink-0 border border-border-strong ${colour.swatch}`}
          />
          <span className="flex min-w-0 flex-col font-mono text-xs wrap-anywhere">
            <span>{colour.name}</span>
            <span className="sr-only text-ink-muted sm:not-sr-only">{colour.hex}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Example({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="font-sans text-sm font-semibold tracking-wide text-ink-muted uppercase">
        {title}
      </h3>
      <div className="mt-3">{children}</div>
    </div>
  );
}

/** The story's chapters as they are without the catalogue: the bar needs only their names. */
const RAIL_CHAPTERS = assembleStory(null, null).chapters;

/** A small form that checks its one rule in the browser and confirms with a toast. */
function ExampleForm() {
  const toast = useToast();
  const [error, setError] = useState<string>();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const packs = Number(new FormData(form).get('packs'));
    if (!Number.isInteger(packs) || packs < 1 || packs > 999) {
      setError('Enter a whole number of packs from 1 to 999.');
      form.querySelector<HTMLInputElement>('[name="packs"]')?.focus();
      return;
    }
    setError(undefined);
    toast({ tone: 'success', message: `${packs} packs checked. Nothing was saved.` });
  }

  return (
    // The rule is checked here so that the example can show an error message of our own.
    <form noValidate onSubmit={onSubmit} className="grid max-w-xl gap-5 sm:grid-cols-2">
      <TextInput
        label="Number of packs"
        name="packs"
        inputMode="numeric"
        defaultValue="0"
        hint="A whole number from 1 to 999."
        error={error}
      />
      <Select label="Finish" name="finish" defaultValue="steel">
        <option value="steel">Stainless steel</option>
        <option value="brass">Brass</option>
        <option value="black">Black</option>
      </Select>
      <div className="sm:col-span-2">
        <TextInput label="Note for the order" name="note" optional />
      </div>
      <div className="sm:col-span-2">
        <FileInput
          label="Drawing of the part"
          name="drawing"
          accept=".png,.jpg,.jpeg"
          hint="A field for choosing one file. This example sends nothing: the file stays on your device."
          optional
        />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit">Check the form</Button>
      </div>
    </form>
  );
}

/**
 * A form built the way the site's real forms are: one schema, checked in the browser with
 * React Hook Form and again on the server. Without scripts only the server's check runs.
 */
function ExampleValidatedForm({
  csrfToken,
  outcome,
}: {
  csrfToken: string;
  outcome: Route.ComponentProps['actionData'];
}) {
  const kit = useFormKit(exampleFormSchema, {
    failure: failureFor(outcome),
    accepted: acceptedFor(outcome),
  });
  const done = successFor(outcome);

  return (
    <div className="max-w-xl space-y-4">
      {done !== undefined ? <Alert tone="success" role="status" title={done} /> : null}
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        labels={{ packs: 'Packs to check', note: 'Note', gift: 'Sample' }}
      >
        <TextInput
          label="Packs to check"
          hint="A whole number from 1 to 999."
          inputMode="numeric"
          {...kit.field('packs')}
        />
        <Textarea label="Note" optional rows={3} {...kit.field('note')} />
        <Checkbox label="This is a sample" hint="A tick box with a hint." {...kit.check('gift')} />
        <FormActions>
          <SubmitButton>Check on the server</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

function ExampleDialog() {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Open the dialog
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Remove this item?"
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                toast({ tone: 'info', message: 'This is an example. Nothing was removed.' });
              }}
            >
              Remove
            </Button>
          </>
        }
      >
        <p>
          A dialog asks one question that has to be answered before going on. Escape, the close
          button and a click outside all close it without doing anything.
        </p>
      </Dialog>
    </>
  );
}

function ExampleToasts() {
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Button
        variant="secondary"
        onClick={() => toast({ tone: 'success', message: 'Saved. This is an example.' })}
      >
        Show a confirmation
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          toast({ tone: 'info', message: 'For your information. This is an example.' })
        }
      >
        Show a note
      </Button>
      <Button
        variant="secondary"
        onClick={() => toast({ tone: 'danger', message: 'That did not work. This is an example.' })}
      >
        Show an error
      </Button>
    </div>
  );
}

// --- A product list's controls ------------------------------------------------------------
// The example works the way a category page does: every choice goes into this page's address
// and is read back from it. The brands, values and counts are made up and filter nothing.

const EXAMPLE_FACETS = [
  {
    kind: 'brand',
    code: 'brand',
    label: 'Brand',
    unit: null,
    values: [
      { value: 'example-one', label: 'Example brand one', count: 7 },
      { value: 'example-two', label: 'Example brand two', count: 4 },
    ],
  },
  {
    kind: 'attribute',
    code: 'material',
    label: 'Material',
    unit: null,
    values: [
      { value: 'Brass', label: 'Brass', count: 3 },
      { value: 'Stainless steel', label: 'Stainless steel', count: 6 },
      { value: 'Zinc alloy', label: 'Zinc alloy', count: 2 },
    ],
  },
  {
    kind: 'attribute',
    code: 'length_mm',
    label: 'Length',
    unit: 'mm',
    values: [
      { value: '75', label: '75', count: 5 },
      { value: '100', label: '100', count: 6 },
    ],
  },
] as const;

const EXAMPLE_SIZES = [
  { key: 'm6', name: 'M6 × 25 mm', note: '₹120, example price', available: true },
  { key: 'm8', name: 'M8 × 40 mm', note: '₹185, example price', available: true },
  { key: 'm10', name: 'M10 × 50 mm', note: 'Price on quotation', available: true },
  { key: 'm12', name: 'M12 × 60 mm', note: 'Unavailable', available: false },
] as const;

function ExampleListing({ searchParams }: { searchParams: URLSearchParams }) {
  const state = readListingState(searchParams, SEARCH_SORTS);
  const filters: ListingFilters = {
    facets: EXAMPLE_FACETS.map((facet) => ({
      ...facet,
      values: facet.values.map((value) => ({
        ...value,
        selected:
          facet.kind === 'brand'
            ? state.brand.includes(value.value)
            : state.attr.includes(`${facet.code}:${value.value}`),
      })),
    })),
    priceRange: {
      min: { amountMinor: 4000, currency: 'INR' },
      max: { amountMinor: 96000, currency: 'INR' },
    },
    total: 11,
  };
  const context = { path: '/design-system', fixed: {}, state };
  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <FilterForm {...context} filters={filters} />
      <div className="space-y-4">
        <SortForm {...context} sorts={SEARCH_SORTS} />
        <ActiveFilters {...context} filters={filters} />
        <p className="max-w-prose text-sm text-ink-muted">
          The brands, values and counts here are made up. Applying them changes this page’s address
          and the list of filters that are on, as it does on a category page, and nothing else.
        </p>
      </div>
    </div>
  );
}

// Made-up lines of an order, marked as sample data the way the store marks its own.
const EXAMPLE_LINES: readonly LineFacts[] = [
  {
    sku: 'EXAMPLE-BOLT-M8',
    title: 'Example hex bolt',
    variantName: 'M8 × 40 mm',
    pack: { quantity: 10, unit: 'piece' },
    demo: true,
    quantity: 3,
    unitPrice: { amountMinor: 18_000, currency: 'INR' },
    lineTotal: { amountMinor: 54_000, currency: 'INR' },
  },
  {
    sku: 'EXAMPLE-HINGE-100',
    title: 'Example butt hinge',
    variantName: null,
    pack: { quantity: 1, unit: 'pair' },
    demo: true,
    quantity: 1,
    unitPrice: { amountMinor: 32_000, currency: 'INR' },
    lineTotal: { amountMinor: 32_000, currency: 'INR' },
  },
];

// Made-up methods for a whole basket: one it can go by, and one it cannot.
const EXAMPLE_BASKET_METHODS: readonly BasketDeliveryOption[] = [
  {
    code: 'EXAMPLE-PARCEL',
    name: 'Parcel carrier',
    demo: true,
    fits: 'yes',
    charges: [
      {
        fromOrderValue: { amountMinor: 0, currency: 'INR' },
        charge: { amountMinor: 8000, currency: 'INR' },
      },
    ],
    charge: { amountMinor: 8000, currency: 'INR' },
    selectable: true,
  },
  {
    code: 'EXAMPLE-GOODS',
    name: 'Goods carrier',
    demo: true,
    fits: 'too_heavy',
    charges: [
      {
        fromOrderValue: { amountMinor: 0, currency: 'INR' },
        charge: { amountMinor: 45_000, currency: 'INR' },
      },
    ],
    charge: { amountMinor: 45_000, currency: 'INR' },
    selectable: false,
  },
];

// Made-up methods and charges, marked as sample data the way the store marks its own.
const EXAMPLE_DELIVERY: readonly DeliveryOption[] = [
  {
    code: 'EXAMPLE-PARCEL',
    name: 'Parcel carrier',
    demo: true,
    fits: 'yes',
    charges: [
      {
        fromOrderValue: { amountMinor: 0, currency: 'INR' },
        charge: { amountMinor: 8000, currency: 'INR' },
      },
      {
        fromOrderValue: { amountMinor: 200_000, currency: 'INR' },
        charge: { amountMinor: 4000, currency: 'INR' },
      },
    ],
  },
  {
    code: 'EXAMPLE-GOODS',
    name: 'Goods carrier',
    demo: true,
    fits: 'unknown',
    charges: [
      {
        fromOrderValue: { amountMinor: 0, currency: 'INR' },
        charge: { amountMinor: 45_000, currency: 'INR' },
      },
    ],
  },
];

function ExampleChooser({ searchParams }: { searchParams: URLSearchParams }) {
  const asked = searchParams.get('size');
  const chosen = EXAMPLE_SIZES.find((size) => size.key === asked) ?? EXAMPLE_SIZES[0];
  return (
    <>
      <OptionChooser
        options={EXAMPLE_SIZES.map((size, index) => ({
          ...size,
          to: index === 0 ? '/design-system' : `/design-system?size=${size.key}`,
        }))}
        current={chosen.key}
        announcement={`${chosen.name} chosen: ${chosen.note}.`}
      />
      <p className="mt-3 max-w-prose text-sm text-ink-muted">
        Chosen: {keepUnitsTogether(chosen.name)}. Each option is a link to this page with the choice
        in its address; a product page draws its price, pack and code from that.
      </p>
    </>
  );
}

export default function DesignSystem({ loaderData, actionData }: Route.ComponentProps) {
  const { category, products, csrfToken, brands, collections } = loaderData;
  const [searchParams] = useSearchParams();
  const requested = Number(searchParams.get('page'));
  const page =
    Number.isInteger(requested) && requested >= 1 && requested <= PAGE_COUNT ? requested : 1;

  return (
    <>
      <PageHeader trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          The colours, type, spacing and components every page is built from. A change made here
          changes the whole site, so this page is also where a change is checked.
        </p>
      </PageHeader>

      <div className="page-width mt-8">
        <noscript>
          <div className="mb-8">
            <Alert tone="warning" title="Some examples need scripts">
              <p>
                Scripts are switched off in this browser. The dialog, the toasts and the form check
                on this page will not respond; everything else is shown.
              </p>
            </Alert>
          </div>
        </noscript>

        <Section id="colour" title="Colour">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {COLOURS.map((colour) => (
              <li key={colour.name} className="rounded-lg border border-border bg-surface">
                <div className={`h-14 rounded-t-lg border-b border-border ${colour.swatch}`} />
                <div className="p-3">
                  <p className="font-mono text-sm">{colour.name}</p>
                  <p className="font-mono text-xs text-ink-muted">{colour.hex}</p>
                  <p className="mt-1 text-sm text-ink-muted">{colour.use}</p>
                </div>
              </li>
            ))}
          </ul>
          <Example title="Status pairs: text on its own background">
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {STATUS_COLOURS.map((status) => (
                <li key={status.name} className={`rounded-lg p-3 ${status.classes}`}>
                  <p className="font-mono text-sm font-semibold">{status.name}</p>
                  <p className="text-sm">{status.use}</p>
                </li>
              ))}
            </ul>
          </Example>
        </Section>

        <Section id="type" title="Type">
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {TYPE_SCALE.map((step) => (
              <li
                key={step.name}
                className="flex flex-col gap-1 p-3 sm:flex-row sm:items-baseline sm:gap-6"
              >
                <p className="w-44 shrink-0 font-mono text-xs text-ink-muted">
                  {step.name} · {step.size}
                  <br />
                  {step.font}
                </p>
                <p className={`min-w-0 ${step.classes}`}>{TYPE_SAMPLE}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="space" title="Spacing, corners and shadows">
          <Example title="Spacing steps">
            <ul className="flex flex-wrap items-end gap-4">
              {SPACING.map((space) => (
                <li key={space.step} className="text-center">
                  <div className={`mx-auto h-8 bg-ink ${space.bar}`} />
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    {space.step} · {space.size}
                  </p>
                </li>
              ))}
            </ul>
          </Example>
          <Example title="Corners and shadows">
            <ul className="flex flex-wrap gap-6">
              <li className="flex size-28 items-center justify-center rounded-sm border border-border-strong bg-surface text-center font-mono text-xs">
                rounded-sm
                <br />4 px
              </li>
              <li className="flex size-28 items-center justify-center rounded-lg border border-border-strong bg-surface text-center font-mono text-xs">
                rounded-lg
                <br />8 px
              </li>
              <li className="flex size-28 items-center justify-center rounded-full border border-border-strong bg-surface text-center font-mono text-xs">
                rounded-full
              </li>
              <li className="flex size-28 items-center justify-center rounded-lg bg-surface font-mono text-xs shadow-sm">
                shadow-sm
              </li>
              <li className="flex size-28 items-center justify-center rounded-lg bg-surface font-mono text-xs shadow-md">
                shadow-md
              </li>
              <li className="flex size-28 items-center justify-center rounded-lg bg-surface font-mono text-xs shadow-lg">
                shadow-lg
              </li>
            </ul>
          </Example>
          <Example title="The steel-rule line">
            <div aria-hidden="true" className="rule-ticks max-w-xl" />
          </Example>
        </Section>

        <Section id="buttons" title="Buttons">
          <Example title="On a light background">
            <div className="flex flex-wrap gap-3">
              <Button>Primary action</Button>
              <Button variant="secondary">Secondary action</Button>
              <ButtonLink to="/design-system#buttons" variant="secondary">
                A link that looks like a button
              </ButtonLink>
            </div>
          </Example>
          <Example title="On a dark band">
            <div className="on-inverse flex flex-wrap gap-3 rounded-lg bg-ink p-4">
              <Button>Primary action</Button>
              <Button variant="inverse">Inverse action</Button>
            </div>
          </Example>
        </Section>

        <Section id="forms" title="Form fields">
          <Example title="Fields checked in the browser">
            <ExampleForm />
          </Example>
          <Example title="A form checked against its schema, in the browser and on the server">
            <ExampleValidatedForm csrfToken={csrfToken} outcome={actionData} />
          </Example>
          <Example title="A boxed section with a list of details">
            <div className="max-w-2xl">
              <BoxedSection
                heading="h4"
                title="Delivery address"
                description="One group of facts, or one form, with a heading of its own."
                aside={<StatusPill tone="success">Default</StatusPill>}
              >
                <DetailList
                  items={[
                    ['Recipient', 'Demo Customer'],
                    ['City', 'Pune'],
                    ['Landmark', null],
                  ]}
                />
              </BoxedSection>
            </div>
          </Example>
        </Section>

        <Section id="feedback" title="Labels and messages">
          <Example title="Badges and status pills">
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone="demo">Demo</Badge>
              <Badge tone="planned">Planned</Badge>
              <Badge tone="neutral">Phase 5</Badge>
              <StatusPill tone="success">Running</StatusPill>
              <StatusPill tone="warning">Updates pending</StatusPill>
              <StatusPill tone="danger">Not reachable</StatusPill>
              <StatusPill tone="neutral">Not checked</StatusPill>
            </div>
          </Example>
          <Example title="How a stock record stands, in the back office">
            <div className="flex flex-wrap items-center gap-3">
              {STOCK_STATES.map((state) => (
                <StockStatePill key={state} state={state} />
              ))}
            </div>
          </Example>
          <Example title="How an order, a payment, a shipment and a return stand, in the back office">
            <ExampleOrderStates />
          </Example>
          <Example title="Alerts">
            <div className="grid gap-3 lg:grid-cols-2">
              <Alert tone="info" title="A note">
                <p>Something worth knowing before going on.</p>
              </Alert>
              <Alert tone="success" title="Done">
                <p>What was asked for has happened.</p>
              </Alert>
              <Alert tone="warning" title="Check this">
                <p>Something needs attention but nothing has failed.</p>
              </Alert>
              <Alert tone="danger" title="This did not work">
                <p>What went wrong, and what to do next.</p>
              </Alert>
            </div>
          </Example>
          <Example title="Nothing to show, and failed to load">
            <div className="grid gap-3 lg:grid-cols-2">
              <EmptyState
                heading="h4"
                title="No results"
                actions={<Button variant="secondary">A way forward</Button>}
              >
                <p>Says what is missing and offers the next step.</p>
              </EmptyState>
              <ErrorState
                heading="h4"
                title="This could not be loaded"
                reference="example-reference-0000"
              >
                <p>Says what failed, and gives the reference to quote.</p>
              </ErrorState>
            </div>
          </Example>
          <Example title="Loading">
            <div className="flex flex-wrap items-center gap-6">
              <Spinner label="Loading the example" />
              <div className="w-64 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            </div>
            <div className="mt-4">
              <ProductGridSkeleton count={4} />
            </div>
          </Example>
          <Example title="Toasts">
            <ExampleToasts />
          </Example>
        </Section>

        <Section id="overlays" title="Dialog and tabs">
          <Example title="Dialog">
            <ExampleDialog />
          </Example>
          <Example title="Tabs">
            <Tabs
              label="Example product details"
              items={[
                {
                  id: 'description',
                  label: 'Description',
                  content: <p>The first panel. It is open when the page loads.</p>,
                },
                {
                  id: 'specifications',
                  label: 'Specifications',
                  content: <p>The second panel. Arrow keys move between the tabs.</p>,
                },
                {
                  id: 'delivery',
                  label: 'Delivery',
                  content: <p>The third panel. Home and End jump to the first and last tab.</p>,
                },
              ]}
            />
          </Example>
        </Section>

        <Section id="navigation" title="Navigation">
          <Example title="Breadcrumb">
            <Breadcrumb
              trail={[
                { label: 'Categories', to: '/categories' },
                { label: 'Fasteners and fixings', to: '/c/fasteners-fixings' },
                { label: 'Example hex bolt' },
              ]}
            />
          </Example>
          <Example title="Links that choose one view of a list">
            <div id="views" className="scroll-mt-4">
              <FilterLinks
                label="Example views"
                items={[
                  {
                    to: '/design-system#views',
                    label: 'All',
                    current: searchParams.get('view') !== 'low',
                  },
                  {
                    to: '/design-system?view=low#views',
                    label: 'Low (3)',
                    current: searchParams.get('view') === 'low',
                  },
                ]}
              />
            </div>
          </Example>
          <Example title="Pagination">
            <div id="pagination" className="scroll-mt-4">
              <Pagination
                page={page}
                pageCount={PAGE_COUNT}
                hrefFor={(n) => `/design-system?page=${n}#pagination`}
                label="Example list"
              />
            </div>
          </Example>
        </Section>

        <Section id="lists" title="Product lists and choices">
          <Example title="Filters, order and the filters that are on">
            <ExampleListing searchParams={searchParams} />
          </Example>
          <Example title="A choice of size or pack">
            <ExampleChooser searchParams={searchParams} />
          </Example>
          <Example title="Delivery methods and charges for a PIN code">
            <div className="max-w-prose">
              <DeliveryOptions methods={EXAMPLE_DELIVERY} packs={1} />
              <p className="mt-3 text-sm text-ink-muted">
                The methods and charges staff have set for an area, and whether the chosen size can
                be sent that way. There is never a delivery time.
              </p>
            </div>
          </Example>
          <Example title="Search suggestions">
            <p className="max-w-prose">
              The search box in the header of this page is the example: type two letters or more and
              it lists matching categories and products, which the arrow keys go through. It asks
              the catalogue itself, so what it lists is what the store has.
            </p>
          </Example>
        </Section>

        {brands.length > 0 || collections.length > 0 ? (
          <Section id="browse" title="Brands and collections">
            {brands.length > 0 ? (
              <Example title="Brands">
                <BrandGrid brands={brands} heading="h4" />
              </Example>
            ) : null}
            {collections.length > 0 ? (
              <Example title="Collections">
                <CollectionGrid collections={collections} heading="h4" />
              </Example>
            ) : null}
          </Section>
        ) : null}

        <Section id="keeping" title="Comparing, keeping and ordering again">
          <ExampleKeeping products={products} />
        </Section>

        <Section id="quotations" title="Quotations and business prices">
          <Example title="A request and its quotation, as the buyer sees them">
            <ExampleQuotation />
          </Example>
          <Example title="What accepting leads to, and the steps of a request">
            <ExampleQuoteSteps />
          </Example>
          <Example title="A request and its quotation, as staff see them">
            <ExampleStaffQuote />
          </Example>
          <Example title="Prices kept for a verified business">
            <ExampleBusinessPrices />
          </Example>
        </Section>

        <Section id="orders" title="Cart and order">
          <Example title="The lines of an order">
            <div className="max-w-2xl">
              <OrderLines lines={EXAMPLE_LINES} />
              <p className="mt-3 text-sm text-ink-muted">
                Each line shows its quantity, the price of one pack and the amount as the server
                gave them: nothing is multiplied or added up in the browser. These lines are made
                up.
              </p>
            </div>
          </Example>
          <Example title="The amounts of an order">
            <div className="grid max-w-3xl gap-6 md:grid-cols-2">
              <Totals
                subtotal={{ amountMinor: 86_000, currency: 'INR' }}
                delivery={{ amountMinor: 8000, currency: 'INR' }}
                total={{ amountMinor: 94_000, currency: 'INR' }}
                method="Parcel carrier"
              />
              <Totals
                subtotal={{ amountMinor: 86_000, currency: 'INR' }}
                delivery={null}
                total={null}
              />
            </div>
            <p className="mt-3 max-w-prose text-sm text-ink-muted">
              On the right, before a delivery method is chosen: the charge and the total are not
              known yet, and the page says so. Tax always has a row, which says that it is not
              shown.
            </p>
          </Example>
          <Example title="Delivery methods for a whole order">
            <div className="max-w-prose">
              <BasketMethods methods={EXAMPLE_BASKET_METHODS} />
              <p className="mt-3 text-sm text-ink-muted">
                A method the order cannot go by says why, and has nothing to choose.
              </p>
            </div>
          </Example>
          <Example title="The steps an order has taken">
            <div className="max-w-prose">
              <OrderTimeline entries={EXAMPLE_TIMELINE} />
              <p className="mt-3 text-sm text-ink-muted">
                What has happened, oldest first, with who did it. A step the system took by itself
                names nobody. Nothing that is still to come is listed, and no time is promised for
                it. These steps are made up.
              </p>
            </div>
          </Example>
          <Example title="Where a payment stands, as the buyer sees it">
            <div className="grid max-w-4xl gap-6 md:grid-cols-2">
              <PaymentFacts payment={EXAMPLE_PAYMENT} />
              <PaymentFacts payment={EXAMPLE_PAYMENT_UNAVAILABLE} />
            </div>
            <p className="mt-3 max-w-prose text-sm text-ink-muted">
              The state and every amount are the server’s. A payment through the simulator says that
              no money moved. On the right, a store with no payment provider: the page says that it
              cannot take payments. These figures are made up.
            </p>
          </Example>
          <Example title="A shipment, and the refunds of an order">
            <div className="grid max-w-4xl gap-6 md:grid-cols-2">
              <ShipmentFacts shipment={EXAMPLE_SHIPMENT} />
              <RefundList refunds={EXAMPLE_REFUNDS} />
            </div>
            <p className="mt-3 max-w-prose text-sm text-ink-muted">
              A shipment says what has happened to it and never when it will arrive. The carrier and
              the references are made up.
            </p>
          </Example>
          <Example title="Payments and refunds of an order, as staff see them">
            <ExampleOrderPayments />
          </Example>
          <Example title="The history of an order, and a staff list with nothing in it">
            <ExampleOrderHistory />
          </Example>
          <Example title="The tracking of a shipment, for staff and for the buyer">
            <ExampleTracking />
          </Example>
          <Example title="The search above a staff list">
            <ExampleListSearch />
          </Example>
          <Example title="The staff dashboard">
            <ExampleDashboard />
          </Example>
          <Example title="How an account stands, and the support notes about it">
            <ExampleSupportNotes />
          </Example>
        </Section>

        <Section id="data" title="Table">
          <DataTable
            caption="Demo products (made-up names, codes and prices)"
            columns={TABLE_COLUMNS}
            rows={products}
            rowKey={(row) => row.slug}
            empty="The demo catalogue could not be loaded, so there are no rows to show."
          />
          <Example title="A narrow table">
            <p className="max-w-prose">
              A table of two short columns has no minimum width, so all of it is in sight on a
              phone. The prices here are made up.
            </p>
            <div className="mt-3 max-w-md">
              <DataTable
                narrow
                caption="Example prices by quantity (made up)"
                columns={NARROW_COLUMNS}
                rows={NARROW_ROWS}
                rowKey={(row) => row.quantity}
              />
            </div>
          </Example>
        </Section>

        <Section id="cards" title="Cards">
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            <li>
              <LinkCard to="/help" title="A link card" icon="help">
                An icon, a title and a line of text. The whole card is the link.
              </LinkCard>
            </li>
            {category !== undefined ? (
              <li>
                <CategoryCard category={category} />
              </li>
            ) : null}
            {products.slice(0, 2).map((product) => (
              <li key={product.slug}>
                <ProductCard product={product} />
              </li>
            ))}
            {products.slice(0, 1).map((product) => (
              <li key={product.slug}>
                <ProductCard product={{ ...product, image: SAMPLE_IMAGE }} />
              </li>
            ))}
          </ul>
          <p className="max-w-prose text-sm text-ink-muted">
            The category and product cards show entries of the demo catalogue. They are left out
            when the catalogue cannot be loaded. The last card shows how a picture that is not the
            store’s own is labelled.
          </p>
        </Section>

        <Section id="drawings" title="Drawings and icons">
          <Example title="Category drawings">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {ILLUSTRATED_CATEGORIES.map((slug) => (
                <li key={slug} className="rounded-lg border border-border bg-sunken p-3">
                  <CategoryIllustration
                    slug={slug}
                    className="mx-auto aspect-4/3 w-full max-w-40"
                  />
                  <p className="mt-2 text-center font-mono text-xs wrap-anywhere">{slug}</p>
                </li>
              ))}
            </ul>
          </Example>
          <Example title="Icons">
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
              {ICON_NAMES.map((name) => (
                <li
                  key={name}
                  className="flex flex-col items-center gap-1 rounded-lg border border-border bg-surface p-3"
                >
                  <Icon name={name} className="size-6" />
                  <span className="text-center font-mono text-xs wrap-anywhere">{name}</span>
                </li>
              ))}
            </ul>
          </Example>
        </Section>

        {/* Phase 15: parts of the home page. The cabinet itself is only there. */}
        <Section id="cabinet-story" title="Cabinet story">
          <Example title="The bar of the chapters">
            <p className="max-w-prose">
              The third chapter is marked as the current one. On the home page each number leads to
              its chapter; here they all lead to this example.
            </p>
            <div className="palette-peacock mt-3">
              {RAIL_CHAPTERS.map((chapter) => (
                <span key={chapter.id} id={chapter.id} />
              ))}
              <span id="products" />
              <div className="kps on-inverse overflow-x-auto">
                <StoryRail chapters={RAIL_CHAPTERS} current={2} />
              </div>
            </div>
          </Example>
          {products[0] !== undefined ? (
            <>
              <Example title="A product in a chapter">
                <div className="palette-peacock">
                  <div className="kps on-inverse p-4">
                    <ul className="kps-rows max-w-xl">
                      <ProductRow row={storyRow(products[0])} />
                    </ul>
                  </div>
                </div>
              </Example>
              <Example title="A pack on the pegboard">
                <div className="palette-peacock">
                  <div className="kps-shop max-w-xs p-4">
                    <PackTile product={products[0]} />
                  </div>
                </div>
              </Example>
            </>
          ) : null}
          <Example title="The palette of the home page">
            <p className="max-w-prose">
              The colours and the typeface of the home page. The box carries the class that page’s
              document has, so only what is in it takes them.
            </p>
            <div className="palette-peacock mt-3 border border-border p-3 sm:p-4">
              <h4 className="text-xl">Peacock palette</h4>
              <p className="text-sm text-ink-muted">
                Headings are heavy and wide, corners are square, and a price reads{' '}
                {formatMoney({ amountMinor: 18_000, currency: 'INR' })}.
              </p>
              <SwatchList colours={PEACOCK_TOKENS} />
              <p className="mt-2 text-sm text-ink-muted">Colours of the cabinet story alone:</p>
              <SwatchList colours={STORY_COLOURS} />
            </div>
          </Example>
        </Section>
      </div>
    </>
  );
}
