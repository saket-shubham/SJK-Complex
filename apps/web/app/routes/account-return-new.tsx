import {
  RETURN_REASON_LABELS,
  RETURN_REASONS,
  returnRequestSchema,
  returnSchema,
  type Order,
  type OrderLine,
} from '@app/contracts';
import { data } from 'react-router';
import { LineIdentity, packsText, unitPriceText } from '~/components/checkout/order-parts';
import { ButtonLink } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { Select, Textarea, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { getOrder } from '~/lib/cart.server';
import { returnFormSchema, returnQuantityField } from '~/lib/form-schemas';
import type { FormFailure } from '~/lib/form-state';
import { formatDateTimeIST } from '~/lib/format';
import { checkForm, failure, readForm, refused, rejected } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/account-return-new';

const TITLE = 'Return goods';
const RETURNS = { label: 'Returns', to: '/account/returns' };
const TRAIL = [ACCOUNT_ROOT, RETURNS, { label: TITLE }];

/**
 * A refusal here says that the order is not what the form shows any more (the time is up,
 * or part of it was returned in the meantime), so the page is read again beside the reason.
 */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** The order the address names. Text that is not an order's reference is "not found". */
function orderIn(request: Request): string | undefined {
  return new URL(request.url).searchParams.get('order') ?? undefined;
}

/** The lines of an order that a return may still be asked for. */
function returnableLines(order: Order): OrderLine[] {
  return order.lines.filter((line) => line.returnableQuantity > 0);
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  // Somebody else's order is "not found", exactly like one that does not exist.
  const order = await getOrder(server, orderIn(request));
  if (order.status === 'not_found') notFound();
  return data({ csrfToken, order }, { status: order.status === 'ok' ? 200 : 503 });
}

/**
 * Asks for a return. The form names lines of the order and packs of each, with a reason and
 * a note. It names no amount: what the goods are worth, and whether they can go back at all,
 * is the server's to say. The form is checked against the order as the server has it now.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const order = await getOrder(server, orderIn(request));
  if (order.status === 'not_found') notFound();
  const form = await readForm(request);

  if (order.status !== 'ok') {
    return data(
      failure(form, {
        message: 'The order could not be read just now. Nothing was sent. Try again.',
        reference: order.reference,
      }),
      { status: 503 },
    );
  }
  const lines = returnableLines(order.data);
  if (lines.length === 0) {
    return data(
      failure(form, {
        message: 'Nothing of this order can be returned any more. Nothing was sent.',
      }),
      { status: 409 },
    );
  }

  const checked = checkForm(returnFormSchema(lines), form);
  if (!checked.ok) return rejected(checked.failure);
  // What the form came to is what the API takes; its own schema has the last word here.
  const body = returnRequestSchema.safeParse(checked.data);
  if (!body.success) {
    return rejected(
      failure(form, { message: 'This form could not be read. Nothing was sent. Try again.' }),
    );
  }

  const result = await apiSend(server, {
    method: 'POST',
    // The order's own id, as the API sent it.
    path: `/me/orders/${order.data.id}/returns`,
    body: body.data,
    csrfToken: form.csrfToken,
    schema: returnSchema,
  });
  if (result.status !== 'ok') {
    // The API names a line by its place in the list that was sent; the form by its number.
    const rename: Record<string, string> = { lines: '' };
    body.data.lines.forEach((line, index) => {
      const field = returnQuantityField(line.lineNo);
      rename[`lines.${index}`] = field;
      rename[`lines.${index}.quantity`] = field;
      rename[`lines.${index}.lineNo`] = field;
    });
    return refused(server, form, result, { rename });
  }
  return goTo('/account/returns?notice=requested');
}

function ReturnForm({
  order,
  lines,
  csrfToken,
  failed,
}: {
  order: Order;
  lines: readonly OrderLine[];
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  const kit = useFormKit(returnFormSchema(lines), {
    failure: failed,
    values: Object.fromEntries(lines.map((line) => [returnQuantityField(line.lineNo), '0'])),
  });
  const labels: Record<string, string> = { reason: 'Reason', note: 'Note' };
  for (const line of lines) {
    labels[returnQuantityField(line.lineNo)] = `Packs to return of ${line.sku}`;
  }

  return (
    <ValidatedForm kit={kit} csrfToken={csrfToken} labels={labels}>
      <ul className="divide-y divide-border" data-testid="returnable-lines">
        {lines.map((line) => (
          <li key={line.lineNo} className="grid gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <div className="min-w-0">
              <LineIdentity line={line} />
              <p className="mt-1 text-sm text-ink-muted">
                Ordered: {packsText(line.quantity)} at {unitPriceText(line)}
              </p>
            </div>
            <TextInput
              label={
                lines.length === 1 ? 'Packs to return' : `Packs to return, line ${line.lineNo}`
              }
              hint={`From 0 to ${line.returnableQuantity}. Leave at 0 to keep this line.`}
              type="number"
              inputMode="numeric"
              min={0}
              max={line.returnableQuantity}
              step={1}
              {...kit.field(returnQuantityField(line.lineNo))}
            />
          </li>
        ))}
      </ul>

      <div className="max-w-md">
        <Select label="Reason" {...kit.field('reason')}>
          <option value="">Choose a reason</option>
          {RETURN_REASONS.map((reason) => (
            <option key={reason} value={reason}>
              {RETURN_REASON_LABELS[reason]}
            </option>
          ))}
        </Select>
      </div>
      <Textarea
        label="Note"
        optional
        hint="Anything the store should know: what is wrong, or what arrived instead. At most 500 characters."
        maxLength={500}
        {...kit.field('note')}
      />

      <p className="text-sm text-ink-muted">
        The store decides about each request, and its answer appears under Returns in your account.
        What is refunded for goods that come back is their value at the prices of the order; the
        delivery charge is not part of it.
      </p>
      <FormActions>
        <SubmitButton>Ask for the return</SubmitButton>
        <ButtonLink to={`/account/orders/${order.id}`} variant="secondary">
          Back to the order
        </ButtonLink>
      </FormActions>
    </ValidatedForm>
  );
}

/**
 * Asking to return goods of one delivered order.
 *
 * The form offers only the lines the server says can still go back, each up to the number
 * of packs the server allows. It sends line numbers and quantities and nothing that is an
 * amount. Where nothing can be returned the page says so and has no form.
 */
export default function AccountReturnNew({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, order } = loaderData;

  if (order.status !== 'ok') {
    return (
      <>
        <PageHeader variant="plain" trail={TRAIL} title={TITLE} />
        <div className="mt-6">
          <ErrorState
            title="The order could not be loaded"
            reference={order.status === 'unavailable' ? order.reference : undefined}
            actions={
              <ButtonLink to="/account/orders" variant="secondary">
                Back to your orders
              </ButtonLink>
            }
          >
            <p>Nothing was sent. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const placed = order.data;
  const lines = returnableLines(placed);
  const failed = actionData !== undefined && !actionData.ok ? actionData : undefined;

  return (
    <>
      <PageHeader variant="plain" trail={TRAIL} title={TITLE}>
        <p>
          From order <span className="font-mono">{placed.orderNumber}</span>.
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {lines.length === 0 ? (
          <>
            {failed !== undefined ? (
              <Alert tone="danger" role="alert" title={failed.message ?? 'That did not work'} />
            ) : null}
            <div data-testid="nothing-returnable">
              <Alert tone="info" title="Nothing of this order can be returned">
                <p>
                  A return can be asked for only for goods that were delivered, within the time
                  shown on the order, and only for packs that have not been returned already.
                </p>
                <p className="mt-3">
                  <ButtonLink to={`/account/orders/${placed.id}`} variant="secondary">
                    Back to the order
                  </ButtonLink>
                </p>
              </Alert>
            </div>
          </>
        ) : (
          <Section
            title="What do you want to return?"
            description={
              placed.returnWindowEndsAt !== null
                ? `A return can be asked for until ${formatDateTimeIST(placed.returnWindowEndsAt)}.`
                : undefined
            }
          >
            <ReturnForm
              // What can still go back decides the boxes: after a refusal the form shows it.
              key={lines.map((line) => `${line.lineNo}:${line.returnableQuantity}`).join(',')}
              order={placed}
              lines={lines}
              csrfToken={csrfToken}
              failed={failed}
            />
          </Section>
        )}
      </div>
    </>
  );
}
