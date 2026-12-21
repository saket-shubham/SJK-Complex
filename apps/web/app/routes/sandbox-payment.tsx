import {
  SIMULATOR_OUTCOME_LABELS,
  SIMULATOR_OUTCOMES,
  simulatorOutcomeResultSchema,
  simulatorSessionRefSchema,
  type SimulatorOutcome,
} from '@app/contracts';
import { data } from 'react-router';
import { ButtonLink } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { simulatorOutcomeFormSchema } from '~/lib/form-schemas';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import { checkForm, failure, readForm, refused, rejected } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { checkedPaymentReturn } from '~/lib/orders';
import { getSimulatorSession } from '~/lib/orders.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { getSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/sandbox-payment';

const TITLE = 'Payment simulator';
const TRAIL = [{ label: TITLE }];

/** Where the page sends somebody when the API names no page of this site it knows. */
const ORDERS = '/account/orders';

/**
 * A refusal here says that the page was used already or that the attempt is over, so the
 * page is read again and shows that.
 */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description:
      'A stand-in for a payment provider’s page. It asks for no card or bank details and moves no money.',
    indexable: false,
  });
}

/**
 * The page is found by the reference in its address, as a provider's own page would be: it
 * asks nobody to sign in. A reference that is not one, or that the API does not know, is
 * "not found". So is every reference where the simulator is not the store's provider.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  // The session is asked for the token the page's buttons carry, signed in or not.
  const [session, simulated] = await Promise.all([
    getSession(server),
    getSimulatorSession(server, params.ref),
  ]);
  if (simulated.status === 'not_found') notFound();

  return data(
    {
      csrfToken: session.status === 'ok' ? session.data.csrfToken : null,
      simulated,
      // Never the API's own text: the address is built again from the order's reference.
      back:
        simulated.status === 'ok'
          ? (checkedPaymentReturn(simulated.data.returnTo) ?? ORDERS)
          : ORDERS,
    },
    { status: session.status === 'ok' && simulated.status === 'ok' ? 200 : 503 },
  );
}

/**
 * The one change this page makes: it tells the simulated provider which outcome to report.
 * The store learns of it from the provider's signed message, not from this page. The buyer
 * is then sent back to the store's payment result page, and only to that page.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const ref = simulatorSessionRefSchema.safeParse(params.ref);
  if (!ref.success) notFound();
  const form = await readForm(request);

  const checked = checkForm(simulatorOutcomeFormSchema, form);
  if (form.intent !== 'outcome' || !checked.ok) {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }
  const result = await apiSend(server, {
    method: 'POST',
    path: `/payments/simulator/sessions/${ref.data}/outcome`,
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: simulatorOutcomeResultSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo(checkedPaymentReturn(result.data.returnTo) ?? ORDERS);
}

/** What a button says: the outcome, and for the late one how late the report is sent. */
function outcomeLabel(outcome: SimulatorOutcome, lateSeconds: number): string {
  const label = SIMULATOR_OUTCOME_LABELS[outcome];
  if (outcome !== 'success_late') return label;
  return `${label} (${lateSeconds} ${lateSeconds === 1 ? 'second' : 'seconds'} late)`;
}

/**
 * The payment simulator's page. It stands where a payment provider's own page would: the
 * buyer arrives from "Pay now" and leaves for the store's payment result page.
 *
 * It asks for no card, bank or personal details, and no money moves. In place of paying, the
 * visitor chooses what the simulated provider reports to the store, which is how every
 * outcome a real provider can produce is tried. The page marks nothing as paid itself.
 */
export default function SandboxPaymentPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, simulated, back } = loaderData;
  const header = (
    <PageHeader trail={TRAIL} title={TITLE} labels={<Badge tone="demo">Demo</Badge>}>
      <p>This page stands in for a payment provider’s page. No money moves.</p>
    </PageHeader>
  );

  if (simulated.status !== 'ok' || csrfToken === null) {
    return (
      <>
        {header}
        <div className="page-width mt-8">
          <ErrorState
            title="The payment simulator could not be loaded"
            reference={simulated.status === 'unavailable' ? simulated.reference : undefined}
            actions={
              <ButtonLink to={ORDERS} variant="secondary">
                Go to your orders
              </ButtonLink>
            }
          >
            <p>Nothing was paid and nothing has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const session = simulated.data;
  const backLabel = back === ORDERS ? 'Go to your orders' : 'Back to the store';

  return (
    <>
      {header}
      <div className="page-width mt-8">
        <div className="max-w-3xl space-y-6">
          <div data-testid="simulator-notice">
            <Alert tone="warning" title="This is a payment simulator">
              <p>
                It stands in for a payment provider’s page while the store is a demonstration. It
                asks for no card or bank details, and no money moves. In place of paying, you choose
                what the simulated provider reports to the store.
              </p>
            </Alert>
          </div>

          {actionData !== undefined && !actionData.ok ? (
            <Alert tone="danger" role="alert" title={actionData.message ?? 'That did not work'} />
          ) : null}

          <Section title="The payment">
            <DetailList
              items={[
                ['Order reference', <span className="font-mono">{session.orderNumber}</span>],
                [
                  'Amount',
                  <span data-testid="simulator-amount">{formatMoney(session.amount)}</span>,
                ],
                ['This page can be used until', formatDateTimeIST(session.expiresAt)],
              ]}
            />
          </Section>

          {session.state === 'open' ? (
            <Section
              title="Choose what the provider reports"
              description="Each button is one outcome a payment provider can produce. The store hears of it from the simulated provider, as it would from a real one, and you are taken back to the store."
            >
              <ul className="space-y-3" data-testid="simulator-outcomes">
                {SIMULATOR_OUTCOMES.map((outcome) => (
                  <li key={outcome}>
                    <ActionButton
                      csrfToken={csrfToken}
                      intent="outcome"
                      fields={{ outcome }}
                      variant={outcome === 'success' ? 'primary' : 'secondary'}
                    >
                      {outcomeLabel(outcome, session.lateSeconds)}
                    </ActionButton>
                  </li>
                ))}
              </ul>
            </Section>
          ) : (
            <div data-testid="simulator-closed">
              <Alert tone="info" title="This payment page has been used">
                <p>
                  An outcome was chosen here already, or the attempt is over. Nothing more can be
                  done on this page. The store’s own page says where the payment stands.
                </p>
                <p className="mt-3">
                  <ButtonLink to={back} variant="secondary">
                    {backLabel}
                  </ButtonLink>
                </p>
              </Alert>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
