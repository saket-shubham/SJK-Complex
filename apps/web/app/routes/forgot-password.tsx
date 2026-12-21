import { acceptedResponseSchema } from '@app/contracts';
import { NarrowPage } from '~/components/layout/narrow-page';
import { ButtonLink } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { apiSend } from '~/lib/api.server';
import { emailFormSchema } from '~/lib/form-schemas';
import { failureFor, successFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected, success } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/forgot-password';

const TITLE = 'Forgotten password';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: 'Ask for an email with a link to choose a new password.',
    indexable: false,
  });
}

export async function loader({ context }: Route.LoaderArgs) {
  const session = await requireSession(context.get(serverContext));
  return { csrfToken: session.csrfToken };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);
  const checked = checkForm(emailFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'POST',
    path: '/auth/password/forgot',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: acceptedResponseSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);

  // Deliberately the same answer for every address.
  return success(
    form,
    'If that address has an account, an email with a link is on its way. The link works for 30 minutes and can be used once.',
  );
}

export default function ForgotPassword({ loaderData, actionData }: Route.ComponentProps) {
  const kit = useFormKit(emailFormSchema, { failure: failureFor(actionData) });
  const sent = successFor(actionData);

  if (sent !== undefined) {
    return (
      <NarrowPage title="Check your email" trail={[{ label: TITLE }]}>
        <Alert tone="success" role="status" title="Request received">
          <p>{sent}</p>
        </Alert>
        <p>
          <ButtonLink to="/login" variant="secondary">
            Back to sign in
          </ButtonLink>
        </p>
      </NarrowPage>
    );
  }

  return (
    <NarrowPage
      title={TITLE}
      trail={[{ label: 'Sign in', to: '/login' }, { label: TITLE }]}
      intro={
        <p>
          Enter the email address of your account and we will send a link to choose a new password.
        </p>
      }
    >
      <ValidatedForm kit={kit} csrfToken={loaderData.csrfToken} labels={{ email: 'Email address' }}>
        <TextInput
          label="Email address"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          {...kit.field('email')}
        />
        <FormActions>
          <SubmitButton>Send the link</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </NarrowPage>
  );
}
