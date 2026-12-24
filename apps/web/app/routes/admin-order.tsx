import {
  ORDER_READ_ROLES,
  ORDER_STATUS_LABELS,
  ORDER_WRITE_ROLES,
  adminOrderSchema,
  type AdminOrder,
  type AdminPaymentAttempt,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { AddressBlock } from '~/components/account/address-form';
import { Outcome } from '~/components/admin/catalogue';
import {
  OrderHistory,
  OrderStatusPill,
  PaymentReviewNotice,
  PaymentsTable,
  Reference,
  RefundsTable,
  ReturnStatePill,
  ShipmentStatePill,
  canBeRefundedByStaff,
} from '~/components/admin/orders';
import { orderQuoteFacts } from '~/components/admin/quotes';
import { SupportNotes } from '~/components/admin/support-notes';
import { SimulatedHandOver, TrackingSection } from '~/components/admin/tracking';
import { OrderLines, Totals } from '~/components/checkout/order-parts';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Textarea, TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiSend } from '~/lib/api.server';
import { addSupportNote, getSupportNotes } from '~/lib/backoffice.server';
import { idOf } from '~/lib/catalogue-admin.server';
import { readNotesPage } from '~/lib/customer-lists';
import {
  cancelOrderFormSchema,
  refundPaymentFormSchema,
  refundPaymentSentFormSchema,
  shipOrderFormSchema,
} from '~/lib/form-schemas';
import { acceptedFor, failureFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { getAdminOrder, holdsOneOf } from '~/lib/orders-admin.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { handleShippingForm } from '~/lib/shipping.server';
import { serverContext } from '~/server-context';
import { ADD_NOTE } from '~/site/backoffice';
import { ADMIN_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/admin-order';

const LIST = { label: 'Orders', to: '/admin/orders' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Order | Back office', indexable: false });
}

// A refusal here usually means that the order has moved on since the page was opened: the
// page is read again, and shows the order as it stands beside the reason.
export const shouldRevalidate = rereadWhenRefused;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken, user } = await requireStaff(server, request, ...ORDER_READ_ROLES);
  const order = await getAdminOrder(server, params.id);
  if (order.status === 'not_found') notFound();
  const notesPage = readNotesPage(new URL(request.url).searchParams);
  const notes = await getSupportNotes(server, 'orders', params.id, notesPage);
  return data(
    {
      csrfToken,
      order,
      notes,
      // Whether to offer the controls at all. The action and the API check again.
      mayChange: holdsOneOf(user, ORDER_WRITE_ROLES),
    },
    { status: order.status === 'ok' && notes.status === 'ok' ? 200 : 503 },
  );
}

const DONE = {
  'start-packing': 'Packing has started. The order now has a shipment.',
  ship: 'The order has been handed to the carrier. Its goods have left the stock.',
  deliver: 'The order has been marked as delivered.',
  cancel:
    'The order has been cancelled. Its goods are back on sale, and what was paid for it is refunded in full.',
  refund: 'The refund has been asked of the payment provider.',
} as const;

/**
 * Whoever may read an order may write a note about it. Every other change needs a role that
 * may change orders; support staff, who may read the page, are refused here before the API is
 * asked, and the API refuses as well.
 * No form names an amount: a refund is what remains of the payment, as the server works out.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...ORDER_READ_ROLES);
  const id = idOf(params.id);
  const base = `/admin/orders/${id}`;
  const form = await readForm(request);
  if (form.intent === ADD_NOTE) return addSupportNote(server, form, 'orders', id);
  await requireStaff(server, request, ...ORDER_WRITE_ROLES);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'start-packing':
    case 'deliver': {
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/${form.intent}`,
        csrfToken,
        schema: adminOrderSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, DONE[form.intent]);
    }
    case 'ship': {
      const checked = checkForm(shipOrderFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/ship`,
        body: checked.data,
        csrfToken,
        schema: adminOrderSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, DONE.ship);
    }
    case 'cancel': {
      const checked = checkForm(cancelOrderFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/cancel`,
        body: checked.data,
        csrfToken,
        schema: adminOrderSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, DONE.cancel);
    }
    case 'refund': {
      const checked = checkForm(refundPaymentSentFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      // The payment is named by a hidden field, so it is looked up among this order's own:
      // this page refunds nothing it does not show.
      const order = await getAdminOrder(server, params.id);
      if (order.status === 'not_found') notFound();
      if (order.status !== 'ok') return refused(server, form, order);
      if (!order.data.payments.some((payment) => payment.id === checked.data.paymentId)) {
        return rejected(
          failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
        );
      }
      const result = await apiSend(server, {
        method: 'POST',
        path: `/admin/payments/${checked.data.paymentId}/refund`,
        body: { reason: checked.data.reason },
        csrfToken,
        schema: adminOrderSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, DONE.refund);
    }
    default:
      // The forms of the tracking section, or none that this page has.
      return (
        (await handleShippingForm(server, form, base)) ??
        rejected(failure(form, { message: 'This form was not recognised. Nothing was changed.' }))
      );
  }
}

interface PartProps {
  order: AdminOrder;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

/** A moment, or the words for "it has not come". */
function moment(at: string | null, missing: string) {
  return at === null ? (
    <span className="font-normal text-ink-muted">{missing}</span>
  ) : (
    formatDateTimeIST(at)
  );
}

function Standing({ order }: { order: AdminOrder }) {
  return (
    <Section
      title="Where it stands"
      aside={
        <span data-testid="order-status">
          <OrderStatusPill status={order.status} />
        </span>
      }
    >
      <DetailList
        items={[
          ['Order reference', <Reference key="reference">{order.orderNumber}</Reference>],
          ['Placed', formatDateTimeIST(order.placedAt)],
          // Until when a payment was, or is, waited for: the order lapses then if none came.
          [
            order.status === 'pending_payment' ? 'Waits for payment until' : 'Payment was due by',
            formatDateTimeIST(order.expiresAt),
          ],
          ['Payment received', moment(order.confirmedAt, 'Not received')],
          ['Closed', moment(order.closedAt, 'Still under way')],
          [
            'Buyer',
            // Whoever may read an order may look its buyer up (`CUSTOMER_READ_ROLES`).
            <Link key="buyer" to={`/admin/customers/${order.buyer.id}`} className={TEXT_LINK}>
              {order.buyer.fullName}
            </Link>,
          ],
          ...orderQuoteFacts(order),
          [
            'Order summary',
            order.summaryNumber === null ? (
              <span className="font-normal text-ink-muted">Not written: the order is not paid</span>
            ) : (
              <Reference key="summary">{order.summaryNumber}</Reference>
            ),
          ],
        ]}
      />
    </Section>
  );
}

const SHIP_LABELS = {
  carrier: 'Carrier',
  trackingRef: "The carrier's reference",
};

function ShipForm({ csrfToken, outcome }: Omit<PartProps, 'order'>) {
  const kit = useFormKit(shipOrderFormSchema, {
    failure: failureFor(outcome, 'ship'),
    accepted: acceptedFor(outcome, 'ship'),
    values: { carrier: '', trackingRef: '' },
  });

  return (
    <div>
      <h3 className="text-lg">Hand to the carrier</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        The goods leave the stock: the packs held for the order leave the count of the warehouse. It
        cannot be undone, and the order can no longer be cancelled.
      </p>
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="ship" labels={SHIP_LABELS}>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextInput
            label={SHIP_LABELS.carrier}
            hint="Who carries the parcel. 2 to 80 characters."
            maxLength={80}
            autoComplete="off"
            {...kit.field('carrier')}
          />
          <TextInput
            label={SHIP_LABELS.trackingRef}
            hint="Letters, digits, spaces, hyphens and slashes. The buyer is shown it."
            maxLength={80}
            optional
            spellCheck={false}
            autoComplete="off"
            {...kit.field('trackingRef')}
          />
        </div>
        <FormActions>
          <SubmitButton>Hand to the carrier</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

/** What there is to say when the order offers no step to the person reading it. */
function nothingToDo(order: AdminOrder): string {
  if (order.status === 'pending_payment') {
    return 'There is nothing to do yet: the order waits for its payment. Only a payment that the provider confirms to the server moves it on.';
  }
  if (order.actions.resolveShipment) {
    return 'The carrier reported a problem with the shipment. Whether to send it again or to give it up is decided under “Tracking”.';
  }
  if (order.closedAt !== null) {
    return `Nothing more can be done to this order: it is closed (${ORDER_STATUS_LABELS[order.status]}).`;
  }
  return 'There is nothing to do to this order as it stands.';
}

function NextStep({ order, csrfToken, outcome, mayChange }: PartProps & { mayChange: boolean }) {
  const { startPacking, ship, deliver } = order.actions;
  const offered = startPacking || ship || deliver;

  return (
    <Section
      id="next"
      title="Move the order on"
      description="An order moves forwards only. Each step is kept in its history with your name."
    >
      <Outcome failed={failureFor(outcome, 'start-packing') ?? failureFor(outcome, 'deliver')} />
      {!mayChange ? (
        <p className="max-w-prose">
          Only order staff and administrators can move an order on, cancel it or refund a payment.
          You can read everything on this page.
        </p>
      ) : !offered ? (
        <p className="max-w-prose">{nothingToDo(order)}</p>
      ) : (
        <div className="space-y-6">
          {startPacking ? (
            <div>
              <p className="mb-3 max-w-prose">
                The order is paid for and its goods are held. Starting to pack it begins its
                shipment; from then on the buyer can no longer cancel it.
              </p>
              <ActionButton csrfToken={csrfToken} intent="start-packing" variant="primary">
                Start packing
              </ActionButton>
            </div>
          ) : null}
          {/* Keyed by what is stored, so that the boxes are empty again after a save. */}
          {ship ? (
            order.dispatch.sandbox ? (
              <SimulatedHandOver csrfToken={csrfToken} outcome={outcome} />
            ) : (
              <ShipForm key={order.status} csrfToken={csrfToken} outcome={outcome} />
            )
          ) : null}
          {deliver ? (
            <div>
              <p className="mb-3 max-w-prose">
                Record that the carrier, or the buyer, confirmed the delivery. From then on the
                buyer may ask to return goods.
              </p>
              <ActionButton csrfToken={csrfToken} intent="deliver" variant="primary">
                Mark as delivered
              </ActionButton>
            </div>
          ) : null}
        </div>
      )}
    </Section>
  );
}

function CancelForm({ csrfToken, outcome }: Omit<PartProps, 'order'>) {
  const kit = useFormKit(cancelOrderFormSchema, {
    failure: failureFor(outcome, 'cancel'),
    accepted: acceptedFor(outcome, 'cancel'),
  });

  return (
    <Section
      id="cancel"
      title="Cancel the order"
      description="The goods held for it go back on sale, and what was paid for it is refunded in full through the payment provider. A cancelled order cannot be opened again."
    >
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="cancel"
        labels={{ reason: 'Reason for cancelling' }}
      >
        <Textarea
          label="Reason for cancelling"
          hint="Kept in the order's history and in the audit log. At least 5 characters. No personal details."
          maxLength={500}
          {...kit.field('reason')}
        />
        <FormActions>
          <SubmitButton variant="secondary">Cancel the order</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function RefundForm({
  payment,
  csrfToken,
  outcome,
}: Omit<PartProps, 'order'> & { payment: AdminPaymentAttempt }) {
  // Every payment that can be refunded has this form; a refusal belongs to the one it was
  // sent from, which the hidden field names.
  const failed = failureFor(outcome, 'refund');
  const kit = useFormKit(refundPaymentFormSchema, {
    failure: failed?.values.paymentId === payment.id ? failed : undefined,
    accepted: acceptedFor(outcome, 'refund'),
  });

  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      intent="refund"
      labels={{ reason: 'Reason for the refund' }}
    >
      <input type="hidden" name="paymentId" value={payment.id} readOnly />
      <p className="max-w-prose">
        What remains of this payment, {formatMoney(payment.refundable)}, is refunded through the
        payment provider. No amount is typed: the server works it out.
      </p>
      <Textarea
        label="Reason for the refund"
        hint="Kept with the refund and in the audit log. At least 5 characters. No personal details."
        maxLength={500}
        {...kit.field('reason')}
      />
      <FormActions>
        <SubmitButton variant="secondary">
          Refund this payment
          <span className="sr-only"> {payment.providerRef}</span>
        </SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

function Payments({ order, csrfToken, outcome, mayChange }: PartProps & { mayChange: boolean }) {
  const underReview = order.payments.filter((payment) => payment.review !== null);

  return (
    <Section
      id="payments"
      title="Payments"
      description="Every attempt to pay for the order. The store keeps references and amounts only, never anything about a card or a bank account."
    >
      <PaymentsTable payments={order.payments} />
      {underReview.length > 0 ? (
        <div className="mt-6 space-y-6">
          {underReview.map((payment) => (
            <PaymentReviewNotice key={payment.id} payment={payment}>
              {!canBeRefundedByStaff(payment) ? undefined : mayChange ? (
                // Keyed by what is stored, so that the box is empty again after a refund.
                <RefundForm
                  key={`${payment.id} ${payment.refundable.amountMinor}`}
                  payment={payment}
                  csrfToken={csrfToken}
                  outcome={outcome}
                />
              ) : (
                <p className="max-w-prose">
                  Order staff or an administrator can refund what remains of this payment.
                </p>
              )}
            </PaymentReviewNotice>
          ))}
        </div>
      ) : null}
    </Section>
  );
}

function Delivery({ order }: { order: AdminOrder }) {
  const sameAddress = JSON.stringify(order.shipTo) === JSON.stringify(order.billTo);
  const { shipment } = order;

  return (
    <Section title="Delivery">
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <h3 className="text-base font-semibold text-ink-muted">Deliver to</h3>
          <div className="mt-1">
            <AddressBlock address={order.shipTo} />
          </div>
        </div>
        <div>
          <h3 className="text-base font-semibold text-ink-muted">Bill to</h3>
          <div className="mt-1">
            {sameAddress ? <p>The delivery address.</p> : <AddressBlock address={order.billTo} />}
          </div>
        </div>
      </div>
      <p className="mt-4">
        <span className="text-ink-muted">Method: </span>
        <span className="font-semibold">{order.delivery.name}</span>
        {order.delivery.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </p>

      <h3 className="mt-6 text-lg">Shipment</h3>
      {shipment === null ? (
        <p className="mt-1 max-w-prose text-ink-muted">
          There is no shipment yet: one begins when somebody starts to pack the order.
        </p>
      ) : (
        <div className="mt-2" data-testid="shipment">
          <DetailList
            items={[
              ['State', <ShipmentStatePill key="state" state={shipment.state} />],
              [
                'Carrier',
                shipment.simulated && shipment.carrier !== null ? (
                  <span key="carrier">
                    {shipment.carrier} <Badge tone="demo">Demo</Badge>
                  </span>
                ) : (
                  shipment.carrier
                ),
              ],
              [
                "Carrier's reference",
                shipment.trackingRef === null ? null : (
                  <Reference key="tracking">{shipment.trackingRef}</Reference>
                ),
              ],
              ['Packing began', formatDateTimeIST(shipment.createdAt)],
              ['Sent', moment(shipment.shippedAt, 'Not yet')],
              ['Delivered', moment(shipment.deliveredAt, 'Not yet')],
            ]}
          />
        </div>
      )}
      <p className="mt-3 max-w-prose text-sm text-ink-muted">
        The store states no delivery time: none has been agreed with a carrier.
      </p>
    </Section>
  );
}

type OrderReturn = AdminOrder['returns'][number];

const RETURN_COLUMNS: readonly Column<OrderReturn>[] = [
  {
    key: 'asked',
    header: 'Asked for on',
    rowHeader: true,
    cell: (request) => (
      <Link to={`/admin/returns/${request.id}`} className={TEXT_LINK}>
        <span className="sr-only">Return asked for on </span>
        {formatDateTimeIST(request.createdAt)}
      </Link>
    ),
  },
  { key: 'state', header: 'State', cell: (request) => <ReturnStatePill state={request.state} /> },
];

/**
 * One order as staff see it: where it stands, what it was placed with, every attempt to pay
 * for it, its refunds, its shipment, its returns and its history, and the steps the person
 * reading may take.
 *
 * Every figure is the order's own copy or the server's sum; the page works out none. A
 * control is shown only when the server says the step is open (`order.actions`) and the
 * reader holds a role that may take it. The buyer is named, and the delivery address shown,
 * because the work needs them; no email address is sent to this page.
 */
export default function AdminOrderPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, order, notes, mayChange } = loaderData;

  if (order.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Order' }]}
          title="Order"
        />
        <div className="mt-6">
          <ErrorState
            title="This order could not be loaded"
            reference={order.status === 'unavailable' ? order.reference : undefined}
          >
            <p>Nothing about it has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const placed = order.data;
  const waiting = placed.payments.some((payment) => payment.review !== null);

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: placed.orderNumber }]}
        title={`Order ${placed.orderNumber}`}
        labels={
          <>
            <OrderStatusPill status={placed.status} />
            {placed.demo ? <Badge tone="demo">Demo</Badge> : null}
          </>
        }
      >
        <p>
          Placed by {placed.buyer.fullName} on {formatDateTimeIST(placed.placedAt)}.
          {placed.demo
            ? ' It holds sample data: a demo product, a demo price or a demo charge.'
            : ''}
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {/* What was done is said here, above the order as it now stands: the form it was done
            from is often gone, because the step can be taken only once. */}
        {actionData?.ok === true ? (
          <Alert tone="success" role="status" title={actionData.message} />
        ) : null}

        {waiting ? (
          <Alert tone="warning" title="A payment for this order waits for staff">
            <p>
              It was received and could not be used for the order.{' '}
              <a href="#payments" className={TEXT_LINK}>
                See the payments
              </a>
            </p>
          </Alert>
        ) : null}

        <Standing order={placed} />

        <NextStep order={placed} csrfToken={csrfToken} outcome={actionData} mayChange={mayChange} />

        <TrackingSection
          order={placed}
          csrfToken={csrfToken}
          outcome={actionData}
          mayChange={mayChange}
        />

        <Section
          title="What was ordered"
          description="As it was when the order was placed: later changes to a product or a price do not reach it."
        >
          <OrderLines lines={placed.lines} />
        </Section>

        <Delivery order={placed} />

        <Section title="Order total">
          <div className="max-w-md">
            <Totals
              subtotal={placed.totals.subtotal}
              delivery={placed.totals.delivery}
              total={placed.totals.total}
              method={placed.delivery.name}
            />
          </div>
        </Section>

        <Payments order={placed} csrfToken={csrfToken} outcome={actionData} mayChange={mayChange} />

        <Section
          title="Refunds"
          description="What has been asked of the payment provider to give back, and what became of it."
        >
          <RefundsTable refunds={placed.refunds} />
        </Section>

        <Section title="Returns" description="What the buyer has asked to send back.">
          <DataTable
            caption={`${placed.returns.length} ${placed.returns.length === 1 ? 'return' : 'returns'} asked for`}
            columns={RETURN_COLUMNS}
            rows={placed.returns}
            rowKey={(request) => request.id}
            empty="No return has been asked for."
            narrow
          />
        </Section>

        {mayChange && placed.actions.cancel ? (
          <CancelForm key={placed.status} csrfToken={csrfToken} outcome={actionData} />
        ) : null}

        <SupportNotes
          about="order"
          record={`/admin/orders/${placed.id}`}
          notes={notes}
          csrfToken={csrfToken}
          outcome={actionData}
        />

        <Section
          id="history"
          title="History"
          description="Every step the order has taken, with who took it and why. A step is never changed or removed."
        >
          <OrderHistory entries={placed.history} />
        </Section>
      </div>
    </>
  );
}
