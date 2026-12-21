import {
  addressInputSchema,
  addressListResponseSchema,
  addressSchema,
  idParamSchema,
  MAX_ADDRESSES,
  type Address,
} from '@app/contracts';
import { data } from 'react-router';
import { AddressBlock } from '~/components/account/address-form';
import { ButtonLink } from '~/components/ui/button';
import { Alert, Badge, EmptyState, ErrorState } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { apiGet, apiSend } from '~/lib/api.server';
import { goTo } from '~/lib/answers';
import { failure, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-addresses';

const TITLE = 'Addresses';
const TRAIL = [ACCOUNT_ROOT, { label: TITLE }];

const NOTICES: Record<string, string> = {
  added: 'The address has been added.',
  saved: 'The address has been saved.',
  deleted: 'The address has been deleted.',
  default: 'Your default address has been changed.',
};

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const addresses = await apiGet(server, '/me/addresses', addressListResponseSchema);
  const notice = NOTICES[new URL(request.url).searchParams.get('notice') ?? ''] ?? null;
  return data({ csrfToken, addresses, notice }, { status: addresses.status === 'ok' ? 200 : 503 });
}

/**
 * The buttons on the list: make an address the default for deliveries or for billing. The
 * API has no call for only that, so the address is read and saved again with the mark set.
 * Reading it by id is safe: the API finds an address only in the signed-in person's own list.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);

  const id = idParamSchema.safeParse(form.fields.id);
  const mark =
    form.intent === 'default-shipping'
      ? { isDefaultShipping: true }
      : form.intent === 'default-billing'
        ? { isDefaultBilling: true }
        : null;
  if (!id.success || mark === null) {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }

  const current = await apiGet(server, `/me/addresses/${id.data}`, addressSchema);
  if (current.status !== 'ok') {
    return rejected(
      failure(form, {
        message:
          current.status === 'not_found'
            ? 'That address is no longer in your list.'
            : 'The address could not be read just now. Please try again in a moment.',
      }),
    );
  }

  const result = await apiSend(server, {
    method: 'PUT',
    path: `/me/addresses/${id.data}`,
    body: addressInputSchema.parse({ ...current.data, ...mark }),
    csrfToken: form.csrfToken,
    schema: addressSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo('/account/addresses?notice=default');
}

function AddressCard({ address, csrfToken }: { address: Address; csrfToken: string }) {
  const fields = { id: address.id };
  return (
    <li className="flex flex-col rounded-lg border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl">{address.label ?? 'Address'}</h2>
        {address.isDefaultShipping ? <Badge>Default for deliveries</Badge> : null}
        {address.isDefaultBilling ? <Badge>Default for billing</Badge> : null}
      </div>
      <div className="mt-2">
        <AddressBlock address={address} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2 pt-1">
        <ButtonLink to={`/account/addresses/${address.id}`} variant="secondary">
          Change<span className="sr-only"> {address.label ?? address.line1}</span>
        </ButtonLink>
        {!address.isDefaultShipping ? (
          <ActionButton csrfToken={csrfToken} intent="default-shipping" fields={fields}>
            Use for deliveries<span className="sr-only"> : {address.label ?? address.line1}</span>
          </ActionButton>
        ) : null}
        {!address.isDefaultBilling ? (
          <ActionButton csrfToken={csrfToken} intent="default-billing" fields={fields}>
            Use for billing<span className="sr-only"> : {address.label ?? address.line1}</span>
          </ActionButton>
        ) : null}
      </div>
    </li>
  );
}

export default function AccountAddresses({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, addresses, notice } = loaderData;
  // The action answers only when a button's request was refused.
  const failed = actionData;
  const items = addresses.status === 'ok' ? addresses.data.items : [];
  const full = items.length >= MAX_ADDRESSES;

  return (
    <>
      <PageHeader variant="plain" trail={TRAIL} title={TITLE}>
        <p>Where orders are delivered and who is billed. You can keep up to {MAX_ADDRESSES}.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {failed !== undefined ? (
          <Alert tone="danger" role="alert" title={failed.message ?? 'That did not work'} />
        ) : notice !== null ? (
          <Alert tone="success" role="status" title={notice} />
        ) : null}

        {addresses.status !== 'ok' ? (
          <ErrorState
            title="Your addresses could not be loaded"
            reference={addresses.status === 'unavailable' ? addresses.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : items.length === 0 ? (
          <EmptyState
            icon="home"
            title="No addresses yet"
            actions={<ButtonLink to="/account/addresses/new">Add an address</ButtonLink>}
          >
            <p>Add one now and it will be ready at the checkout.</p>
          </EmptyState>
        ) : (
          <>
            {full ? (
              <p className="text-ink-muted">
                You have {MAX_ADDRESSES} addresses, which is the most an account can keep. Delete
                one to add another.
              </p>
            ) : (
              <p>
                <ButtonLink to="/account/addresses/new">Add an address</ButtonLink>
              </p>
            )}
            <ul className="grid gap-4 md:grid-cols-2">
              {items.map((address) => (
                <AddressCard key={address.id} address={address} csrfToken={csrfToken} />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
