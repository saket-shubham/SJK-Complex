import {
  adminQuoteSchema,
  ORDER_READ_ROLES,
  QUOTE_OUTCOME_LABELS,
  QUOTE_READ_ROLES,
  QUOTE_STATUS_LABELS,
  QUOTE_WRITE_ROLES,
  staffRouteRoles,
  type AdminQuote,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { AddressBlock } from '~/components/account/address-form';
import { BusinessStatusPill } from '~/components/account/business-status';
import { OrderStatusPill, Reference } from '~/components/admin/orders';
import { DraftEditor, draftKey, SavedDraft } from '~/components/admin/quote-draft';
import {
  AcceptancePreview,
  AdminQuoteHistory,
  FollowUpPill,
  PublishedRevisions,
  QuoteStatusPill,
  RequestedLines,
} from '~/components/admin/quotes';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Textarea } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { apiSend } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import { acceptedFor, failureFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatDateTimeIST } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { holdsOneOf } from '~/lib/orders-admin.server';
import {
  DRAFT_CHANGED_MESSAGE,
  DRAFT_GONE_MESSAGE,
  publishRefusal,
  STAFF_QUOTE_MESSAGES,
} from '~/lib/quote-admin';
import {
  draftFieldNames,
  draftOf,
  draftRowsSent,
  NO_DRAFT,
  quoteCloseFormSchema,
  quoteDraftFormSchema,
  quoteFollowUpFormSchema,
  quotePublishFormSchema,
  readRowCount,
} from '~/lib/quote-admin-forms';
import { getAdminQuote } from '~/lib/quotes-admin.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/admin-quote';

const LIST = { label: 'Quotes', to: '/admin/quotes' };
const UNRECOGNISED = 'This form was not recognised. Nothing was changed.';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Quote | Back office', indexable: false });
}

// A refusal here usually means that the quotation has moved on since the page was opened (its
// buyer answered, or a colleague saved the draft): the page is read again beside the reason.
export const shouldRevalidate = rereadWhenRefused;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken, user } = await requireStaff(server, request, ...QUOTE_READ_ROLES);
  const quote = await getAdminQuote(server, params.id);
  if (quote.status === 'not_found') notFound();
  return data(
    {
      csrfToken,
      quote,
      askedRows: readRowCount(new URL(request.url).searchParams),
      // Whether to offer the forms and the links at all. The pages and the API check again.
      mayWrite: holdsOneOf(user, QUOTE_WRITE_ROLES),
      mayOpenOrders: holdsOneOf(user, ORDER_READ_ROLES),
      mayOpenBusinesses: holdsOneOf(user, staffRouteRoles('GET /admin/businesses/:id')),
    },
    { status: quote.status === 'ok' ? 200 : 503 },
  );
}

/**
 * Every change this page makes needs a role that may write quotations; other staff, who may
 * read the page, are refused here before the API is asked, and the API refuses as well. No
 * form names a total: the draft's prices are of one pack, and the server adds them up.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...QUOTE_WRITE_ROLES);
  const id = idOf(params.id);
  const base = `/admin/quotes/${id}`;
  const form = await readForm(request);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'save-draft': {
      // The days that may be chosen are the server's, and so is the draft this one replaces:
      // the API takes a draft from anybody who may write one, so that a colleague's draft is
      // not overwritten unseen is looked after here.
      const quote = await getAdminQuote(server, id);
      if (quote.status === 'not_found') notFound();
      if (quote.status !== 'ok') return refused(server, form, quote);
      const stored = draftOf(quote.data);
      if (form.fields.basedOn !== (stored?.updatedAt ?? NO_DRAFT)) {
        return data(
          failure(form, {
            message: stored === undefined ? DRAFT_GONE_MESSAGE : DRAFT_CHANGED_MESSAGE,
            code: 'CONFLICT',
          }),
          { status: 409 },
        );
      }

      const checked = checkForm(
        quoteDraftFormSchema({
          rows: draftRowsSent(form.fields),
          earliest: quote.data.rules.earliestValidUntilDate,
          latest: quote.data.rules.latestValidUntilDate,
        }),
        form,
      );
      if (!checked.ok) return rejected(checked.failure);
      const { draft, rows } = checked.data;
      const result = await apiSend(server, {
        method: 'PUT',
        path: `${base}/draft`,
        body: draft,
        csrfToken,
        schema: adminQuoteSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, {
          rename: draftFieldNames(rows),
          messages: STAFF_QUOTE_MESSAGES,
        });
      }
      return success(form, 'The draft has been saved. The buyer has not been sent anything.');
    }
    case 'publish': {
      const checked = checkForm(quotePublishFormSchema, form);
      if (!checked.ok) return rejected(failure(form, { message: UNRECOGNISED }));
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/publish`,
        body: checked.data,
        csrfToken,
        schema: adminQuoteSchema,
      });
      if (result.status !== 'ok') {
        const paths =
          result.status === 'refused' ? (result.problem.errors ?? []).map(({ path }) => path) : [];
        return refused(server, form, result, {
          messages: { ...STAFF_QUOTE_MESSAGES, VALIDATION_FAILED: publishRefusal(paths) },
        });
      }
      return success(
        form,
        `Revision ${checked.data.revisionNo} has been published. The buyer is sent an email about it.`,
      );
    }
    case 'close': {
      const checked = checkForm(quoteCloseFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/close`,
        body: checked.data,
        csrfToken,
        schema: adminQuoteSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, { messages: STAFF_QUOTE_MESSAGES });
      }
      return success(form, 'The request has been closed. The buyer is sent the reason by email.');
    }
    case 'follow-up': {
      const checked = checkForm(quoteFollowUpFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/review-handled`,
        body: checked.data,
        csrfToken,
        schema: adminQuoteSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, { messages: STAFF_QUOTE_MESSAGES });
      }
      return success(form, 'The follow-up has been recorded.');
    }
    default:
      return rejected(failure(form, { message: UNRECOGNISED }));
  }
}

interface PartProps {
  quote: AdminQuote;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

function Request({ quote, mayOpenBusinesses }: { quote: AdminQuote; mayOpenBusinesses: boolean }) {
  const { business, deliveryArea, requester } = quote;
  const place = [deliveryArea.city, deliveryArea.state].filter((part) => part !== null).join(', ');

  return (
    <Section title="Who asked, and where it goes">
      <DetailList
        items={[
          ['Quotation number', <Reference key="number">{quote.quoteNumber}</Reference>],
          ['Asked for', formatDateTimeIST(quote.createdAt)],
          ['Asked by', requester.fullName],
          ['Email', requester.email],
          [
            'For',
            business === null ? (
              'Personal account'
            ) : (
              <span key="business" className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {mayOpenBusinesses ? (
                  <Link to={`/admin/businesses/${business.id}`} className={TEXT_LINK}>
                    {business.name}
                  </Link>
                ) : (
                  business.name
                )}
                <BusinessStatusPill status={business.status} />
              </span>
            ),
          ],
          [
            'Deliver to PIN code',
            <span key="pin">
              <span className="font-mono">{quote.deliveryPincode}</span>
              {place !== '' ? `, ${place}` : ''}
              {deliveryArea.demo ? (
                <span className="ml-2">
                  <Badge tone="demo">Demo</Badge>
                </span>
              ) : null}
              {deliveryArea.serviceable ? null : (
                <span className="block font-normal text-ink-muted">
                  This PIN code is not on the store’s list of places it delivers to.
                </span>
              )}
            </span>,
          ],
          [
            "Buyer's note",
            quote.note === null ? (
              <span key="note" className="font-normal text-ink-muted">
                None
              </span>
            ) : (
              <span key="note" className="font-normal whitespace-pre-line">
                {quote.note}
              </span>
            ),
          ],
        ]}
      />
      {business !== null && !business.requesterMayAct ? (
        <div className="mt-4">
          <Alert tone="warning" title="The person who asked can no longer act for this business">
            <p>
              They are no longer an active member of it, or it is no longer verified. An acceptance
              would be refused.
            </p>
          </Alert>
        </div>
      ) : null}
    </Section>
  );
}

function FollowUpForm({ csrfToken, outcome }: Omit<PartProps, 'quote'>) {
  const kit = useFormKit(quoteFollowUpFormSchema, {
    failure: failureFor(outcome, 'follow-up'),
    accepted: acceptedFor(outcome, 'follow-up'),
  });
  return (
    <div className="mt-6">
      <h3 className="text-lg">Record the follow-up</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        Do this once the goods and the delivery have been arranged with the buyer. The request then
        leaves the list of what waits for staff.
      </p>
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="follow-up"
        labels={{ note: 'What was arranged' }}
      >
        <Textarea
          label="What was arranged"
          hint="For staff only: the buyer is not shown it. At least 5 characters."
          maxLength={500}
          {...kit.field('note')}
        />
        <FormActions>
          <SubmitButton>Mark as followed up</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

function Acceptance({
  quote,
  csrfToken,
  outcome,
  mayWrite,
  mayOpenOrders,
}: PartProps & { mayWrite: boolean; mayOpenOrders: boolean }) {
  const { accepted } = quote;
  if (accepted === null) return null;
  const { order, shipTo } = accepted;
  const waits = accepted.outcome === 'assisted_review' && !accepted.reviewHandled;

  return (
    <Section
      id="acceptance"
      title="The acceptance"
      aside={waits ? <FollowUpPill /> : undefined}
      description={
        accepted.outcome === 'order'
          ? 'Accepting it placed an order at the quoted prices. The order is paid for, and handled, like any other.'
          : 'No order was placed and nothing was charged or set aside. Staff arrange it with the buyer.'
      }
    >
      <DetailList
        items={[
          [
            'Accepted',
            `${formatDateTimeIST(accepted.acceptedAt)}, revision ${accepted.revisionNo}`,
          ],
          ['It led to', QUOTE_OUTCOME_LABELS[accepted.outcome]],
          [
            'Purchase-order reference',
            accepted.poReference === null ? (
              <span key="po" className="font-normal text-ink-muted">
                None given
              </span>
            ) : (
              <Reference key="po">{accepted.poReference}</Reference>
            ),
          ],
          ...(order !== null
            ? [
                [
                  'Order',
                  <span key="order" className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {mayOpenOrders ? (
                      <Link to={`/admin/orders/${order.id}`} className={TEXT_LINK}>
                        <Reference>{order.orderNumber}</Reference>
                      </Link>
                    ) : (
                      <Reference>{order.orderNumber}</Reference>
                    )}
                    <OrderStatusPill status={order.status} />
                  </span>,
                ] as const,
              ]
            : []),
          ...(shipTo !== null
            ? [
                [
                  'Deliver to',
                  <div key="address" className="font-normal">
                    <AddressBlock address={shipTo} />
                  </div>,
                ] as const,
              ]
            : []),
          ...(accepted.reviewHandledAt !== null
            ? [
                [
                  'Followed up',
                  `${formatDateTimeIST(accepted.reviewHandledAt)}${accepted.reviewHandledBy !== null ? ` by ${accepted.reviewHandledBy}` : ''}`,
                ] as const,
                ['What was arranged', accepted.reviewNote] as const,
              ]
            : []),
        ]}
      />
      {quote.actions.markReviewHandled ? (
        mayWrite ? (
          <FollowUpForm csrfToken={csrfToken} outcome={outcome} />
        ) : (
          <p className="mt-4 max-w-prose">
            Sales staff or an administrator follow it up and record it here.
          </p>
        )
      ) : null}
    </Section>
  );
}

function CloseForm({ csrfToken, outcome }: Omit<PartProps, 'quote'>) {
  const kit = useFormKit(quoteCloseFormSchema, {
    failure: failureFor(outcome, 'close'),
    accepted: acceptedFor(outcome, 'close'),
  });
  return (
    <Section
      id="close"
      title="Close the request"
      description="For a request the store cannot answer. The buyer is sent the reason, and a closed request cannot be opened again."
    >
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="close"
        labels={{ reason: 'Reason for closing' }}
      >
        <Textarea
          label="Reason for closing"
          hint="The buyer reads this, and it is kept in the history. At least 5 characters."
          maxLength={500}
          {...kit.field('reason')}
        />
        <FormActions>
          <SubmitButton variant="secondary">Close the request</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

/** Refusals of forms that the page, read again, may no longer show. */
function LostRefusal({ quote, outcome }: Pick<PartProps, 'quote' | 'outcome'>) {
  if (outcome === undefined || outcome.ok) return null;
  const { saveDraft, close, markReviewHandled } = quote.actions;
  const shown: Record<string, boolean> = {
    'save-draft': saveDraft,
    // The section of the saved draft says it itself, also when the draft is gone.
    publish: true,
    close,
    'follow-up': markReviewHandled,
  };
  if (outcome.intent !== undefined && shown[outcome.intent] === true) return null;
  return <Alert tone="danger" role="alert" title={outcome.message ?? 'That could not be done'} />;
}

/**
 * One request for a quotation as staff see it: what was asked for, the draft and its form,
 * what was published, what its buyer did, and the history.
 *
 * Every figure is the server's. A form is shown only when the server says the step is open
 * (`quote.actions`) and the reader holds a role that may take it. The requester's email
 * address and the delivery address are shown because the work needs them.
 */
export default function AdminQuotePage({ loaderData, actionData }: Route.ComponentProps) {
  const {
    csrfToken,
    quote: found,
    askedRows,
    mayWrite,
    mayOpenOrders,
    mayOpenBusinesses,
  } = loaderData;

  if (found.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Quote' }]}
          title="Quote"
        />
        <div className="mt-6">
          <ErrorState
            title="This quotation could not be loaded"
            reference={found.status === 'unavailable' ? found.reference : undefined}
          >
            <p>Nothing about it has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const quote = found.data;
  const part = { quote, csrfToken, outcome: actionData };

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: quote.quoteNumber }]}
        title={`Quote ${quote.quoteNumber}`}
        labels={
          <>
            <span data-testid="quote-status">
              <QuoteStatusPill status={quote.status} />
            </span>
            {quote.demo ? <Badge tone="demo">Demo</Badge> : null}
          </>
        }
      >
        <p>
          Asked for by {quote.requester.fullName}
          {quote.business !== null ? ` for ${quote.business.name}` : ''} on{' '}
          {formatDateTimeIST(quote.createdAt)}.
          {quote.demo ? ' It holds sample data: a demo product or a demo delivery method.' : ''}
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {/* What was done is said here, above the quotation as it now stands: the form it was
            done from is often gone. */}
        {actionData?.ok === true ? (
          <Alert tone="success" role="status" title={actionData.message} />
        ) : null}
        <LostRefusal quote={quote} outcome={actionData} />

        <AcceptancePreview quote={quote} />

        <Request quote={quote} mayOpenBusinesses={mayOpenBusinesses} />

        <Section title="What was asked for">
          <RequestedLines items={quote.items} />
        </Section>

        {/* Keyed by where it stands, so that the box is empty again after a save. */}
        <Acceptance
          key={`accepted ${quote.updatedAt}`}
          {...part}
          mayWrite={mayWrite}
          mayOpenOrders={mayOpenOrders}
        />

        {quote.actions.saveDraft && mayWrite ? (
          <DraftEditor key={draftKey(quote)} {...part} askedRows={askedRows} />
        ) : (
          <Section title="Write a quotation">
            <p className="max-w-prose">
              {quote.actions.saveDraft
                ? 'Only sales staff and administrators can write, publish or close a quotation. You can read everything on this page.'
                : `No quotation can be written any more: this request stands at "${QUOTE_STATUS_LABELS[quote.status]}".`}
            </p>
          </Section>
        )}
        <SavedDraft {...part} mayWrite={mayWrite} />

        <PublishedRevisions revisions={quote.revisions} />

        {mayWrite && quote.actions.close ? (
          <CloseForm key={quote.status} csrfToken={csrfToken} outcome={actionData} />
        ) : null}

        <Section
          id="history"
          title="History"
          description="Every step the request has taken, with who took it. A step is never changed or removed."
        >
          <AdminQuoteHistory entries={quote.history} />
        </Section>
      </div>
    </>
  );
}
