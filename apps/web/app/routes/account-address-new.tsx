import { addressSchema } from '@app/contracts';
import { ADDRESS_LABELS, AddressFields } from '~/components/account/address-form';
import { ButtonLink } from '~/components/ui/button';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { addressFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { phoneForInput } from '~/lib/format';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser, safeNext } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-address-new';

const TITLE = 'Add an address';
const LIST = '/account/addresses';

/**
 * Where the visitor goes when the address is saved, and when they give up. The checkout
 * sends a buyer here with `?next=/checkout`; anything that is not a path on this site is
 * ignored, and the list of addresses is where they go.
 */
function backTo(request: Request): string {
  return safeNext(new URL(request.url).searchParams.get('next'), LIST);
}
const TRAIL = [ACCOUNT_ROOT, { label: 'Addresses', to: '/account/addresses' }, { label: 'Add' }];

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    indexable: false,
  });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, csrfToken } = await requireUser(context.get(serverContext), request);
  // Most people add their own address first, so the form starts with their own name.
  return {
    csrfToken,
    fullName: user.fullName,
    phone: phoneForInput(user.phone),
    back: backTo(request),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);
  const checked = checkForm(addressFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'POST',
    path: '/me/addresses',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: addressSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  const back = backTo(request);
  return goTo(back === LIST ? `${LIST}?notice=added` : back);
}

export default function AccountAddressNew({ loaderData, actionData }: Route.ComponentProps) {
  const kit = useFormKit(addressFormSchema, {
    failure: failureFor(actionData),
    values: { fullName: loaderData.fullName, phone: loaderData.phone },
  });

  return (
    <>
      <PageHeader variant="plain" trail={TRAIL} title={TITLE}>
        <p>The store delivers within India only.</p>
      </PageHeader>
      <div className="mt-6 max-w-2xl">
        <Section title="Address">
          <ValidatedForm kit={kit} csrfToken={loaderData.csrfToken} labels={ADDRESS_LABELS}>
            <AddressFields kit={kit} />
            <FormActions>
              <SubmitButton>Save address</SubmitButton>
              <ButtonLink to={loaderData.back} variant="secondary">
                Cancel
              </ButtonLink>
            </FormActions>
          </ValidatedForm>
        </Section>
      </div>
    </>
  );
}
