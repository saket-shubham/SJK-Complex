import {
  cartSchema,
  WISHLIST_NOT_SOLD_TEXT,
  WISHLIST_SIZE_NOT_SOLD_TEXT,
  type WishlistItem,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { RefusedAlert } from '~/components/account/lists';
import { ProductCard } from '~/components/catalogue/product-card';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, EmptyState, ErrorState } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { cartLineRefFormSchema } from '~/lib/form-schemas';
import type { FormFailure } from '~/lib/form-state';
import { formatMoney, formatPack, formatPerPack, keepUnitsTogether } from '~/lib/format';
import { checkForm, failure, readForm, refused, rejected } from '~/lib/forms.server';
import { wishlistMoveFormSchema } from '~/lib/saved-forms';
import { getWishlist, removeFromWishlist } from '~/lib/saved.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/account-wishlist';

const TITLE = 'Wishlist';
const PATH = '/account/wishlist';

const NOTICES: Record<string, { text: string; cart: boolean }> = {
  removed: { text: 'Removed from your wish list.', cart: false },
  moved: { text: 'Moved to your cart.', cart: true },
  copied: {
    text: 'Added to your cart. It is still on your wish list, because it could not be removed just now.',
    cart: true,
  },
};

/** A size the cart refuses may have been taken off sale: the list is read again. */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const wishlist = await getWishlist(server);
  return data(
    {
      csrfToken,
      wishlist,
      notice: NOTICES[new URL(request.url).searchParams.get('notice') ?? ''] ?? null,
    },
    { status: wishlist.status === 'ok' ? 200 : 503 },
  );
}

/**
 * Removing an entry, and moving one to the cart. Moving is the cart's own "add a line" and,
 * only when that was accepted, the removal. The form sends a size and a number of packs; the
 * cart decides whether they can be had, and at what price.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);

  if (form.intent === 'remove') {
    const checked = checkForm(cartLineRefFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const problem = await removeFromWishlist(server, form, checked.data.id);
    if (problem !== undefined) return refused(server, form, problem);
    return goTo(`${PATH}?notice=removed`);
  }

  if (form.intent === 'move') {
    const checked = checkForm(wishlistMoveFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const { id, sku, quantity } = checked.data;
    const added = await apiSend(server, {
      method: 'POST',
      path: '/cart/items',
      body: { sku, quantity },
      csrfToken: form.csrfToken,
      schema: cartSchema,
    });
    if (added.status !== 'ok') return refused(server, form, added);
    const problem = await removeFromWishlist(server, form, id);
    return goTo(`${PATH}?notice=${problem === undefined ? 'moved' : 'copied'}`);
  }

  return rejected(failure(form, { message: 'This form was not recognised. Nothing was changed.' }));
}

/** The size "Move to cart" would add, or why there is none to add. */
function SizeLine({ item }: { item: WishlistItem }) {
  const { product, size } = item;
  if (product === null) return null;
  if (item.sizeNoLongerSold) return <p>{WISHLIST_SIZE_NOT_SOLD_TEXT}</p>;
  if (size === null) return <p>Choose a size or pack on the product’s page to buy it.</p>;
  if (product.variantCount === 1 && size.saleMode === 'buy') return null;
  const pack = formatPack(size.pack);
  return (
    <p>
      {/* A size that is named after its pack is not said twice. */}
      {size.name !== null && size.name !== pack ? `${keepUnitsTogether(size.name)}, ` : ''}
      {pack}, code <span className="font-mono wrap-anywhere">{size.sku}</span>:{' '}
      {size.saleMode === 'quote_only'
        ? 'sold on quotation only.'
        : `${formatMoney(size.price)} ${formatPerPack(size.pack)}${product.demo ? ', demo price' : ''}.`}
    </p>
  );
}

function SavedItem({
  item,
  csrfToken,
  failed,
}: {
  item: WishlistItem;
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  const { product, size } = item;
  const name = product?.sku ?? 'the product that is no longer sold';
  const remove = (
    <ActionButton csrfToken={csrfToken} intent="remove" fields={{ id: item.id }}>
      Remove<span className="sr-only"> {name} from your wish list</span>
    </ActionButton>
  );

  if (product === null) {
    return (
      <li
        className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4 sm:col-span-full"
        data-testid="wishlist-gone"
      >
        <p>{WISHLIST_NOT_SOLD_TEXT}</p>
        {remove}
        {failed !== undefined ? <RefusedAlert failed={failed} /> : null}
      </li>
    );
  }

  const chosen = item.savedSku !== null && !item.sizeNoLongerSold ? item.savedSku : null;
  return (
    <li
      className="grid grid-rows-[1fr_auto] gap-3"
      data-testid="wishlist-item"
      data-slug={product.slug}
    >
      <ProductCard product={product} heading="h2" />
      <div className="space-y-3 text-sm">
        <SizeLine item={item} />
        {failed !== undefined ? <RefusedAlert failed={failed} /> : null}
        <div className="flex flex-wrap items-center gap-3">
          {size !== null && size.saleMode === 'buy' ? (
            <ActionButton
              csrfToken={csrfToken}
              intent="move"
              variant="primary"
              fields={{ id: item.id, sku: size.sku, quantity: String(size.minQuantity) }}
            >
              Move to cart<span className="sr-only">: {size.sku}</span>
            </ActionButton>
          ) : (
            <Link
              to={
                chosen === null
                  ? `/p/${product.slug}`
                  : `/p/${product.slug}?variant=${encodeURIComponent(chosen)}`
              }
              className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
            >
              {size === null ? 'Choose a size' : 'See the product'}
              <span className="sr-only">: {product.sku}</span>
            </Link>
          )}
          {remove}
        </div>
        {size !== null && size.saleMode === 'buy' && size.minQuantity > 1 ? (
          <p className="text-ink-muted">
            Moves {size.minQuantity} packs, the fewest this size is sold in.
          </p>
        ) : null}
      </div>
    </li>
  );
}

/**
 * The products the buyer saved, newest first, each with the price it has now. A product that
 * is no longer sold is one plain line: the store says nothing more about it. Nothing about
 * stock is said here; the cart checks when a product is moved to it.
 */
export default function AccountWishlist({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, wishlist, notice } = loaderData;
  const items = wishlist.status === 'ok' ? wishlist.data.items : [];
  // A refusal belongs beside the entry it is about; one about no entry shown is at the top.
  const failedItem = items.find((item) => item.id === actionData?.values.id);

  return (
    <>
      <PageHeader variant="plain" trail={[ACCOUNT_ROOT, { label: TITLE }]} title={TITLE}>
        <p>Products you saved to look at again, with the prices they have now.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {actionData !== undefined ? (
          failedItem === undefined ? (
            <RefusedAlert failed={actionData} />
          ) : null
        ) : notice !== null ? (
          <Alert tone="success" role="status" title={notice.text}>
            {notice.cart ? (
              <Link to="/cart" className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
                Go to your cart
              </Link>
            ) : undefined}
          </Alert>
        ) : null}

        {wishlist.status !== 'ok' ? (
          <ErrorState
            title="Your wish list could not be loaded"
            reference={wishlist.status === 'unavailable' ? wishlist.reference : undefined}
          >
            <p>Nothing on it has been lost. Try loading the page again in a moment.</p>
          </ErrorState>
        ) : items.length === 0 ? (
          <EmptyState
            title="Nothing saved yet"
            icon="document"
            actions={<ButtonLink to="/categories">Browse the store</ButtonLink>}
          >
            <p>Use “Save to wish list” on a product’s page and it will be listed here.</p>
          </EmptyState>
        ) : (
          <>
            <p className="text-ink-muted">
              {items.length} of at most {wishlist.data.limit} products. Moving one to your cart
              orders nothing and charges nothing.
            </p>
            <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((item) => (
                <SavedItem
                  key={item.id}
                  item={item}
                  csrfToken={csrfToken}
                  failed={failedItem?.id === item.id ? actionData : undefined}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
