import { data } from 'react-router';
import { QuoteAmounts, QuotedLines, QuoteTermsText } from '~/components/quotes/quote-parts';
import { ButtonLink } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { PrintButton } from '~/components/ui/print-button';
import { DetailList } from '~/components/ui/section';
import { formatDateIST } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { quotePath, QUOTES_PATH } from '~/lib/quotes';
import { getQuoteRevision } from '~/lib/quotes.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { SITE_NAME } from '~/lib/site';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-quote-revision';

const TITLE = 'Quotation';
const QUOTES = { label: 'Quotes', to: QUOTES_PATH };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Quotation document', indexable: false });
}

/** A revision that was not sent, and one of somebody else's quotation, are "not found". */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const document = await getQuoteRevision(server, params.id, params.revisionNo);
  if (document.status === 'not_found') notFound();
  // The id passed its check in `getQuoteRevision`, or the answer would be "not found".
  return data(
    { document, back: quotePath(params.id) },
    { status: document.status === 'ok' ? 200 : 503 },
  );
}

/**
 * One quotation as a document to read and print. It holds what the store sent and never
 * changes. Whether it can still be accepted is said above it, and accepting is done on the
 * request's own page.
 */
export default function AccountQuoteRevision({ loaderData }: Route.ComponentProps) {
  const { document, back } = loaderData;

  if (document.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          trail={[ACCOUNT_ROOT, QUOTES, { label: TITLE }]}
          title={TITLE}
        />
        <div className="mt-6">
          <ErrorState
            title="The quotation could not be loaded"
            reference={document.status === 'unavailable' ? document.reference : undefined}
            actions={
              <ButtonLink to={back} variant="secondary">
                Back to the request
              </ButtonLink>
            }
          >
            <p>Nothing about it has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const { quote, revision, current } = document.data;
  const name = `Revision ${revision.revisionNo}`;

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          variant="plain"
          trail={[ACCOUNT_ROOT, QUOTES, { label: quote.quoteNumber, to: back }, { label: name }]}
          title={`${TITLE}, ${name.toLowerCase()}`}
        >
          <p>A copy of what the store sent. It does not change afterwards.</p>
        </PageHeader>
      </div>

      <div className="mt-6 flex flex-wrap gap-3 print:hidden">
        <PrintButton />
        <ButtonLink to={back} variant="secondary">
          Back to the request
        </ButtonLink>
      </div>

      {!current ? (
        <div className="mt-6" data-testid="revision-replaced">
          <Alert tone="warning" title="This quotation was replaced by a newer one">
            <p>It cannot be accepted. The one in force is on the request’s page.</p>
          </Alert>
        </div>
      ) : revision.expired ? (
        <div className="mt-6" data-testid="revision-expired">
          <Alert tone="warning" title="The date of this quotation has passed">
            <p>It could be accepted until the end of {formatDateIST(revision.validUntil)}.</p>
          </Alert>
        </div>
      ) : null}

      <article
        aria-labelledby="quotation-number"
        data-testid="quotation-document"
        className="mt-6 space-y-6 rounded-lg border border-border bg-surface p-4 sm:p-6 print:mt-0 print:border-0 print:p-0"
      >
        <header className="border-b border-border pb-4">
          <p className="text-sm text-ink-muted">{SITE_NAME}</p>
          <h2 id="quotation-number" className="mt-1 text-2xl wrap-anywhere">
            Quotation <span className="font-mono">{quote.quoteNumber}</span>, {name.toLowerCase()}
          </h2>
          <p className="mt-2 font-semibold" data-testid="not-a-tax-invoice">
            This is a quotation. It is not a tax invoice.
          </p>
          {revision.demo ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <Badge tone="demo">Demo</Badge>
              <span>
                This quotation holds sample products, sample prices or a sample delivery charge.
              </span>
            </p>
          ) : null}
        </header>

        <DetailList
          items={[
            ['Reference', <span className="font-mono">{quote.quoteNumber}</span>],
            ['Revision', String(revision.revisionNo)],
            ['Sent', formatDateIST(revision.publishedAt)],
            [
              'Can be accepted until',
              `The end of ${formatDateIST(revision.validUntil)}, India time`,
            ],
            ...(quote.business !== null ? ([['Made for', quote.business.name]] as const) : []),
            ['Delivery PIN code', quote.deliveryPincode],
            ['Asked for', formatDateIST(quote.createdAt)],
          ]}
        />
        <p className="text-sm text-ink-muted">
          “{SITE_NAME}” is the name the store trades under on this site. It is not a legal name.
        </p>

        <section aria-labelledby="quotation-lines">
          <h3 id="quotation-lines" className="text-xl">
            What is quoted
          </h3>
          <div className="mt-2">
            <QuotedLines lines={revision.lines} />
          </div>
        </section>

        <section aria-labelledby="quotation-amounts" className="max-w-md">
          <h3 id="quotation-amounts" className="text-xl">
            Amounts
          </h3>
          <div className="mt-2">
            <QuoteAmounts totals={revision.totals} delivery={revision.delivery} />
          </div>
        </section>

        {revision.noteToBuyer !== null ? (
          <section aria-labelledby="quotation-note">
            <h3 id="quotation-note" className="text-xl">
              Note from the store
            </h3>
            <p className="mt-2 max-w-prose wrap-anywhere whitespace-pre-line">
              {revision.noteToBuyer}
            </p>
          </section>
        ) : null}

        <QuoteTermsText terms={revision.terms} />
      </article>
    </>
  );
}
