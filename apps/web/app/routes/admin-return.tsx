import {
  ORDER_READ_ROLES,
  ORDER_WRITE_ROLES,
  RETURN_DECIDE_ROLES,
  RETURN_REASON_LABELS,
  adminReturnSchema,
  type AdminReturn,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { Outcome } from '~/components/admin/catalogue';
import { Reference, RefundStatusPill, ReturnStatePill } from '~/components/admin/orders';
import { OrderLines } from '~/components/checkout/order-parts';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Textarea } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { apiSend } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import { acceptReturnFormSchema, rejectReturnFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { getAdminReturn, holdsOneOf } from '~/lib/orders-admin.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/admin-return';

const LIST = { label: 'Returns', to: '/admin/returns' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Return | Back office', indexable: false });
}

// A refusal usually means that somebody else has decided the return in the meantime: the
// page is read again and shows it as it stands.
export const shouldRevalidate = rereadWhenRefused;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken, user } = await requireStaff(server, request, ...ORDER_READ_ROLES);
  const asked = await getAdminReturn(server, params.id);
  if (asked.status === 'not_found') notFound();
  return data(
    {
      csrfToken,
      asked,
      // Whether to offer each control at all. The action and the API check again.
      mayDecide: holdsOneOf(user, RETURN_DECIDE_ROLES),
      mayReceive: holdsOneOf(user, ORDER_WRITE_ROLES),
    },
    { status: asked.status === 'ok' ? 200 : 503 },
  );
}

/**
 * Accepting and refusing are for the roles that may decide a return. Recording that the
 * goods came back refunds them, so it needs a role that may change orders. No form names an
 * amount: the refund is the value of the goods, as the server works it out.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...ORDER_READ_ROLES);
  const base = `/admin/returns/${idOf(params.id)}`;
  const form = await readForm(request);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'accept': {
      await requireStaff(server, request, ...RETURN_DECIDE_ROLES);
      const checked = checkForm(acceptReturnFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/accept`,
        body: checked.data,
        csrfToken,
        schema: adminReturnSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(
        form,
        'The return has been accepted. The buyer is told to send the goods back.',
      );
    }
    case 'reject': {
      await requireStaff(server, request, ...RETURN_DECIDE_ROLES);
      const checked = checkForm(rejectReturnFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/reject`,
        body: checked.data,
        csrfToken,
        schema: adminReturnSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The return has been refused. The buyer is shown the reason.');
    }
    case 'receive': {
      await requireStaff(server, request, ...ORDER_WRITE_ROLES);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/receive`,
        csrfToken,
        schema: adminReturnSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(
        form,
        'The goods have been recorded as received. Their refund has been asked of the payment provider.',
      );
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

interface PartProps {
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

/** Something a buyer or a member of staff wrote, kept as they wrote it. */
function Written({ text, missing }: { text: string | null; missing: string }) {
  return text === null ? (
    <span className="font-normal text-ink-muted">{missing}</span>
  ) : (
    <span className="font-normal wrap-anywhere whitespace-pre-line">{text}</span>
  );
}

function AcceptForm({ csrfToken, outcome }: PartProps) {
  const kit = useFormKit(acceptReturnFormSchema, {
    failure: failureFor(outcome, 'accept'),
    accepted: acceptedFor(outcome, 'accept'),
    values: { note: '' },
  });

  return (
    <div>
      <h3 className="text-lg">Accept</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        The buyer is told to send the goods back. Nothing is refunded until the goods are recorded
        as received.
      </p>
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="accept"
        labels={{ note: 'Note to the buyer' }}
      >
        <Textarea
          label="Note to the buyer"
          hint="The buyer will see this: how to send the goods back, for example. At most 500 characters."
          maxLength={500}
          rows={3}
          optional
          {...kit.field('note')}
        />
        <FormActions>
          <SubmitButton>Accept the return</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

function RejectForm({ csrfToken, outcome }: PartProps) {
  const kit = useFormKit(rejectReturnFormSchema, {
    failure: failureFor(outcome, 'reject'),
    accepted: acceptedFor(outcome, 'reject'),
  });

  return (
    <div>
      <h3 className="text-lg">Refuse</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        Nothing is sent back and nothing is refunded. A return that was refused cannot be accepted
        afterwards.
      </p>
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="reject"
        labels={{ reason: 'Reason for refusing' }}
      >
        <Textarea
          label="Reason for refusing"
          hint="The buyer will see this. It is kept in the audit log as well. At least 5 characters."
          maxLength={500}
          rows={3}
          {...kit.field('reason')}
        />
        <FormActions>
          <SubmitButton variant="secondary">Refuse the return</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

function Standing({ request }: { request: AdminReturn }) {
  return (
    <Section
      title="Where it stands"
      aside={
        <span data-testid="return-state">
          <ReturnStatePill state={request.state} />
        </span>
      }
    >
      <DetailList
        items={[
          [
            'Order',
            <Link key="order" to={`/admin/orders/${request.orderId}`} className={TEXT_LINK}>
              <Reference>{request.orderNumber}</Reference>
            </Link>,
          ],
          ['Buyer', request.buyer.fullName],
          ['Asked for on', formatDateTimeIST(request.createdAt)],
          ['Reason', RETURN_REASON_LABELS[request.reason]],
          [
            "The buyer's note",
            <Written key="note" text={request.note} missing="The buyer wrote nothing" />,
          ],
        ]}
      />
    </Section>
  );
}

function Decision({
  request,
  csrfToken,
  outcome,
  mayDecide,
}: PartProps & { request: AdminReturn; mayDecide: boolean }) {
  return (
    <Section
      id="decision"
      title="Decision"
      description="A return is accepted or refused once. What is written here is shown to the buyer."
    >
      <DetailList
        items={[
          ['Decided on', moment(request.decidedAt, 'Not decided yet')],
          ['Decided by', request.decidedBy],
          [
            'What the buyer was told',
            <Written key="told" text={request.decisionNote} missing="Nothing" />,
          ],
        ]}
      />
      {!request.actions.decide ? null : !mayDecide ? (
        <p className="mt-4 max-w-prose">
          Order staff, support staff or an administrator can accept or refuse this return.
        </p>
      ) : (
        // Keyed by what is stored, so that the boxes are empty again after a decision.
        <div key={request.state} className="mt-6 grid gap-8 lg:grid-cols-2">
          <AcceptForm csrfToken={csrfToken} outcome={outcome} />
          <RejectForm csrfToken={csrfToken} outcome={outcome} />
        </div>
      )}
    </Section>
  );
}

function Receipt({
  request,
  csrfToken,
  outcome,
  mayReceive,
}: PartProps & { request: AdminReturn; mayReceive: boolean }) {
  const { refund } = request;

  return (
    <Section
      id="refund"
      title="Goods and refund"
      description="The refund of a return is the value of its goods. The delivery charge of the order is not part of it."
    >
      <Outcome failed={failureFor(outcome, 'receive')} />
      <DetailList
        items={[
          ['Goods value', formatMoney(request.goodsValue)],
          ['Goods received on', moment(request.receivedAt, 'Not received')],
          [
            'Refund',
            refund === null ? (
              <span className="font-normal text-ink-muted">None asked for</span>
            ) : (
              <span key="refund" className="flex flex-wrap items-center gap-2" data-testid="refund">
                {formatMoney(refund.amount)}
                <RefundStatusPill status={refund.status} />
              </span>
            ),
          ],
        ]}
      />
      {!request.actions.receive ? null : !mayReceive ? (
        <p className="mt-4 max-w-prose">
          Order staff or an administrator can record that the goods came back, which refunds them.
        </p>
      ) : (
        <div className="mt-6">
          <p className="mb-3 max-w-prose">
            Recording that the goods came back refunds their value,{' '}
            {formatMoney(request.goodsValue)}, through the payment provider. It cannot be undone.
            Putting the goods back into stock is done separately, on{' '}
            <Link to="/admin/inventory" className={TEXT_LINK}>
              the stock page
            </Link>
            .
          </p>
          <ActionButton csrfToken={csrfToken} intent="receive" variant="primary">
            Goods received: refund
          </ActionButton>
        </div>
      )}
    </Section>
  );
}

/**
 * One return as staff see it: what the buyer asked to send back and why, what was decided,
 * and the refund. Accepting and refusing are offered while the server says a decision is
 * open; recording the goods as received, which refunds their value, while it says that is.
 *
 * Every amount is the server's. The buyer is named because the work needs it; the note is
 * the buyer's own words and is shown nowhere else.
 */
export default function AdminReturnPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, asked, mayDecide, mayReceive } = loaderData;

  if (asked.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Return' }]}
          title="Return"
        />
        <div className="mt-6">
          <ErrorState
            title="This return could not be loaded"
            reference={asked.status === 'unavailable' ? asked.reference : undefined}
          >
            <p>Nothing about it has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const request = asked.data;

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: `Order ${request.orderNumber}` }]}
        title={`Return for order ${request.orderNumber}`}
        labels={
          <>
            <ReturnStatePill state={request.state} />
            {request.demo ? <Badge tone="demo">Demo</Badge> : null}
          </>
        }
      >
        <p>
          Asked for by {request.buyer.fullName} on {formatDateTimeIST(request.createdAt)}.
          {request.demo ? ' It holds sample data: a demo product or a demo price.' : ''}
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {/* What was done is said here, above the return as it now stands: the form it was
            done from is gone, because each step can be taken only once. */}
        {actionData?.ok === true ? (
          <Alert tone="success" role="status" title={actionData.message} />
        ) : null}

        <Standing request={request} />

        <Section
          title="What is to come back"
          description="The lines of the order the buyer named, with the packs of each and their amounts at the prices of the order."
        >
          <OrderLines lines={request.lines.map((line) => ({ ...line, lineTotal: line.amount }))} />
          <p className="mt-3 flex items-baseline justify-between gap-4 border-t border-border pt-3">
            <span>Goods value</span>
            <span className="font-semibold" data-testid="goods-value">
              {formatMoney(request.goodsValue)}
            </span>
          </p>
        </Section>

        <Decision
          request={request}
          csrfToken={csrfToken}
          outcome={actionData}
          mayDecide={mayDecide}
        />

        <Receipt
          request={request}
          csrfToken={csrfToken}
          outcome={actionData}
          mayReceive={mayReceive}
        />
      </div>
    </>
  );
}
