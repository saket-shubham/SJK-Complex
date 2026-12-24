import { quoteSchema } from '@app/contracts';
import { data } from 'react-router';
import { NarrowPage } from '~/components/layout/narrow-page';
import { QuoteTermsText } from '~/components/quotes/quote-parts';
import { QuoteRequestForm } from '~/components/quotes/request-form';
import { ButtonLink } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { getCart } from '~/lib/cart.server';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { quoteRequestFormSchema, requestFieldNames, rowsSent } from '~/lib/quote-forms';
import {
  QUOTE_REQUEST_PATH,
  quotePath,
  quoteRequestHref,
  readRequestChoices,
  REQUEST_ROWS,
  type PrefilledLine,
} from '~/lib/quotes';
import { getQuoteRules } from '~/lib/quotes.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { addressOf, requireSession, requireUser, safeNext } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/bulk-quote';

const TITLE = 'Request a bulk quote';
const TRAIL = [{ label: 'Business purchasing', to: '/business' }, { label: TITLE }];

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description:
      'Send one list of what you need, by product code or in your own words, and get one quotation to accept or decline in your account.',
    indexable: false,
  });
}

/** What came of filling the form in from the cart, for the note above it. */
interface CartNote {
  state: 'filled' | 'empty' | 'unavailable';
  /** Lines that were left out: no longer sold, or more than a request may have. */
  leftOut: number;
  reference: string | null;
}

/**
 * Open to everyone, because the header links here: a visitor who is not signed in reads how
 * it works and is offered sign-in, and comes back to this address with what it fills in.
 *
 * Filling in from a product page (`?sku=`) or from the cart (`?from=cart`) only reads: the
 * cart is as it was, and nothing is sent until the form is.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const session = await requireSession(server);
  const next = encodeURIComponent(safeNext(addressOf(request), QUOTE_REQUEST_PATH));
  if (!session.authenticated) return { signedIn: false as const, next };
  if (session.mfaPending) goTo(`/login/code?next=${next}`);

  const rules = await getQuoteRules(server);
  if (rules.status !== 'ok') {
    return data({ signedIn: true as const, csrfToken: session.csrfToken, rules }, { status: 503 });
  }

  const { maxLines } = rules.data;
  const choices = readRequestChoices(new URL(request.url).searchParams, maxLines);
  // A code of the store's sample products begins with DEMO-.
  let prefilled: PrefilledLine[] = choices.skus.map((sku) => ({
    sku,
    quantity: '',
    name: null,
    demo: sku.startsWith('DEMO-'),
  }));
  let cartNote: CartNote | null = null;
  if (choices.fromCart) {
    const cart = await getCart(server);
    if (cart.status !== 'ok') {
      cartNote = {
        state: 'unavailable',
        leftOut: 0,
        reference: cart.status === 'unavailable' ? cart.reference : null,
      };
    } else {
      const sold = cart.data.lines.filter((line) => line.issue !== 'NO_LONGER_SOLD');
      const lines = sold.map((line) => ({
        sku: line.sku,
        quantity: String(line.quantity),
        name: line.title,
        demo: line.demo,
      }));
      const others = prefilled.filter((line) => !lines.some((entry) => entry.sku === line.sku));
      prefilled = [...lines, ...others].slice(0, maxLines);
      const used = Math.min(lines.length, maxLines);
      cartNote = {
        state: used > 0 ? 'filled' : 'empty',
        leftOut: cart.data.lines.length - used,
        reference: null,
      };
    }
  }

  const rows = Math.max(choices.rows, prefilled.length);
  return data(
    {
      signedIn: true as const,
      csrfToken: session.csrfToken,
      rules,
      prefilled,
      cartNote,
      rows,
      moreRows:
        rows < maxLines
          ? quoteRequestHref({ ...choices, rows: Math.min(rows + REQUEST_ROWS, maxLines) })
          : null,
    },
    { status: cartNote?.state === 'unavailable' ? 503 : 200 },
  );
}

/**
 * Sends the request. It names sizes or items, packs and a place, and nothing that is an
 * amount. The API knows for whom it is made and whether each code is one of the store's; its
 * complaint about a line goes beside the row the line was typed in.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);
  const checked = checkForm(quoteRequestFormSchema(rowsSent(form.fields)), form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'POST',
    path: '/quotes',
    body: checked.data.request,
    csrfToken: form.csrfToken,
    schema: quoteSchema,
  });
  if (result.status !== 'ok') {
    return refused(server, form, result, {
      rename: requestFieldNames(checked.data.rows),
      messages: {
        RATE_LIMITED:
          'Too many requests were sent in a short time. This one was not sent. Wait a few minutes and send it again.',
      },
    });
  }
  return goTo(`${quotePath(result.data.id)}?notice=sent`);
}

function HowItWorks() {
  return (
    <section aria-labelledby="how-heading">
      <h2 id="how-heading" className="text-2xl">
        How it works
      </h2>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>
          You send a list: product codes, or descriptions of items you cannot find, with the number
          of packs of each and the PIN code for delivery.
        </li>
        <li>
          A member of staff prepares a quotation with a price for each line and the last day on
          which you can accept it. You are sent an email when it is ready.
        </li>
        <li>
          You accept it, ask for changes or decline it in your account. Asking costs nothing and
          orders nothing.
        </li>
      </ol>
    </section>
  );
}

function FilledFromCart({ note }: { note: CartNote }) {
  if (note.state === 'unavailable') {
    return (
      <Alert tone="warning" title="Your cart could not be read just now">
        <p>
          The form below is empty. Fill it in by hand, or load the page again in a moment.
          {note.reference !== null ? ` Reference: ${note.reference}.` : ''}
        </p>
      </Alert>
    );
  }
  const left =
    note.leftOut > 0
      ? ` ${note.leftOut === 1 ? 'One line was' : `${note.leftOut} lines were`} left out: no longer sold, or more than one request may have.`
      : '';
  return note.state === 'filled' ? (
    <Alert tone="info" title="Filled in from your cart">
      <p>
        Change the packs to what you need. Your cart stays as it is.
        {left}
      </p>
    </Alert>
  ) : (
    <Alert tone="info" title="Your cart has nothing to fill in">
      <p>Give the product codes or describe the items below.{left}</p>
    </Alert>
  );
}

/** The request for a quotation, or, before signing in, how asking for one works. */
export default function BulkQuote({ loaderData, actionData }: Route.ComponentProps) {
  const intro = (
    <p>One list of what you need, one quotation to review, instead of buying item by item.</p>
  );

  if (!loaderData.signedIn) {
    return (
      <NarrowPage title={TITLE} intro={intro} trail={TRAIL}>
        <Alert tone="info" title="Sign in to ask for a quotation">
          <p>
            The quotation is sent to your account, where you accept or decline it. Sign in, or
            create an account first, and you will come back to this page.
          </p>
        </Alert>
        <div className="flex flex-wrap gap-3">
          <ButtonLink to={`/login?next=${loaderData.next}`}>Sign in</ButtonLink>
          <ButtonLink to="/register" variant="secondary">
            Create an account
          </ButtonLink>
        </div>
        <HowItWorks />
      </NarrowPage>
    );
  }

  if (!('rows' in loaderData)) {
    const { rules } = loaderData;
    return (
      <NarrowPage title={TITLE} intro={intro} trail={TRAIL}>
        <ErrorState
          title="The request form could not be loaded"
          reference={rules.status === 'unavailable' ? rules.reference : undefined}
        >
          <p>Nothing was sent. Try loading the page again in a moment.</p>
        </ErrorState>
        <HowItWorks />
      </NarrowPage>
    );
  }

  const { csrfToken, rules, prefilled, cartNote, rows, moreRows } = loaderData;
  return (
    <NarrowPage title={TITLE} intro={intro} trail={TRAIL}>
      <HowItWorks />
      <section aria-labelledby="request-heading" className="space-y-4">
        <h2 id="request-heading" className="text-2xl">
          What you need
        </h2>
        {cartNote !== null ? <FilledFromCart note={cartNote} /> : null}
        <QuoteRequestForm
          // Other lines to start with are another form; more rows are the same one, so what
          // was typed stays.
          key={prefilled.map((line) => `${line.sku}:${line.quantity}`).join(',')}
          rows={rows}
          rules={rules.data}
          prefilled={prefilled}
          moreRows={moreRows}
          csrfToken={csrfToken}
          failed={failureFor(actionData)}
        />
      </section>
      <section aria-labelledby="terms-heading">
        <h2 id="terms-heading" className="text-2xl">
          The terms a quotation carries
        </h2>
        <div className="mt-3">
          <QuoteTermsText terms={rules.data.terms} />
        </div>
      </section>
    </NarrowPage>
  );
}
