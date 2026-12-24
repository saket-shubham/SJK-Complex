import {
  IDEMPOTENCY_HEADER,
  addressListResponseSchema,
  checkoutSchema,
  orderSchema,
  type Address,
  type BasketDeliveryOption,
  type Checkout,
} from '@app/contracts';
import { data, Link } from 'react-router';
import type { ReactNode } from 'react';
import { AddressBlock } from '~/components/account/address-form';
import { methodLine, OrderLines, Totals } from '~/components/checkout/order-parts';
import { BuyingForNote } from '~/components/quotes/business-parts';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Checkbox, Select } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { getCheckout } from '~/lib/cart.server';
import {
  checkoutBillToFormSchema,
  checkoutChoicesFormSchema,
  placeOrderFormSchema,
  placeOrderTermsFormSchema,
} from '~/lib/form-schemas';
import { failureFor, type FormFailure } from '~/lib/form-state';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import {
  checkForm,
  failure,
  readForm,
  refused,
  rejected,
  type SubmittedForm,
} from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/checkout';

const TITLE = 'Checkout';
const TRAIL = [{ label: 'Cart', to: '/cart' }, { label: TITLE }];

/** Where the address pages come back to when they were opened from here. */
const ADD_ADDRESS = '/account/addresses/new?next=%2Fcheckout';

const NOTICES: Record<string, string> = {
  updated: 'Your choices have been kept. The order below is worked out again.',
  'address-added': 'The address has been added.',
};

/** What the page says for each way the server declines to place the order. */
const PLACE_MESSAGES: Record<string, string> = {
  CHECKOUT_CHANGED:
    'Something about this order changed after it was shown to you: a price, the stock, the address or the delivery charge. Nothing was ordered. The order below is as it is now. Check it, and place it again if you agree.',
  CHECKOUT_NOT_READY:
    'This order cannot be placed as it stands. Nothing was ordered. What stands in the way is listed below.',
  INSUFFICIENT_STOCK:
    'The store could not set aside everything in this order: another order took some of it a moment ago. Nothing was ordered. Lower the quantity in your cart and try again.',
};

/**
 * A refusal here says that the order is not what the page shows any more, so the page is read
 * again: the buyer sees the order as it is now beside the reason, with a new form to agree to.
 */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description:
      'Choose where your order goes and how it is sent, check the total the store has worked out, and place the order.',
    indexable: false,
  });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const [checkout, addresses] = await Promise.all([
    getCheckout(server),
    apiGet(server, '/me/addresses', addressListResponseSchema),
  ]);
  const complete = checkout.status === 'ok' && addresses.status === 'ok';
  return data(
    {
      csrfToken,
      checkout,
      addresses,
      // The name of the next attempt to place this order. The form carries it, so pressing
      // the button twice sends the same attempt twice, and the server places one order.
      attempt: crypto.randomUUID(),
      notice: NOTICES[new URL(request.url).searchParams.get('notice') ?? ''] ?? null,
    },
    { status: complete ? 200 : 503 },
  );
}

/**
 * Two forms. "Update" keeps the buyer's choices with their cart. "Place order" sends back
 * the hash that names the order the page showed, with the attempt's key; it sends no
 * amount, and the server places the order only if it is still that order.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);

  if (form.intent === 'choose') {
    const checked = checkForm(checkoutChoicesFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const { shipTo, billTo, method } = checked.data;
    const result = await apiSend(server, {
      method: 'PUT',
      path: '/checkout',
      body: {
        shipToAddressId: shipTo,
        // The delivery address chosen for the bill as well means "the same", which is kept
        // as no choice: the bill then follows the delivery address if that changes.
        billToAddressId: billTo === shipTo ? null : billTo,
        deliveryMethodCode: method,
      },
      csrfToken: form.csrfToken,
      schema: checkoutSchema,
    });
    if (result.status !== 'ok') {
      return refused(server, form, result, {
        rename: {
          deliveryMethodCode: 'method',
          shipToAddressId: 'shipTo',
          billToAddressId: 'billTo',
        },
      });
    }
    return goTo('/checkout?notice=updated');
  }

  if (form.intent === 'place') {
    const checked = checkForm(placeOrderFormSchema, form);
    if (!checked.ok) {
      // The hidden fields are the page's own. If one is wrong the page is out of date.
      const { terms } = checked.failure.fields;
      return rejected(
        terms !== undefined
          ? { ...checked.failure, fields: { terms } }
          : failure(UNTICKED(form), {
              message:
                'This page was out of date. Nothing was ordered. Check the order and place it again.',
            }),
      );
    }
    const result = await apiSend(server, {
      method: 'POST',
      path: '/orders',
      body: { pricingHash: checked.data.pricingHash, termsAccepted: true },
      csrfToken: form.csrfToken,
      headers: { [IDEMPOTENCY_HEADER]: checked.data.attempt },
      schema: orderSchema,
    });
    if (result.status !== 'ok') {
      // The buyer agreed to an order that is not the one on the page now. The tick box
      // comes back empty, so that agreeing to the new one is something they do.
      const unticked = UNTICKED(form);
      const code = result.status === 'refused' ? result.problem.code : undefined;
      const own = code === undefined ? undefined : PLACE_MESSAGES[code];
      if (result.status === 'refused' && own !== undefined) {
        // What stands in the way is on the page that comes back; the message says to look.
        return data(failure(unticked, { message: own, code }), { status: result.problem.status });
      }
      return refused(server, unticked, result, {
        rename: { termsAccepted: 'terms', pricingHash: '', [IDEMPOTENCY_HEADER]: '' },
      });
    }
    return goTo(`/checkout/order/${result.data.id}?notice=placed`);
  }

  return rejected(failure(form, { message: 'This form was not recognised. Nothing was changed.' }));
}

/** The form as sent, without what was ticked or typed: nothing of it is shown again. */
const UNTICKED = (form: SubmittedForm): SubmittedForm => ({ ...form, fields: {} });

function addressLine(address: Address): string {
  const label = address.label === null ? '' : `${address.label}: `;
  return `${label}${address.fullName}, ${address.line1}, ${address.city} ${address.pinCode}`;
}

/** One choice in a list of which exactly one is taken. The whole row is the target. */
function RadioRow({
  name,
  value,
  checked,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-sm border border-border-strong bg-surface p-3 has-checked:border-2 has-checked:border-ink">
      <input
        type="radio"
        name={name}
        value={value}
        defaultChecked={checked}
        className="mt-1 size-5 shrink-0 accent-ink"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

function ChoicesForm({
  checkout,
  addresses,
  csrfToken,
  failed,
}: {
  checkout: Checkout;
  addresses: readonly Address[];
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  // The browser checks the list it knows; the two groups of choices are checked by the
  // server, which also knows whether the address and the method are still there to choose.
  const kit = useFormKit(checkoutBillToFormSchema, {
    failure: failed,
    values: { billTo: checkout.billToAddressId ?? '' },
  });
  const methods = checkout.delivery?.methods ?? [];
  const selectable = methods.filter((method) => method.selectable);
  const others = methods.filter((method) => !method.selectable);
  const shipToError = failed?.fields.shipTo;
  const methodError = failed?.fields.method;

  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      intent="choose"
      labels={{ shipTo: 'Deliver to', billTo: 'Send the bill to', method: 'Delivery method' }}
    >
      <fieldset id={`${kit.id}-shipTo`}>
        <legend className="font-semibold">Deliver to</legend>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          {addresses.map((address) => (
            <RadioRow
              key={address.id}
              name="shipTo"
              value={address.id}
              checked={address.id === checkout.shipToAddressId}
            >
              {address.label !== null ? (
                <span className="block text-sm text-ink-muted">{address.label}</span>
              ) : null}
              <AddressBlock address={address} />
            </RadioRow>
          ))}
        </div>
        {shipToError !== undefined ? (
          <p className="mt-2 text-sm font-semibold text-danger">{shipToError}</p>
        ) : null}
        <p className="mt-3">
          <Link to={ADD_ADDRESS} className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
            Add another address
          </Link>
        </p>
      </fieldset>

      <div className="max-w-md">
        <Select label="Send the bill to" optional {...kit.field('billTo')}>
          <option value="">The delivery address</option>
          {addresses.map((address) => (
            <option key={address.id} value={address.id}>
              {addressLine(address)}
            </option>
          ))}
        </Select>
      </div>

      <fieldset id={`${kit.id}-method`}>
        <legend className="font-semibold">Delivery method</legend>
        {checkout.delivery === null ? (
          <p className="mt-2 text-ink-muted">
            Choose the address to deliver to and press “Update”: the methods for that address are
            then listed here.
          </p>
        ) : !checkout.delivery.serviceable ? (
          <p className="mt-2 text-ink-muted">
            The store does not deliver to PIN code {checkout.delivery.pincode}, so there is no
            method to choose.
          </p>
        ) : methods.length === 0 ? (
          <p className="mt-2 text-ink-muted">
            The store has set no delivery charge for PIN code {checkout.delivery.pincode} yet, so
            there is no method to choose.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-muted">
              To PIN code {checkout.delivery.pincode}, for this whole order.
              {checkout.delivery.demo ? ' The store’s list of PIN codes is sample data.' : ''} The
              store states no delivery time: none has been agreed with a carrier.
            </p>
            <div className="mt-2 grid gap-3 md:grid-cols-2" data-testid="method-choices">
              {selectable.map((method) => (
                <RadioRow
                  key={method.code}
                  name="method"
                  value={method.code}
                  checked={method.code === checkout.deliveryMethodCode}
                >
                  <MethodText method={method} />
                </RadioRow>
              ))}
            </div>
            {others.length > 0 ? (
              <ul className="mt-3 space-y-2" data-testid="methods-not-offered">
                {others.map((method) => (
                  <li key={method.code} className="text-ink-muted">
                    <span className="font-semibold">{method.name}</span> cannot be used:{' '}
                    {methodLine(method)}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
        {methodError !== undefined ? (
          <p className="mt-2 text-sm font-semibold text-danger">{methodError}</p>
        ) : null}
      </fieldset>

      <FormActions>
        <SubmitButton variant="secondary">Update</SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

function MethodText({ method }: { method: BasketDeliveryOption }) {
  return (
    <>
      <span className="font-semibold">{method.name}</span>
      {method.demo ? (
        <span className="ml-2">
          <Badge tone="demo">Demo</Badge>
        </span>
      ) : null}
      <span className="block">{methodLine(method)}</span>
    </>
  );
}

function PlaceOrderForm({
  checkout,
  pricingHash,
  attempt,
  csrfToken,
  failed,
}: {
  checkout: Checkout;
  pricingHash: string;
  attempt: string;
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  const kit = useFormKit(placeOrderTermsFormSchema, { failure: failed });
  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      intent="place"
      labels={{ terms: 'Terms of sale' }}
    >
      <input type="hidden" name="pricingHash" value={pricingHash} readOnly />
      <input type="hidden" name="attempt" value={attempt} readOnly />
      <Checkbox
        label="I have read the terms of sale and the returns policy, and I accept them"
        {...kit.check('terms')}
      />
      <p className="text-sm">
        <Link to="/policy/terms" className={TEXT_LINK}>
          Terms of sale
        </Link>{' '}
        ·{' '}
        <Link to="/policy/returns" className={TEXT_LINK}>
          Returns policy
        </Link>
      </p>
      <Alert tone="info" title="No payment is taken at this step">
        <p>
          Placing the order sets its goods aside and gives you an order reference. The order’s page,
          which comes next, says how to pay for it. It waits {checkout.paymentWindowMinutes} minutes
          for payment; after that it lapses and the goods are released. On this build payments are
          simulated: no money moves, and nothing is delivered.
        </p>
      </Alert>
      <FormActions>
        <SubmitButton>Place order</SubmitButton>
        <ButtonLink to="/cart" variant="secondary">
          Back to the cart
        </ButtonLink>
      </FormActions>
    </ValidatedForm>
  );
}

/**
 * Checkout.
 *
 * The page shows the order exactly as the server would place it now: the lines at today's
 * prices, the delivery charge for the chosen address and method, and the total. The buyer
 * agrees to that order by sending back the hash that names it. If anything changed in
 * between, the server places nothing and the page comes back with the order as it now is
 * and a message that says so; the tick box is empty again, so that agreeing to the changed
 * order is something the buyer does, not something left over.
 *
 * The browser sends choices and never an amount. No payment is taken here: the order is
 * placed waiting for payment, and is paid for from its own page.
 */
export default function CheckoutPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, checkout, addresses, attempt, notice } = loaderData;
  const header = (
    <PageHeader trail={TRAIL} title={TITLE}>
      <p>Where the order goes, how it is sent and what it comes to, before you place it.</p>
    </PageHeader>
  );

  if (checkout.status !== 'ok' || addresses.status !== 'ok') {
    const failedPart = checkout.status !== 'ok' ? checkout : addresses;
    return (
      <>
        {header}
        <div className="page-width mt-8">
          <ErrorState
            title="The checkout could not be loaded"
            reference={failedPart.status === 'unavailable' ? failedPart.reference : undefined}
            actions={
              <ButtonLink to="/cart" variant="secondary">
                Back to the cart
              </ButtonLink>
            }
          >
            <p>Nothing was ordered and your cart is as it was. Try again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const order = checkout.data;
  const { openOrder, issues, pricingHash } = order;
  const placeFailure = failureFor(actionData, 'place');
  const chooseFailure = failureFor(actionData, 'choose');
  const otherFailure =
    actionData !== undefined && placeFailure === undefined && chooseFailure === undefined
      ? actionData
      : undefined;
  const canPlace = issues.length === 0 && pricingHash !== null;
  // "An order is already waiting" has a notice of its own; the cart's lines have theirs.
  const listed = issues.filter((issue) => issue.code !== 'ORDER_OPEN');
  const method = order.delivery?.methods.find((entry) => entry.code === order.deliveryMethodCode);

  return (
    <>
      {header}
      <div className="page-width mt-8 space-y-6">
        {otherFailure !== undefined ? (
          <Alert tone="danger" role="alert" title={otherFailure.message ?? 'That did not work'} />
        ) : notice !== null && actionData === undefined ? (
          <Alert tone="success" role="status" title={notice} />
        ) : null}

        {openOrder !== null ? (
          <Alert tone="info" title={`Order ${openOrder.orderNumber} is waiting for payment`}>
            <p>
              It holds its goods until {formatDateTimeIST(openOrder.expiresAt)}. Another order
              cannot be placed until it is paid for, cancelled or its time is up.{' '}
              <Link to={`/checkout/order/${openOrder.id}`} className={TEXT_LINK}>
                See the order
              </Link>
            </p>
          </Alert>
        ) : null}

        {order.lines.length > 0 ? (
          <BuyingForNote buyingAs={order.buyingAs} place="checkout" />
        ) : null}

        {order.lines.length === 0 ? (
          <Alert tone="warning" title="Your cart is empty">
            <p>
              There is nothing to order.{' '}
              <Link to="/categories" className={TEXT_LINK}>
                Browse categories
              </Link>
            </p>
          </Alert>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="space-y-6">
              <Section
                title="Delivery"
                description="Your choices are kept with your cart, so you can leave and come back."
              >
                {addresses.data.items.length === 0 ? (
                  <>
                    <p>You have no saved address yet. Add one to go on.</p>
                    <p className="mt-3">
                      <ButtonLink to={ADD_ADDRESS}>Add an address</ButtonLink>
                    </p>
                  </>
                ) : (
                  <ChoicesForm
                    // What is kept decides the fields: after "Update" the form shows it.
                    key={`${order.shipToAddressId ?? ''}:${order.billToAddressId ?? ''}:${order.deliveryMethodCode ?? ''}:${order.delivery?.pincode ?? ''}`}
                    checkout={order}
                    addresses={addresses.data.items}
                    csrfToken={csrfToken}
                    failed={chooseFailure}
                  />
                )}
              </Section>

              <Section
                title="What you are ordering"
                aside={
                  <Link to="/cart" className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
                    Change the cart
                  </Link>
                }
              >
                {order.lines.some((line) => line.priceWas !== null) ? (
                  <div className="mb-3">
                    <Alert tone="info" title="A price has changed since you were last shown it">
                      <ul className="list-disc pl-5">
                        {order.lines
                          .filter((line) => line.priceWas !== null && line.unitPrice !== null)
                          .map((line) => (
                            <li key={line.id}>
                              <span className="font-mono">{line.sku}</span>: one pack was{' '}
                              {line.priceWas === null ? '' : formatMoney(line.priceWas)} and is{' '}
                              {line.unitPrice === null ? '' : formatMoney(line.unitPrice)} now.
                            </li>
                          ))}
                      </ul>
                      <p className="mt-1">The order below is at the prices now.</p>
                    </Alert>
                  </div>
                ) : null}
                <OrderLines lines={order.lines} />
              </Section>
            </div>

            <div className="space-y-6 self-start">
              <Section title="Order total">
                {order.lines.some((line) => line.issue !== null) ? (
                  // The server adds up only what can be ordered. With a line that cannot be,
                  // that sum is not the total of what is listed, so it is not shown as one.
                  <p data-testid="total-withheld">
                    No total is shown yet: a line of your cart cannot be ordered as it stands.{' '}
                    <Link to="/cart" className={TEXT_LINK}>
                      Put it right in the cart
                    </Link>
                    , and the total will be worked out again.
                  </p>
                ) : (
                  <Totals
                    subtotal={order.totals.subtotal}
                    delivery={order.totals.delivery}
                    total={order.totals.total}
                    method={method?.name}
                  />
                )}
                {order.billTo !== null && order.billToAddressId !== null ? (
                  <div className="mt-4 border-t border-border pt-3 text-sm">
                    <p className="text-ink-muted">Billed to</p>
                    <AddressBlock address={order.billTo} />
                  </div>
                ) : null}
              </Section>

              <Section title="Place the order">
                {/* With the form on the page, the form says it; without, it is said here. */}
                {placeFailure !== undefined && !canPlace ? (
                  <div className="mb-4" data-testid="place-refused">
                    <Alert tone="danger" role="alert" title="The order was not placed">
                      <p>{placeFailure.message ?? 'Nothing was ordered.'}</p>
                      {placeFailure.reference !== undefined ? (
                        <p className="mt-2 text-sm">
                          Reference:{' '}
                          <span className="font-mono wrap-anywhere">{placeFailure.reference}</span>
                        </p>
                      ) : null}
                    </Alert>
                  </div>
                ) : null}
                {listed.length > 0 ? (
                  <Alert tone="warning" title="This order cannot be placed yet" role="status">
                    <ul className="list-disc space-y-1 pl-5" data-testid="checkout-issues">
                      {listed.map((issue) => (
                        <li key={issue.code}>
                          {issue.message}
                          {issue.code === 'CART_LINE' ? (
                            <>
                              {' '}
                              <Link to="/cart" className={TEXT_LINK}>
                                Go to the cart
                              </Link>
                            </>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </Alert>
                ) : pricingHash === null ? (
                  <p className="text-ink-muted">
                    An order of yours is already waiting for payment.
                  </p>
                ) : (
                  <PlaceOrderForm
                    // A changed order is a new form: its tick box starts empty.
                    key={pricingHash}
                    checkout={order}
                    pricingHash={pricingHash}
                    attempt={attempt}
                    csrfToken={csrfToken}
                    failed={placeFailure}
                  />
                )}
              </Section>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
