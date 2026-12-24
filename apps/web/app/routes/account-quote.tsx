import {
  IDEMPOTENCY_HEADER,
  idParamSchema,
  ORDER_STATUS_LABELS,
  QUOTE_OUTCOME_LABELS,
  QUOTE_STATUS_LABELS,
  quoteSchema,
  type Quote,
  type QuoteAccepted,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { AddressBlock } from '~/components/account/address-form';
import { AcceptForm, ChangesForm, DeclineForm } from '~/components/quotes/quote-actions';
import {
  QuoteAmounts,
  QuotedLines,
  QuoteHistory,
  QuoteRequestLines,
  QuoteRevisionList,
  QuoteTermsText,
} from '~/components/quotes/quote-parts';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import type { ApiSendResult } from '~/lib/api-result';
import { apiSend } from '~/lib/api.server';
import { failureFor } from '~/lib/form-state';
import { formatDateIST, formatDateTimeIST } from '~/lib/format';
import {
  checkForm,
  failure,
  readForm,
  refused,
  rejected,
  type SubmittedForm,
} from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import {
  ACCEPT_FIELDS,
  quoteAcceptFormSchema,
  quoteChangesFormSchema,
  quoteDeclineFormSchema,
} from '~/lib/quote-forms';
import {
  QUOTE_ACCEPT_MESSAGES,
  QUOTE_BLOCK_NEXT_STEP,
  QUOTE_REQUEST_PATH,
  QUOTE_STATUS_MEANING,
  QUOTE_STEP_MESSAGES,
  quoteNoticeOf,
  quotePath,
  quoteRevisionPath,
  QUOTES_PATH,
} from '~/lib/quotes';
import { getOwnAddresses, getQuote } from '~/lib/quotes.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext, type ServerContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/account-quote';

const TITLE = 'Quotation';
const QUOTES = { label: 'Quotes', to: QUOTES_PATH };

/**
 * A refusal here says that the quotation is not what the page shows any more: a newer one
 * was sent, its date passed, a size went out of stock. The page is read again and shows it
 * as it is, with a new form whose tick box is empty.
 */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** Somebody else's quotation is "not found", exactly like one that does not exist. */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const quote = await getQuote(server, params.id);
  if (quote.status === 'not_found') notFound();
  // The addresses are asked for only when there is something to accept.
  const addresses =
    quote.status === 'ok' && quote.data.actions.accept ? await getOwnAddresses(server) : null;
  const complete = quote.status === 'ok' && (addresses === null || addresses.status === 'ok');
  return data(
    {
      csrfToken,
      quote,
      addresses,
      // The name of the next attempt to accept. The form carries it, so pressing the button
      // twice sends one attempt twice, and the server accepts once.
      attempt: crypto.randomUUID(),
      notice:
        quote.status === 'ok'
          ? quoteNoticeOf(new URL(request.url).searchParams.get('notice'), quote.data)
          : null,
    },
    { status: complete ? 200 : 503 },
  );
}

/** The page's own sentence for a refusal it knows, or the usual answer for any other. */
function declined(
  server: ServerContext,
  form: SubmittedForm,
  result: Exclude<ApiSendResult<unknown>, { status: 'ok' }>,
  messages: Record<string, string>,
  rename: Record<string, string> = {},
) {
  if (result.status === 'refused') {
    const { code, status } = result.problem;
    const message = messages[code];
    if (message !== undefined) return data(failure(form, { message, code }), { status });
  }
  return refused(server, form, result, { rename });
}

const OUT_OF_DATE = 'This page was out of date. Nothing was done. Read it again and send it again.';

/**
 * What a buyer does with a quotation: accept, ask for changes, decline, withdraw. Each step
 * names the revision the page showed; accepting also sends its hash, what the page said
 * would happen, and the attempt's key. No step names an amount. The API finds a quotation
 * only among the caller's own.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const id = idParamSchema.safeParse(params.id);
  if (!id.success) notFound();
  const path = `/me/quotes/${id.data}`;
  const page = quotePath(id.data);
  const form = await readForm(request);

  if (form.intent === 'accept') {
    // What was chosen and typed is shown again after a refusal; the tick never is, so that
    // agreeing to the quotation as it is then is something the buyer does.
    const { terms: _tick, ...kept } = form.fields;
    const unticked: SubmittedForm = { ...form, fields: kept };
    const checked = checkForm(quoteAcceptFormSchema, form);
    if (!checked.ok) {
      const typed = Object.entries(checked.failure.fields).filter(([name]) =>
        ACCEPT_FIELDS.some((field) => field === name),
      );
      return rejected(
        typed.length > 0
          ? { ...checked.failure, fields: Object.fromEntries(typed) }
          : failure(unticked, { message: OUT_OF_DATE }),
      );
    }
    const { shipTo, billTo, poReference, revisionNo, contentHash, expectedOutcome, attempt } =
      checked.data;
    const result = await apiSend(server, {
      method: 'POST',
      path: `${path}/accept`,
      body: {
        revisionNo,
        contentHash,
        expectedOutcome,
        shipToAddressId: shipTo,
        // The delivery address chosen for the bill as well means "the same".
        billToAddressId: billTo === shipTo ? null : billTo,
        poReference,
        acceptTerms: true,
      },
      csrfToken: form.csrfToken,
      headers: { [IDEMPOTENCY_HEADER]: attempt },
      schema: quoteSchema,
    });
    if (result.status !== 'ok') {
      return declined(server, unticked, result, QUOTE_ACCEPT_MESSAGES, {
        shipToAddressId: 'shipTo',
        billToAddressId: 'billTo',
        acceptTerms: 'terms',
        revisionNo: '',
        contentHash: '',
        expectedOutcome: '',
        [IDEMPOTENCY_HEADER]: '',
      });
    }
    // An attempt that is sent again after its order closed unpaid is answered with the
    // quotation as it is now, open again and accepted by nobody. The page then says so.
    const { accepted } = result.data;
    if (accepted === null) return goTo(page);
    return goTo(
      accepted.order !== null
        ? `/checkout/order/${accepted.order.id}?notice=placed`
        : `${page}?notice=accepted`,
    );
  }

  if (form.intent === 'request-changes') {
    const checked = checkForm(quoteChangesFormSchema, form);
    if (!checked.ok) {
      const { note } = checked.failure.fields;
      return rejected(
        note !== undefined
          ? { ...checked.failure, fields: { note } }
          : failure(form, { message: OUT_OF_DATE }),
      );
    }
    const result = await apiSend(server, {
      method: 'POST',
      path: `${path}/request-changes`,
      body: checked.data,
      csrfToken: form.csrfToken,
      schema: quoteSchema,
    });
    if (result.status !== 'ok') return declined(server, form, result, QUOTE_STEP_MESSAGES);
    return goTo(`${page}?notice=changes-requested`);
  }

  if (form.intent === 'decline') {
    const checked = checkForm(quoteDeclineFormSchema, form);
    if (!checked.ok) {
      const { reason } = checked.failure.fields;
      return rejected(
        reason !== undefined
          ? { ...checked.failure, fields: { reason } }
          : failure(form, { message: OUT_OF_DATE }),
      );
    }
    const result = await apiSend(server, {
      method: 'POST',
      path: `${path}/decline`,
      body: checked.data,
      csrfToken: form.csrfToken,
      schema: quoteSchema,
    });
    if (result.status !== 'ok') return declined(server, form, result, QUOTE_STEP_MESSAGES);
    return goTo(`${page}?notice=declined`);
  }

  if (form.intent === 'withdraw') {
    const result = await apiSend(server, {
      method: 'POST',
      path: `${path}/withdraw`,
      csrfToken: form.csrfToken,
      schema: quoteSchema,
    });
    if (result.status !== 'ok') return declined(server, form, result, QUOTE_STEP_MESSAGES);
    return goTo(`${page}?notice=withdrawn`);
  }

  return rejected(failure(form, { message: 'This form was not recognised. Nothing was changed.' }));
}

/** What an acceptance came to: an order with its own page, or staff who get in touch. */
function AcceptedNote({ accepted }: { accepted: QuoteAccepted }) {
  const { order, shipTo } = accepted;
  return (
    <Section
      title="What you accepted"
      aside={
        <span data-testid="quote-outcome">
          <Badge>{QUOTE_OUTCOME_LABELS[accepted.outcome]}</Badge>
        </span>
      }
    >
      <DetailList
        items={[
          ['Accepted', formatDateTimeIST(accepted.acceptedAt)],
          ['Revision', String(accepted.revisionNo)],
          ...(accepted.poReference !== null
            ? ([['Your purchase-order reference', accepted.poReference]] as const)
            : []),
          ...(order !== null
            ? ([
                ['Order', <span className="font-mono">{order.orderNumber}</span>],
                ['The order now', ORDER_STATUS_LABELS[order.status]],
              ] as const)
            : []),
        ]}
      />
      {order !== null ? (
        <div className="mt-4 space-y-3">
          {order.status === 'pending_payment' ? (
            <>
              <p>
                The order was placed at the prices of the quotation. Accepting charged nothing: the
                order is paid for on its own page.
              </p>
              <ButtonLink to={`/checkout/order/${order.id}`}>Go to the order to pay</ButtonLink>
            </>
          ) : (
            <ButtonLink to={`/account/orders/${order.id}`} variant="secondary">
              See the order
            </ButtonLink>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3" data-testid="assisted-next">
          <p>
            {accepted.reviewHandled
              ? 'The store has recorded that it followed this up with you. No order was placed by accepting, and nothing was charged.'
              : 'No order was placed and nothing was charged. A member of staff gets in touch with you to arrange what you accepted. You do not have to do anything now.'}
          </p>
          {shipTo !== null ? (
            <div>
              <h3 className="text-base font-semibold text-ink-muted">Deliver to</h3>
              <div className="mt-1">
                <AddressBlock address={shipTo} />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Section>
  );
}

/** The quotation in force: its lines, amounts, date, note and terms, as they were sent. */
function CurrentQuotation({ quote }: { quote: Quote }) {
  const revision = quote.currentRevision;
  if (revision === null) {
    return (
      <Section title="The quotation">
        <p data-testid="no-quotation-yet">
          The store has not sent a quotation for this request
          {quote.actions.withdraw ? ' yet' : ''}.
        </p>
      </Section>
    );
  }
  return (
    <Section
      title="The quotation"
      description={`Revision ${revision.revisionNo}, sent ${formatDateIST(revision.publishedAt)}.`}
      aside={
        <Link
          to={quoteRevisionPath(quote.id, revision.revisionNo)}
          className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
        >
          Open to print
        </Link>
      }
    >
      <div className="space-y-5" data-testid="current-quotation">
        <p>
          <span className="text-ink-muted">Can be accepted until the end of </span>
          <span className="font-semibold" data-testid="valid-until">
            {formatDateIST(revision.validUntil)}
          </span>
          <span className="text-ink-muted">, India time.</span>
          {revision.expired ? ' That day has passed.' : ''}
        </p>
        {revision.noteToBuyer !== null ? (
          <Alert tone="info" title="Note from the store">
            <p className="wrap-anywhere whitespace-pre-line">{revision.noteToBuyer}</p>
          </Alert>
        ) : null}
        <QuotedLines lines={revision.lines} />
        <div className="max-w-md">
          <QuoteAmounts totals={revision.totals} delivery={revision.delivery} />
        </div>
        <QuoteTermsText terms={revision.terms} />
      </div>
    </Section>
  );
}

/**
 * One of the buyer's requests for a quotation: where it stands, the quotation in force, what
 * can be done with it now, the request as it was sent, the earlier quotations and the
 * history.
 *
 * Every amount is the server's. The page offers only the steps the server says are possible
 * now, and says before the buyer accepts whether accepting places an order to pay for or
 * hands the matter to staff.
 */
export default function AccountQuote({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, quote: result, addresses, attempt, notice } = loaderData;

  if (result.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          trail={[ACCOUNT_ROOT, QUOTES, { label: TITLE }]}
          title={TITLE}
        />
        <div className="mt-6">
          <ErrorState
            title="This quotation could not be loaded"
            reference={result.status === 'unavailable' ? result.reference : undefined}
            actions={
              <ButtonLink to={QUOTES_PATH} variant="secondary">
                Back to your quotes
              </ButtonLink>
            }
          >
            <p>Nothing about it has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const quote = result.data;
  const { acceptance, actions, currentRevision } = quote;
  const { blocked } = acceptance;
  const revisionNo = currentRevision?.revisionNo ?? null;

  // A refusal is said by its own form. When the step is not possible any more that form is
  // not on the page, and the refusal is said at the top.
  const acceptShown = actions.accept && addresses?.status === 'ok';
  const shown = [
    ...(acceptShown ? ['accept'] : []),
    ...(actions.requestChanges && revisionNo !== null ? ['request-changes'] : []),
    ...(actions.decline && revisionNo !== null ? ['decline'] : []),
  ];
  const topFailure =
    actionData !== undefined && !shown.includes(actionData.intent ?? '') ? actionData : undefined;
  const ended = ['declined', 'expired', 'withdrawn', 'closed'].includes(quote.status);

  return (
    <>
      <PageHeader
        variant="plain"
        trail={[ACCOUNT_ROOT, QUOTES, { label: quote.quoteNumber }]}
        title={`Quotation ${quote.quoteNumber}`}
      >
        <p>Quote this reference if you write to the store about the request.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {topFailure !== undefined ? (
          <div data-testid="quote-refused">
            <Alert tone="danger" role="alert" title={topFailure.message ?? 'That did not work'}>
              {topFailure.reference !== undefined ? (
                <p className="text-sm">
                  Reference: <span className="font-mono wrap-anywhere">{topFailure.reference}</span>
                </p>
              ) : null}
            </Alert>
          </div>
        ) : notice !== null && actionData === undefined ? (
          <Alert tone="success" role="status" title={notice} />
        ) : null}

        <Section
          title="Where it stands"
          aside={
            <span data-testid="quote-status">
              <Badge>{QUOTE_STATUS_LABELS[quote.status]}</Badge>
            </span>
          }
        >
          <p className="max-w-prose">{QUOTE_STATUS_MEANING[quote.status]}</p>
          <div className="mt-3">
            <DetailList
              items={[
                ['Reference', <span className="font-mono">{quote.quoteNumber}</span>],
                ['Asked for', formatDateTimeIST(quote.createdAt)],
                ['Delivery PIN code', quote.deliveryPincode],
                ...(quote.business !== null ? ([['Made for', quote.business.name]] as const) : []),
              ]}
            />
          </div>
          {quote.demo ? (
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <Badge tone="demo">Demo</Badge>
              <span>This request holds sample products or a sample delivery charge.</span>
            </p>
          ) : null}
          {ended ? (
            <p className="mt-4">
              <ButtonLink to={QUOTE_REQUEST_PATH} variant="secondary">
                Send a new request
              </ButtonLink>
            </p>
          ) : null}
        </Section>

        {quote.accepted !== null ? <AcceptedNote accepted={quote.accepted} /> : null}

        <CurrentQuotation quote={quote} />

        {blocked !== null ? (
          <div data-testid="accept-blocked" data-code={blocked.code}>
            <Alert tone="warning" title="This quotation cannot be accepted as things stand">
              <p>{blocked.message}</p>
              <p className="mt-1">{QUOTE_BLOCK_NEXT_STEP[blocked.code]}</p>
              {blocked.code === 'QUOTE_COMPANY_ACCESS' ? (
                <p className="mt-1">
                  <Link
                    to="/account/business"
                    className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
                  >
                    See the company profile
                  </Link>
                </p>
              ) : null}
            </Alert>
          </div>
        ) : null}

        {actions.accept && addresses !== null ? (
          <Section title="Accept the quotation">
            {addresses.status === 'ok' ? (
              <AcceptForm
                // Each reading of the page is a new attempt and a new form: its tick is empty.
                key={attempt}
                quote={quote}
                addresses={addresses.data}
                attempt={attempt}
                csrfToken={csrfToken}
                failed={failureFor(actionData, 'accept')}
              />
            ) : (
              <ErrorState
                heading="h3"
                title="Your addresses could not be loaded"
                reference={addresses.status === 'unavailable' ? addresses.reference : undefined}
              >
                <p>
                  Accepting needs an address to deliver to. Nothing was accepted. Try loading the
                  page again in a moment.
                </p>
              </ErrorState>
            )}
          </Section>
        ) : null}

        {actions.requestChanges && revisionNo !== null ? (
          <Section
            title="Ask for changes"
            description="The store sends a new quotation, and this one stays to read. It cannot be accepted in the meantime."
          >
            <ChangesForm
              key={revisionNo}
              revisionNo={revisionNo}
              csrfToken={csrfToken}
              failed={failureFor(actionData, 'request-changes')}
            />
          </Section>
        ) : null}

        {actions.decline && revisionNo !== null ? (
          <Section
            title="Decline"
            description="Ends the request without an order. A declined quotation cannot be opened again."
          >
            <DeclineForm
              key={revisionNo}
              revisionNo={revisionNo}
              csrfToken={csrfToken}
              failed={failureFor(actionData, 'decline')}
            />
          </Section>
        ) : null}

        <Section
          title="What you asked for"
          description="As it was sent. How each size is sold now is said beside it."
        >
          <QuoteRequestLines items={quote.items} />
          {quote.note !== null ? (
            <div className="mt-4 border-t border-border pt-3">
              <h3 className="text-base font-semibold text-ink-muted">Your note</h3>
              <p className="mt-1 max-w-prose wrap-anywhere whitespace-pre-line">{quote.note}</p>
            </div>
          ) : null}
        </Section>

        {quote.revisions.length > 0 ? (
          <Section
            title="Quotations sent"
            description="Every one the store sent for this request, newest first."
          >
            <QuoteRevisionList quoteId={quote.id} revisions={quote.revisions} />
          </Section>
        ) : null}

        <Section title="What has happened" description="Each step, oldest first.">
          <QuoteHistory entries={quote.history} />
        </Section>

        {actions.withdraw ? (
          <Section
            title="Withdraw the request"
            description="If you do not need a quotation any more. A withdrawn request cannot be opened again."
          >
            <ActionButton csrfToken={csrfToken} intent="withdraw">
              Withdraw request
            </ActionButton>
          </Section>
        ) : null}
      </div>
    </>
  );
}
