import { addressSchema, doneResponseSchema, idParamSchema } from '@app/contracts';
import { data } from 'react-router';
import { ADDRESS_LABELS, AddressFields, addressValues } from '~/components/account/address-form';
import { ButtonLink } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { addressFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-address-edit';

const TITLE = 'Change an address';
const TRAIL = [ACCOUNT_ROOT, { label: 'Addresses', to: '/account/addresses' }, { label: 'Change' }];

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** The id from the address bar, or "not found" when it is not an id at all. */
function addressIdOf(params: { id?: string }): string {
  const id = idParamSchema.safeParse(params.id);
  if (!id.success) notFound();
  return id.data;
}

/**
 * Somebody else's address id gives "not found", exactly like an id that does not exist: the
 * API looks for an address only among the signed-in person's own.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const address = await apiGet(server, `/me/addresses/${addressIdOf(params)}`, addressSchema);
  if (address.status === 'not_found') notFound();
  return data({ csrfToken, address }, { status: address.status === 'ok' ? 200 : 503 });
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const path = `/me/addresses/${addressIdOf(params)}`;
  const form = await readForm(request);

  if (form.intent === 'delete') {
    const result = await apiSend(server, {
      method: 'DELETE',
      path,
      csrfToken: form.csrfToken,
      schema: doneResponseSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return goTo('/account/addresses?notice=deleted');
  }

  const checked = checkForm(addressFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'PUT',
    path,
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: addressSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo('/account/addresses?notice=saved');
}

export default function AccountAddressEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, address } = loaderData;
  const deleteFailure = failureFor(actionData, 'delete');
  const kit = useFormKit(addressFormSchema, {
    failure: failureFor(actionData, 'save'),
    ...(address.status === 'ok' ? { values: addressValues(address.data) } : {}),
  });

  return (
    <>
      <PageHeader variant="plain" trail={TRAIL} title={TITLE} />
      <div className="mt-6 max-w-2xl space-y-6">
        {address.status !== 'ok' ? (
          <ErrorState
            title="This address could not be loaded"
            reference={address.status === 'unavailable' ? address.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <Section title={address.data.label ?? 'Address'}>
              <ValidatedForm kit={kit} csrfToken={csrfToken} intent="save" labels={ADDRESS_LABELS}>
                <AddressFields kit={kit} />
                <FormActions>
                  <SubmitButton>Save changes</SubmitButton>
                  <ButtonLink to="/account/addresses" variant="secondary">
                    Cancel
                  </ButtonLink>
                </FormActions>
              </ValidatedForm>
            </Section>

            <Section
              title="Delete this address"
              description="It is removed from your account straight away."
            >
              {deleteFailure !== undefined ? (
                <div className="mb-4">
                  <Alert
                    tone="danger"
                    role="alert"
                    title={deleteFailure.message ?? 'The address could not be deleted'}
                  />
                </div>
              ) : null}
              <ActionButton csrfToken={csrfToken} intent="delete">
                Delete address
              </ActionButton>
            </Section>
          </>
        )}
      </div>
    </>
  );
}
