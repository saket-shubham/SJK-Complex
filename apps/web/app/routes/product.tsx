import {
  MAX_LINE_QUANTITY,
  cartSchema,
  pincodeSchema,
  quantityRuleText,
  skuSchema,
  type Availability,
  type DeliveryCheckResponse,
  type ProductDetail,
  type ProductVariant,
  type PublicPriceTier,
  type Specification,
  type UnavailableVariant,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import { CategoryIllustration } from '~/components/catalogue/category-illustration';
import { CompareLink, ComparisonUnderWay } from '~/components/catalogue/compare';
import { DeliveryOptions } from '~/components/catalogue/delivery-options';
import { OptionChooser } from '~/components/catalogue/option-chooser';
import { ProductGrid } from '~/components/catalogue/product-card';
import { SamplePictureBadge } from '~/components/catalogue/product-picture';
import { KeepForLater } from '~/components/catalogue/save-controls';
import { ProductStructuredData } from '~/components/catalogue/structured-data';
import { BusinessPriceSection, QuoteRequestLink } from '~/components/quotes/business-parts';
import { Button, ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DataTable, type Column } from '~/components/ui/table';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { checkDelivery, getProduct, getRelatedProducts } from '~/lib/catalogue.server';
import { carryComparison, COMPARE_PARAM, comparisonParam, readComparison } from '~/lib/compare';
import { cartAddFormSchema, cartQuantityFormSchema } from '~/lib/form-schemas';
import { failureFor, type FormFailure } from '~/lib/form-state';
import { formatMoney, formatPack, formatPerPack, keepUnitsTogether } from '~/lib/format';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { getBusinessPrices } from '~/lib/quotes.server';
import { isKeepIntent } from '~/lib/saved-forms';
import { getProductSaves, keepProduct } from '~/lib/saved.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { getSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { KEEP_FOCUS, rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/product';

/**
 * A sample product is not for search engines. A real one is, and the page with a size, a
 * picture or a PIN code chosen is that product again: it names the product's one address as
 * its own, which is where a search engine then files it.
 */
/** A size the store refuses to add may have gone out of stock: the page is read again. */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ loaderData, matches, params }: Route.MetaArgs): Route.MetaDescriptors {
  const product = loaderData?.product.status === 'ok' ? loaderData.product.data : undefined;
  const real = product !== undefined && !product.demo;
  return pageMeta(siteOf(matches), {
    title: product?.title ?? 'Product',
    ...(real ? { path: `/p/${params.slug}` } : {}),
    indexable: real,
  });
}

type Delivery =
  | { state: 'none' }
  | { state: 'invalid'; typed: string }
  | { state: 'unavailable'; typed: string; reference: string | undefined }
  | { state: 'answer'; typed: string; answer: DeliveryCheckResponse; packs: number };

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const query = new URL(request.url).searchParams;
  // The session is asked for the token the "Add to cart" form carries, signed in or not.
  const [product, related, session, businessPrices] = await Promise.all([
    getProduct(server, params.slug),
    getRelatedProducts(server, params.slug),
    getSession(server),
    getBusinessPrices(server, params.slug),
  ]);
  if (product.status === 'not_found') notFound();
  const saves = await getProductSaves(server, request, session, params.slug);

  // Each choice is read from the address and kept only if it is what it should be. A size
  // the product does not have, or a picture number past the last, falls back to the first.
  const variantText = query.get('variant') ?? '';
  const variant = skuSchema.safeParse(variantText).success ? variantText : undefined;
  const imageText = query.get('image') ?? '';
  const image = /^[1-9]\d?$/.test(imageText) ? Number(imageText) : 1;

  const typed = (query.get('pin') ?? '').trim().slice(0, 12);
  let delivery: Delivery = { state: 'none' };
  if (typed !== '') {
    if (!pincodeSchema.safeParse(typed).success) {
      delivery = { state: 'invalid', typed };
    } else {
      // The question is about the size the page shows: the one chosen when it is on sale,
      // otherwise the first. For a size that cannot be ordered it is about the place alone.
      const record = product.status === 'ok' ? product.data : undefined;
      const unavailable = record?.unavailableVariants.some((size) => size.sku === variant) ?? false;
      const size = unavailable
        ? undefined
        : (record?.variants.find((entry) => entry.sku === variant) ?? record?.variants[0]);
      const packs = size?.minQuantity ?? 1;
      const answer = await checkDelivery(
        server,
        typed,
        size === undefined ? undefined : { sku: size.sku, quantity: packs },
      );
      delivery =
        answer.status === 'ok'
          ? { state: 'answer', typed, answer: answer.data, packs }
          : {
              state: 'unavailable',
              typed,
              reference: answer.status === 'unavailable' ? answer.reference : undefined,
            };
    }
  }

  const complete =
    product.status === 'ok' &&
    related.status !== 'unavailable' &&
    delivery.state !== 'unavailable' &&
    businessPrices?.status !== 'unavailable' &&
    session.status === 'ok';
  return data(
    {
      csrfToken: session.status === 'ok' ? session.data.csrfToken : null,
      product,
      related,
      delivery,
      chosen: { variant, image },
      saves,
      businessPrices,
      comparison: readComparison(query),
    },
    { status: complete ? 200 : 503 },
  );
}

/**
 * "Add to cart": a product code and a number of packs, and nothing else. The form has no
 * field for a price. The API decides whether the size is sold, in that quantity, and
 * whether the store could supply it, and the page shows its reason beside the box.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);
  if (isKeepIntent(form.intent)) return keepProduct(server, request, form, params.slug);
  const checked = checkForm(cartAddFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: '/cart/items',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: cartSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo('/cart?notice=added');
}

/** "Stainless steel", "40 mm". */
function specificationText(specification: Specification): string {
  return specification.unit === null
    ? specification.value
    : `${specification.value} ${specification.unit}`;
}

/** "5 to 9 packs" or "10 packs or more". */
function quantityRange(from: number, to: number | null): string {
  if (to === null) return `${from} packs or more`;
  if (from === to) return `${from} ${from === 1 ? 'pack' : 'packs'}`;
  return `${from} to ${to} packs`;
}

interface PriceBand {
  key: string;
  quantity: string;
  price: string;
}

/** The price of one pack by quantity ordered: the ordinary price first, then each lower one. */
function priceBands(variant: ProductVariant): PriceBand[] {
  const [firstTier] = variant.priceTiers;
  if (firstTier === undefined) return [];
  const bands: PriceBand[] = [];
  if (firstTier.minQuantity > variant.minQuantity) {
    bands.push({
      key: 'base',
      quantity: quantityRange(variant.minQuantity, firstTier.minQuantity - 1),
      price: formatMoney(variant.price),
    });
  }
  for (const tier of variant.priceTiers satisfies readonly PublicPriceTier[]) {
    bands.push({
      key: String(tier.minQuantity),
      quantity: quantityRange(tier.minQuantity, tier.maxQuantity),
      price: formatMoney(tier.price),
    });
  }
  return bands;
}

const BAND_COLUMNS: readonly Column<PriceBand>[] = [
  { key: 'quantity', header: 'Packs in one order', rowHeader: true, cell: (band) => band.quantity },
  { key: 'price', header: 'Price of one pack', nowrap: true, cell: (band) => band.price },
];

/**
 * Whether the chosen size can be had now, as the API said. A size the store keeps no stock
 * record of is "on sale" and nothing more. How many there are is never shown.
 */
function AvailabilityLine({
  availability,
  quoted,
  demo,
}: {
  availability: Availability;
  /** Sold on quotation only. */
  quoted: boolean;
  demo: boolean;
}) {
  if (quoted && availability === 'not_tracked') {
    return (
      <>
        On quotation.{' '}
        <span className="text-ink-muted">The quotation says what the store can supply.</span>
      </>
    );
  }
  if (availability === 'not_tracked') {
    return (
      <>
        On sale.{' '}
        <span className="text-ink-muted">
          The store keeps no stock record of this size, so this page cannot say whether it is in
          stock.
        </span>
      </>
    );
  }
  return (
    <>
      {availability === 'in_stock' ? 'In stock.' : 'Out of stock.'}{' '}
      <span className="text-ink-muted">
        {availability === 'in_stock'
          ? 'The store does not show how many there are.'
          : 'None can be had at present.'}
        {demo ? ' This is demo stock: the figures behind it are sample data.' : ''}
      </span>
    </>
  );
}

/**
 * The quantity box and the button. The box starts at the size's smallest order and steps
 * by its step; the server checks the number again, because both can change while the page
 * is open.
 */
function AddToCartForm({
  variant,
  csrfToken,
  failed,
}: {
  variant: ProductVariant;
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  const kit = useFormKit(cartQuantityFormSchema, {
    failure: failed,
    values: { quantity: String(variant.minQuantity) },
  });
  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      labels={{ quantity: 'Packs', sku: 'Product code' }}
    >
      <input type="hidden" name="sku" value={variant.sku} readOnly />
      <div className="max-w-xs">
        <TextInput
          label="Packs"
          hint={`${quantityRuleText(variant)}.`}
          type="number"
          inputMode="numeric"
          min={variant.minQuantity}
          max={MAX_LINE_QUANTITY}
          step={variant.quantityStep}
          {...kit.field('quantity')}
        />
      </div>
      <FormActions>
        <SubmitButton>
          Add to cart<span className="sr-only">: {variant.sku}</span>
        </SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

/** Why the chosen size has no "Add to cart" button, in the store's own words. */
function cannotOrderText(option: Option): string | null {
  if (!option.available) return 'This size cannot be ordered at present.';
  if (option.variant.saleMode === 'quote_only') {
    return 'This size is sold on quotation only. It cannot be added to a cart.';
  }
  switch (option.variant.availability) {
    case 'in_stock':
      return null;
    case 'out_of_stock':
      return 'This size is out of stock, so it cannot be added to a cart.';
    case 'not_tracked':
      return 'The store keeps no stock record of this size, so it cannot be ordered yet.';
  }
}

/** One size or pack as the chooser lists it: on sale with its price, or unavailable. */
type Option =
  | { available: true; sku: string; variant: ProductVariant }
  | { available: false; sku: string; variant: UnavailableVariant };

function optionsOf(product: ProductDetail): Option[] {
  return [
    ...product.variants.map((variant) => ({ available: true as const, sku: variant.sku, variant })),
    ...product.unavailableVariants.map((variant) => ({
      available: false as const,
      sku: variant.sku,
      variant,
    })),
  ];
}

const optionName = (option: Option): string =>
  option.variant.name ?? formatPack(option.variant.pack);

function optionPrice(option: Option, demo: boolean): string {
  if (!option.available) return 'Unavailable';
  if (option.variant.saleMode === 'quote_only') return 'Price on quotation';
  return `${formatMoney(option.variant.price)}${demo ? ', demo price' : ''}`;
}

/**
 * A product: what staff entered about it and nothing else.
 *
 * The visitor chooses a size or pack, and the code, the price, the pack, the order terms
 * and the specifications shown are those of that size. The choice is in the address
 * (`?variant=`), each size is a link, and the page is drawn by the server: choosing works
 * without scripts, a chosen size can be linked to, and no price is ever worked out in the
 * browser. A size that staff marked as unavailable is listed without a price. A
 * specification the category asks for and the product does not give says "Not specified".
 *
 * The page says whether the chosen size is in stock when the store keeps a stock record of
 * it, and says that it does not know when it keeps none. It never shows how many there are.
 * The delivery check lists the methods and charges staff have set for the PIN code's area,
 * and no delivery time, because none is set anywhere.
 *
 * A size that is on sale at a price and in stock has an "Add to cart" form: a quantity and
 * a button. Any other size says in words why it has none. Adding to a cart takes no payment.
 */
export default function ProductPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, product, related, delivery, chosen, saves, comparison, businessPrices } =
    loaderData;

  if (product.status !== 'ok') {
    return (
      <>
        <PageHeader trail={[{ label: 'Product' }]} title="Product" />
        <div className="page-width mt-8">
          <ErrorState
            title="This product could not be loaded"
            reference={product.status === 'unavailable' ? product.reference : undefined}
            actions={
              <ButtonLink to="/categories" variant="secondary">
                Browse categories
              </ButtonLink>
            }
          >
            <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const record = product.data;
  const { slug, title, category, brand, demo, images } = record;
  const options = optionsOf(record);
  const selected = options.find((option) => option.sku === chosen.variant) ?? options[0];
  if (selected === undefined) return null;
  const isDefault = selected.sku === options[0]?.sku;

  const imageIndex = chosen.image <= images.length ? chosen.image - 1 : 0;
  const picture = images[imageIndex];
  const pin = delivery.state === 'none' ? undefined : delivery.typed;

  /** This page with a size, a picture or a PIN code chosen. The first of each needs no parameter. */
  const hrefFor = (change: { variant?: string; image?: number }): string => {
    const variant = change.variant ?? (isDefault ? undefined : selected.sku);
    const image = change.image ?? imageIndex + 1;
    const query = new URLSearchParams();
    if (variant !== undefined && variant !== options[0]?.sku) query.set('variant', variant);
    if (image > 1) query.set('image', String(image));
    if (pin !== undefined) query.set('pin', pin);
    const compared = comparisonParam(comparison);
    if (compared !== undefined) query.set(COMPARE_PARAM, compared);
    const text = query.toString();
    return text === '' ? `/p/${slug}` : `/p/${slug}?${text}`;
  };

  // The values of the chosen size count before those that hold for every size.
  const values = new Map<string, Specification>();
  for (const item of record.specifications) values.set(item.code, item);
  for (const item of selected.variant.specifications) values.set(item.code, item);
  const bands = selected.available ? priceBands(selected.variant) : [];
  const cannotOrder = cannotOrderText(selected);
  const relatedItems = related.status === 'ok' ? related.data.items : [];

  const trail = [
    { label: 'Categories', to: '/categories' },
    { label: category.name, to: `/c/${category.slug}` },
    { label: title },
  ];

  return (
    <>
      <ProductStructuredData product={record} sku={selected.sku} trail={trail} />
      <PageHeader
        trail={trail}
        title={keepUnitsTogether(title)}
        labels={demo ? <Badge tone="demo">Demo product</Badge> : undefined}
      />

      <div className="page-width mt-8 grid gap-8 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="self-start">
          <figure className="rounded-lg border border-border bg-sunken p-6">
            {picture === undefined ? (
              <>
                <CategoryIllustration slug={category.slug} className="mx-auto aspect-4/3 w-full" />
                <figcaption className="mt-3 text-center text-sm text-ink-muted">
                  A drawing for the category, not a photograph of this product.
                </figcaption>
              </>
            ) : (
              <>
                <img
                  src={picture.url}
                  alt={picture.alt}
                  width={picture.width}
                  height={picture.height}
                  // The largest thing on the page: fetched ahead of the small pictures below,
                  // which are the same full-size files (docs/PERFORMANCE.md).
                  fetchPriority="high"
                  className="mx-auto h-auto max-h-80 w-full rounded-sm object-contain"
                />
                {images.length > 1 || picture.standIn === true ? (
                  <figcaption className="mt-3 text-center text-sm text-ink-muted">
                    {images.length > 1 ? (
                      <span className="block">
                        Picture {imageIndex + 1} of {images.length}
                      </span>
                    ) : null}
                    <SamplePictureBadge image={picture} />
                    {picture.standIn === true ? (
                      <span className="mt-1 block">
                        Not a photograph of our own goods. The product may differ.
                      </span>
                    ) : null}
                  </figcaption>
                ) : null}
              </>
            )}
          </figure>
          {images.length > 1 ? (
            <nav aria-label="Pictures of this product" className="mt-3">
              <ul className="flex flex-wrap gap-2">
                {images.map((image, index) => (
                  <li key={image.url}>
                    <Link
                      to={hrefFor({ image: index + 1 })}
                      replace
                      preventScrollReset
                      state={KEEP_FOCUS}
                      aria-current={index === imageIndex ? 'true' : undefined}
                      className="block size-16 overflow-hidden rounded-sm border border-border-strong bg-surface p-1 aria-[current]:border-2 aria-[current]:border-ink"
                    >
                      <img
                        src={image.url}
                        alt=""
                        width={image.width}
                        height={image.height}
                        loading="lazy"
                        decoding="async"
                        fetchPriority="low"
                        className="size-full object-contain"
                      />
                      <span className="sr-only">
                        Picture {index + 1}: {image.alt}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>

        <div className="min-w-0">
          {options.length > 1 ? (
            <section aria-labelledby="options">
              <h2 id="options" className="text-2xl">
                Choose a size or pack
              </h2>
              <OptionChooser
                options={options.map((option) => ({
                  key: option.sku,
                  name: optionName(option),
                  note: optionPrice(option, demo),
                  available: option.available,
                  to: hrefFor({ variant: option.sku }),
                }))}
                current={selected.sku}
                announcement={`${optionName(selected)} chosen: product code ${selected.sku}, ${optionPrice(selected, demo)}.`}
              />
            </section>
          ) : null}

          <section aria-labelledby="chosen" className={options.length > 1 ? 'mt-6' : ''}>
            <h2 id="chosen" className={options.length > 1 ? 'sr-only' : 'text-2xl'}>
              {options.length > 1 ? 'The size you chose' : 'Pack and price'}
            </h2>
            <dl
              className={`grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-lg border border-border bg-surface p-4 sm:p-6 ${
                options.length > 1 ? '' : 'mt-3'
              }`}
            >
              <dt className="text-ink-muted">Price</dt>
              <dd data-testid="chosen-price">
                {!selected.available ? (
                  <span className="font-heading text-2xl leading-tight font-semibold">
                    Not available to order
                  </span>
                ) : selected.variant.saleMode === 'quote_only' ? (
                  <span className="font-heading text-2xl leading-tight font-semibold">
                    Price on quotation
                  </span>
                ) : (
                  <>
                    <span className="font-heading text-3xl leading-tight font-semibold">
                      {formatMoney(selected.variant.price)}
                    </span>{' '}
                    <span className="text-ink-muted">
                      {formatPerPack(selected.variant.pack)}
                      {demo ? ', demo price' : ''}
                    </span>
                  </>
                )}
              </dd>
              {options.length > 1 ? (
                <>
                  <dt className="text-ink-muted">Size or pack</dt>
                  <dd>{keepUnitsTogether(optionName(selected))}</dd>
                </>
              ) : null}
              <dt className="text-ink-muted">Pack</dt>
              <dd data-testid="chosen-pack">{formatPack(selected.variant.pack)}</dd>
              <dt className="text-ink-muted">Product code</dt>
              <dd className="font-mono text-sm wrap-anywhere" data-testid="chosen-code">
                {selected.sku}
              </dd>
              {selected.available ? (
                <>
                  <dt className="text-ink-muted">Order quantity</dt>
                  <dd>
                    From {selected.variant.minQuantity}{' '}
                    {selected.variant.minQuantity === 1 ? 'pack' : 'packs'}
                    {selected.variant.quantityStep > 1
                      ? `, in steps of ${String(selected.variant.quantityStep)}`
                      : ''}
                  </dd>
                </>
              ) : null}
              <dt className="text-ink-muted">Availability</dt>
              <dd data-testid="chosen-availability">
                {selected.available ? (
                  <AvailabilityLine
                    availability={selected.variant.availability}
                    quoted={selected.variant.saleMode === 'quote_only'}
                    demo={demo}
                  />
                ) : (
                  <>
                    Unavailable.{' '}
                    <span className="text-ink-muted">
                      This size cannot be ordered at present, and no price is shown for it.
                    </span>
                  </>
                )}
              </dd>
              {brand !== null ? (
                <>
                  <dt className="text-ink-muted">Brand</dt>
                  <dd>
                    {record.brandPage === true ? (
                      <Link to={`/brands/${brand.slug}`} className={TEXT_LINK}>
                        {brand.name}
                      </Link>
                    ) : (
                      brand.name
                    )}
                  </dd>
                </>
              ) : null}
              <dt className="text-ink-muted">Category</dt>
              <dd>{category.name}</dd>
            </dl>
            <p className="mt-3 max-w-prose text-sm text-ink-muted">
              {selected.available && selected.variant.saleMode === 'quote_only'
                ? 'No price is shown for this size. Ask for a quotation, and the store answers with one.'
                : `Every price is for one pack${demo ? ' and is made up for this demonstration' : ''}.`}
            </p>
          </section>

          {bands.length > 0 ? (
            <section aria-labelledby="quantity-prices" className="mt-8">
              <h2 id="quantity-prices" className="text-2xl">
                Prices for larger quantities
              </h2>
              <div className="mt-3 max-w-md">
                <DataTable
                  narrow
                  caption={`Price of one pack of ${selected.sku} by the number of packs ordered${
                    demo ? ' (demo prices)' : ''
                  }`}
                  columns={BAND_COLUMNS}
                  rows={bands}
                  rowKey={(band) => band.key}
                />
              </div>
            </section>
          ) : null}

          <BusinessPriceSection prices={businessPrices} sku={selected.sku} demo={demo} />

          <section aria-labelledby="add-to-cart" className="mt-8" data-testid="add-to-cart">
            <h2 id="add-to-cart" className="text-2xl">
              {selected.available && selected.variant.saleMode === 'quote_only'
                ? 'Ask for a quote'
                : 'Add to cart'}
            </h2>
            <div className="mt-3 max-w-prose">
              {cannotOrder !== null || !selected.available ? (
                <>
                  <p>{cannotOrder}</p>
                  {selected.available && selected.variant.saleMode === 'quote_only' ? (
                    <p className="mt-3">
                      <QuoteRequestLink sku={selected.sku} />
                    </p>
                  ) : null}
                </>
              ) : csrfToken === null ? (
                <p>The cart is not available right now. Try loading the page again in a moment.</p>
              ) : (
                <>
                  <AddToCartForm
                    // A new size is a new form: its box starts at that size's smallest order.
                    key={selected.sku}
                    variant={selected.variant}
                    csrfToken={csrfToken}
                    failed={failureFor(actionData)}
                  />
                  <p className="mt-3 text-sm text-ink-muted">
                    The cart shows the price for the quantity you choose. No payment is taken until
                    you pay for an order, and on this build payments are simulated: no money moves.
                  </p>
                </>
              )}
            </div>
          </section>

          <KeepForLater
            saves={saves}
            variant={selected.available ? selected.variant : null}
            severalSizes={options.length > 1}
            csrfToken={csrfToken}
            outcome={actionData}
          />

          <div className="mt-4 space-y-2" data-testid="compare">
            <CompareLink product={{ slug, sku: record.sku }} comparison={comparison} />
            <ComparisonUnderWay comparison={comparison} />
          </div>

          <section aria-labelledby="delivery" className="mt-8">
            <h2 id="delivery" className="text-2xl">
              Delivery to your PIN code
            </h2>
            <Form
              method="get"
              action={`/p/${slug}`}
              preventScrollReset
              state={KEEP_FOCUS}
              className="mt-3 flex max-w-md items-end gap-2"
            >
              {isDefault ? null : <input type="hidden" name="variant" value={selected.sku} />}
              {imageIndex > 0 ? <input type="hidden" name="image" value={imageIndex + 1} /> : null}
              {comparison.length > 0 ? (
                <input type="hidden" name={COMPARE_PARAM} value={comparisonParam(comparison)} />
              ) : null}
              <div className="min-w-0 flex-1">
                <TextInput
                  // A new answer shows the PIN code it is for, not what was typed before.
                  key={pin ?? ''}
                  label="PIN code"
                  name="pin"
                  hint="Six digits, to see whether the store delivers there and what it charges."
                  inputMode="numeric"
                  pattern="[1-9][0-9]{5}"
                  title="A six-digit PIN code"
                  maxLength={6}
                  autoComplete="postal-code"
                  defaultValue={pin ?? ''}
                  error={
                    delivery.state === 'invalid'
                      ? 'Enter a six-digit PIN code, such as 560001.'
                      : undefined
                  }
                />
              </div>
              <Button type="submit" variant="secondary">
                Check
              </Button>
            </Form>
            <div className="mt-4 max-w-prose" data-testid="delivery-answer">
              {delivery.state === 'answer' && delivery.answer.serviceable ? (
                <Alert
                  tone="success"
                  title={`We deliver to ${delivery.answer.pincode}`}
                  role="status"
                >
                  {delivery.answer.area !== null ? (
                    <p>
                      {delivery.answer.area.city}, {delivery.answer.area.state}.
                    </p>
                  ) : null}
                  {delivery.answer.demo ? (
                    <p className="mt-1">
                      <Badge tone="demo">Demo</Badge> The list of PIN codes is sample data until the
                      store decides where it delivers.
                    </p>
                  ) : null}
                  {delivery.answer.methods.length === 0 ? (
                    <p className="mt-1">
                      No delivery charge is set for this area yet, so none is shown.
                    </p>
                  ) : (
                    <>
                      <p className="mt-2">
                        What delivery costs there, by the value of the order
                        {delivery.answer.methods.some((method) => method.demo)
                          ? '. Methods and charges marked Demo are sample data'
                          : ''}
                        :
                      </p>
                      <DeliveryOptions methods={delivery.answer.methods} packs={delivery.packs} />
                    </>
                  )}
                  <p className="mt-2">
                    The store states no delivery time: none has been agreed with a carrier.
                  </p>
                </Alert>
              ) : delivery.state === 'answer' ? (
                <Alert
                  tone="warning"
                  title={`We do not deliver to ${delivery.answer.pincode} yet`}
                  role="status"
                >
                  <p>This PIN code is not on the store’s delivery list.</p>
                </Alert>
              ) : delivery.state === 'unavailable' ? (
                <Alert
                  tone="warning"
                  title="The delivery check is not available right now"
                  role="status"
                >
                  <p>
                    Try again in a moment.
                    {delivery.reference !== undefined ? ` Reference: ${delivery.reference}.` : ''}
                  </p>
                </Alert>
              ) : null}
            </div>
          </section>
        </div>
      </div>

      <div className="page-width mt-10 grid gap-10 md:grid-cols-2">
        {record.description !== '' ? (
          <section aria-labelledby="description">
            <h2 id="description" className="text-2xl">
              Description
            </h2>
            <p className="mt-3 max-w-prose whitespace-pre-line">{record.description}</p>
          </section>
        ) : null}

        {record.specificationFields.length > 0 ? (
          <section aria-labelledby="specifications">
            <h2 id="specifications" className="text-2xl">
              Specifications
            </h2>
            <div className="mt-3 overflow-hidden rounded-lg border border-border bg-surface">
              <table className="w-full text-left">
                <caption className="sr-only">
                  Specifications of {options.length > 1 ? optionName(selected) : title}
                </caption>
                <tbody>
                  {record.specificationFields.map((field) => {
                    const value = values.get(field.code);
                    return (
                      <tr key={field.code} className="border-b border-border last:border-b-0">
                        <th
                          scope="row"
                          className="w-2/5 px-4 py-3 align-top font-normal text-ink-muted"
                        >
                          {field.label}
                        </th>
                        <td className="px-4 py-3">
                          {value === undefined ? (
                            <span className="text-ink-muted">Not specified</span>
                          ) : (
                            keepUnitsTogether(specificationText(value))
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {options.length > 1 ? (
              <p className="mt-2 text-sm text-ink-muted">
                For {keepUnitsTogether(optionName(selected))}. “Not specified” means the store has
                no value on record.
              </p>
            ) : null}
          </section>
        ) : null}
      </div>

      <section aria-labelledby="related" className="page-width mt-12">
        <h2 id="related" className="text-2xl">
          Related products
        </h2>
        {related.status === 'unavailable' ? (
          <div className="mt-4">
            <ErrorState
              heading="h3"
              title="Related products could not be loaded"
              reference={related.reference}
            >
              <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
            </ErrorState>
          </div>
        ) : relatedItems.length > 0 ? (
          <>
            <p className="mt-2 max-w-prose text-ink-muted">
              Other products of {category.name}, those whose specifications are most like this one’s
              first.
            </p>
            <div className="mt-4">
              <ProductGrid products={relatedItems} heading="h3" comparison={comparison} />
            </div>
          </>
        ) : (
          <p className="mt-2 max-w-prose text-ink-muted">
            This is the only product of {category.name} at present.
          </p>
        )}
        <p className="mt-6">
          <ButtonLink to={carryComparison(`/c/${category.slug}`, comparison)} variant="secondary">
            More in {category.name}
          </ButtonLink>
        </p>
      </section>
    </>
  );
}
