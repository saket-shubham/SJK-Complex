import {
  CART_LINE_ISSUE_TEXT,
  MAX_LINE_QUANTITY,
  cartMergeResponseSchema,
  cartSchema,
  pincodeSchema,
  quantityRuleText,
  type BasketDelivery,
  type Cart,
  type CartLine,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import {
  BasketMethods,
  LineIdentity,
  packsText,
  unitPriceText,
} from '~/components/checkout/order-parts';
import { BuyingForNote, QuoteFromCart } from '~/components/quotes/business-parts';
import { Button, ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, EmptyState, ErrorState } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { ActionButton, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { getCart, getCartDelivery } from '~/lib/cart.server';
import {
  cartLineFormSchema,
  cartLineRefFormSchema,
  cartQuantityFormSchema,
} from '~/lib/form-schemas';
import type { FormFailure } from '~/lib/form-state';
import { formatDateTimeIST, formatMoney, keepUnitsTogether } from '~/lib/format';
import { checkForm, failure, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { getSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { KEEP_FOCUS, rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/cart';

const TITLE = 'Cart';

const NOTICES: Record<string, string> = {
  added: 'Added to your cart.',
  updated: 'The quantity has been changed.',
  removed: 'The line has been removed.',
  merged: 'The items you chose before signing in are now in your cart.',
  'prices-seen': 'The prices shown are the prices now.',
};

/** A quantity the store refuses may mean the stock has changed: the cart is read again. */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description:
      'The sizes you have chosen, at the store’s prices now. Change a quantity, remove a line, or see what delivery to a PIN code costs.',
    indexable: false,
  });
}

type Estimate =
  | { state: 'none' }
  | { state: 'invalid'; typed: string }
  | { state: 'unavailable'; typed: string; reference: string | undefined }
  | { state: 'answer'; typed: string; answer: BasketDelivery };

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const query = new URL(request.url).searchParams;
  // The session is asked for the token the page's forms carry, signed in or not.
  const [session, cart] = await Promise.all([getSession(server), getCart(server)]);

  const typed = (query.get('pin') ?? '').trim().slice(0, 12);
  let estimate: Estimate = { state: 'none' };
  if (typed !== '') {
    if (!pincodeSchema.safeParse(typed).success) {
      estimate = { state: 'invalid', typed };
    } else {
      const answer = await getCartDelivery(server, typed);
      estimate =
        answer.status === 'ok'
          ? { state: 'answer', typed, answer: answer.data }
          : {
              state: 'unavailable',
              typed,
              reference: answer.status === 'unavailable' ? answer.reference : undefined,
            };
    }
  }

  const complete =
    session.status === 'ok' && cart.status === 'ok' && estimate.state !== 'unavailable';
  return data(
    {
      csrfToken: session.status === 'ok' ? session.data.csrfToken : null,
      signedIn: session.status === 'ok' && session.data.user !== null,
      cart,
      estimate,
      notice: NOTICES[query.get('notice') ?? ''] ?? null,
    },
    { status: complete ? 200 : 503 },
  );
}

/**
 * The changes a cart page makes: a line's quantity, removing a line, saying that a changed
 * price was seen, and adding the cart from before signing in. Each sends a line's reference
 * and at most a quantity. The API finds a line only in the caller's own cart.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);

  if (form.intent === 'update') {
    const checked = checkForm(cartLineFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const result = await apiSend(server, {
      method: 'PATCH',
      path: `/cart/items/${checked.data.id}`,
      body: { quantity: checked.data.quantity },
      csrfToken: form.csrfToken,
      schema: cartSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return goTo('/cart?notice=updated');
  }

  if (form.intent === 'remove') {
    const checked = checkForm(cartLineRefFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const result = await apiSend(server, {
      method: 'DELETE',
      path: `/cart/items/${checked.data.id}`,
      csrfToken: form.csrfToken,
      schema: cartSchema,
    });
    // A line that is already gone was removed: sending "Remove" twice is not an error.
    if (result.status === 'refused' && result.problem.code === 'NOT_FOUND') {
      return goTo('/cart?notice=removed');
    }
    if (result.status !== 'ok') return refused(server, form, result);
    return goTo('/cart?notice=removed');
  }

  if (form.intent === 'prices-seen') {
    const result = await apiSend(server, {
      method: 'POST',
      path: '/cart/prices-seen',
      csrfToken: form.csrfToken,
      schema: cartSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return goTo('/cart?notice=prices-seen');
  }

  if (form.intent === 'merge') {
    const result = await apiSend(server, {
      method: 'POST',
      path: '/cart/merge',
      csrfToken: form.csrfToken,
      schema: cartMergeResponseSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return goTo('/cart?notice=merged');
  }

  return rejected(failure(form, { message: 'This form was not recognised. Nothing was changed.' }));
}

/** The quantity box of one line. The rule beside it is the size's own, as the API sent it. */
function QuantityForm({
  line,
  csrfToken,
  failed,
}: {
  line: CartLine;
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  const kit = useFormKit(cartQuantityFormSchema, {
    failure: failed,
    values: { quantity: String(line.quantity) },
  });
  const rule =
    line.minQuantity !== null && line.quantityStep !== null
      ? { minQuantity: line.minQuantity, quantityStep: line.quantityStep }
      : null;

  return (
    <ValidatedForm kit={kit} csrfToken={csrfToken} intent="update" labels={{ quantity: 'Packs' }}>
      <input type="hidden" name="id" value={line.id} readOnly />
      <div className="max-w-xs">
        <TextInput
          label="Packs"
          hint={rule === null ? undefined : `${quantityRuleText(rule)}.`}
          type="number"
          inputMode="numeric"
          min={rule?.minQuantity ?? 1}
          max={MAX_LINE_QUANTITY}
          step={rule?.quantityStep ?? 1}
          {...kit.field('quantity')}
        />
      </div>
      <SubmitButton variant="secondary">
        Update<span className="sr-only"> the quantity of {line.sku}</span>
      </SubmitButton>
    </ValidatedForm>
  );
}

function LineCard({
  line,
  csrfToken,
  failed,
}: {
  line: CartLine;
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  const sold = line.issue !== 'NO_LONGER_SOLD';
  const price = unitPriceText(line);

  return (
    <li
      className="rounded-lg border border-border bg-surface p-4 sm:p-5"
      data-testid="cart-line"
      data-sku={line.sku}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <LineIdentity
          line={line}
          title={
            sold ? (
              <Link to={`/p/${line.slug}`} className={TEXT_LINK}>
                {keepUnitsTogether(line.title)}
              </Link>
            ) : undefined
          }
        />
        <div className="text-right max-sm:w-full max-sm:text-left">
          {price !== null ? <p data-testid="line-price">{price}</p> : null}
          {line.quantityPrice ? (
            <p className="text-sm text-ink-muted">The price for this quantity.</p>
          ) : null}
          {line.lineTotal !== null && line.issue === null ? (
            <p className="mt-1 font-heading text-xl font-semibold" data-testid="line-total">
              {formatMoney(line.lineTotal)}
            </p>
          ) : null}
        </div>
      </div>

      {line.issue !== null ? (
        <div className="mt-3">
          <Alert tone="warning" title="This line cannot be ordered as it stands" role="status">
            <p>{CART_LINE_ISSUE_TEXT[line.issue]}</p>
          </Alert>
        </div>
      ) : null}
      {line.priceWas !== null && line.unitPrice !== null ? (
        <div className="mt-3">
          <Alert tone="info" title="The price of this line has changed" role="status">
            <p>
              One pack was {formatMoney(line.priceWas)} when you were last shown it and is{' '}
              {formatMoney(line.unitPrice)} now. The line is charged at the price now.
            </p>
          </Alert>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        {sold ? (
          <QuantityForm line={line} csrfToken={csrfToken} failed={failed} />
        ) : (
          <p>{packsText(line.quantity)}</p>
        )}
        <ActionButton csrfToken={csrfToken} intent="remove" fields={{ id: line.id }}>
          Remove<span className="sr-only"> {line.sku} from the cart</span>
        </ActionButton>
      </div>
    </li>
  );
}

function DeliveryEstimate({ estimate }: { estimate: Estimate }) {
  const pin = estimate.state === 'none' ? undefined : estimate.typed;
  return (
    <section aria-labelledby="cart-delivery" className="mt-8">
      <h2 id="cart-delivery" className="text-2xl">
        Delivery to your PIN code
      </h2>
      <Form
        method="get"
        action="/cart"
        preventScrollReset
        state={KEEP_FOCUS}
        className="mt-3 flex max-w-md items-end gap-2"
      >
        <div className="min-w-0 flex-1">
          <TextInput
            key={pin ?? ''}
            label="PIN code"
            name="pin"
            hint="Six digits, to see what delivering this cart there would cost."
            inputMode="numeric"
            pattern="[1-9][0-9]{5}"
            title="A six-digit PIN code"
            maxLength={6}
            autoComplete="postal-code"
            defaultValue={pin ?? ''}
            error={
              estimate.state === 'invalid'
                ? 'Enter a six-digit PIN code, such as 560001.'
                : undefined
            }
          />
        </div>
        <Button type="submit" variant="secondary">
          Check
        </Button>
      </Form>
      <div className="mt-4 max-w-prose" data-testid="cart-delivery-answer">
        {estimate.state === 'answer' && estimate.answer.serviceable ? (
          <Alert tone="success" title={`We deliver to ${estimate.answer.pincode}`} role="status">
            {estimate.answer.area !== null ? (
              <p>
                {estimate.answer.area.city}, {estimate.answer.area.state}.
              </p>
            ) : null}
            {estimate.answer.demo ? (
              <p className="mt-1">
                <Badge tone="demo">Demo</Badge> The list of PIN codes is sample data until the store
                decides where it delivers.
              </p>
            ) : null}
            {estimate.answer.methods.length === 0 ? (
              <p className="mt-1">
                No delivery charge is set for this area yet, so none is shown and an order cannot be
                placed to it.
              </p>
            ) : (
              <>
                <p className="mt-2">
                  For the lines of this cart that can be ordered, together
                  {estimate.answer.methods.some((method) => method.demo)
                    ? '. Methods and charges marked Demo are sample data'
                    : ''}
                  :
                </p>
                <BasketMethods methods={estimate.answer.methods} />
              </>
            )}
            <p className="mt-2">
              The store states no delivery time: none has been agreed with a carrier.
            </p>
          </Alert>
        ) : estimate.state === 'answer' ? (
          <Alert
            tone="warning"
            title={`We do not deliver to ${estimate.answer.pincode} yet`}
            role="status"
          >
            <p>
              This PIN code is not on the store’s delivery list, so an order cannot be placed to it.
            </p>
          </Alert>
        ) : estimate.state === 'unavailable' ? (
          <Alert tone="warning" title="The delivery check is not available right now" role="status">
            <p>
              Try again in a moment.
              {estimate.reference !== undefined ? ` Reference: ${estimate.reference}.` : ''}
            </p>
          </Alert>
        ) : null}
      </div>
    </section>
  );
}

function Summary({ cart, signedIn }: { cart: Cart; signedIn: boolean }) {
  // The server adds up the lines that can be ordered. When one cannot, the figure says so.
  const leavesOut = cart.lines.some((line) => line.issue !== null);
  return (
    <section
      aria-labelledby="cart-summary"
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <h2 id="cart-summary" className="text-xl">
        Summary
      </h2>
      <dl className="mt-3">
        <div className="flex items-baseline justify-between gap-4">
          <dt>{leavesOut ? 'Goods that can be ordered' : 'Goods'}</dt>
          <dd className="font-heading text-2xl font-semibold" data-testid="cart-subtotal">
            {formatMoney(cart.subtotal)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-sm text-ink-muted">
        {leavesOut ? 'A line that cannot be ordered as it stands is not counted. ' : ''}
        Worked out by the store from the prices now. Delivery is added at checkout, for the address
        you choose. Tax is not shown.
      </p>
      <div className="mt-4">
        {cart.openOrder !== null ? (
          <p>
            You can check out again once order{' '}
            <span className="font-mono">{cart.openOrder.orderNumber}</span> is cancelled or its time
            is up.
          </p>
        ) : cart.canCheckOut ? (
          <>
            <ButtonLink to="/checkout">Go to checkout</ButtonLink>
            {!signedIn ? (
              <p className="mt-2 text-sm text-ink-muted">
                You will be asked to sign in or create an account first. Your cart comes with you.
              </p>
            ) : null}
          </>
        ) : (
          <p className="font-semibold">Put right the lines marked above to go on to checkout.</p>
        )}
      </div>
      <QuoteFromCart />
    </section>
  );
}

/**
 * The cart.
 *
 * Every price and the subtotal on this page were worked out by the server for this page:
 * the browser adds nothing up. A quantity is a form sent to the server, which checks it
 * against the size's minimum, step and stock and says what is wrong beside the box. The
 * page works without scripts.
 *
 * A line that can no longer be ordered as it stands says why, in words; the page never
 * says how many packs the store has. A price that changed since the visitor last saw it is
 * pointed out, with the old price beside the new.
 */
export default function CartPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, signedIn, cart, estimate, notice } = loaderData;
  const failed = actionData;
  const header = (
    <PageHeader trail={[{ label: TITLE }]} title={TITLE}>
      <p>What you mean to buy, at the prices now. Prices are for one pack.</p>
    </PageHeader>
  );

  if (cart.status !== 'ok' || csrfToken === null) {
    return (
      <>
        {header}
        <div className="page-width mt-8">
          <ErrorState
            title="Your cart could not be loaded"
            reference={cart.status === 'unavailable' ? cart.reference : undefined}
            actions={
              <ButtonLink to="/categories" variant="secondary">
                Browse categories
              </ButtonLink>
            }
          >
            <p>Nothing in it has been lost. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const { lines, openOrder, guestCartWaiting } = cart.data;
  // A refusal that names a line belongs beside that line; any other is shown at the top.
  const failedLine = failed?.intent === 'update' ? failed.values.id : undefined;
  const topFailure = failed !== undefined && failedLine === undefined ? failed : undefined;

  return (
    <>
      {header}
      <div className="page-width mt-8">
        <div className="space-y-4">
          {topFailure !== undefined ? (
            <Alert tone="danger" role="alert" title={topFailure.message ?? 'That did not work'} />
          ) : notice !== null && failed === undefined ? (
            <Alert tone="success" role="status" title={notice} />
          ) : null}

          {openOrder !== null ? (
            <Alert tone="info" title={`Order ${openOrder.orderNumber} is waiting for payment`}>
              <p>
                It was placed from this cart and holds its goods until{' '}
                {formatDateTimeIST(openOrder.expiresAt)}. It has not been paid for yet.{' '}
                <Link to={`/checkout/order/${openOrder.id}`} className={TEXT_LINK}>
                  See the order
                </Link>
              </p>
            </Alert>
          ) : null}

          {lines.length > 0 ? <BuyingForNote buyingAs={cart.data.buyingAs} place="cart" /> : null}

          {guestCartWaiting ? (
            <Alert tone="info" title="You chose some items before you signed in">
              <p>They are not in your account’s cart yet.</p>
              <div className="mt-3">
                <ActionButton csrfToken={csrfToken} intent="merge">
                  Add them to my cart
                </ActionButton>
              </div>
            </Alert>
          ) : null}
        </div>

        {lines.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              icon="cart"
              title="Your cart is empty"
              actions={<ButtonLink to="/categories">Browse categories</ButtonLink>}
            >
              <p>Add a product from its page and it will be listed here.</p>
            </EmptyState>
          </div>
        ) : (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div>
              <h2 className="sr-only">Lines</h2>
              {lines.some((line) => line.priceWas !== null) ? (
                <div className="mb-4">
                  <ActionButton csrfToken={csrfToken} intent="prices-seen">
                    I have seen the new prices
                  </ActionButton>
                </div>
              ) : null}
              <ul className="space-y-4">
                {lines.map((line) => (
                  <LineCard
                    // What is stored decides the fields: after a change the box shows it.
                    key={`${line.id}:${line.quantity}`}
                    line={line}
                    csrfToken={csrfToken}
                    failed={failedLine === line.id ? failed : undefined}
                  />
                ))}
              </ul>
              <DeliveryEstimate estimate={estimate} />
            </div>
            <div className="self-start">
              <Summary cart={cart.data} signedIn={signedIn} />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
