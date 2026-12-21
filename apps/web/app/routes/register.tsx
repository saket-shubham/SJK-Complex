import { acceptedResponseSchema, PASSWORD_MIN_LENGTH } from '@app/contracts';
import { Link } from 'react-router';
import { NarrowPage } from '~/components/layout/narrow-page';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { registerFormSchema } from '~/lib/form-schemas';
import { failureFor, successFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected, success } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { AFTER_SIGN_IN } from '~/site/navigation';
import type { Route } from './+types/register';

const TITLE = 'Create an account';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: 'Create an account to keep delivery addresses and apply for a business account.',
    indexable: false,
  });
}

export async function loader({ context }: Route.LoaderArgs) {
  const session = await requireSession(context.get(serverContext));
  if (session.authenticated && !session.mfaPending) goTo(AFTER_SIGN_IN);
  return { csrfToken: session.csrfToken };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);
  const checked = checkForm(registerFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'POST',
    path: '/auth/register',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: acceptedResponseSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);

  // The same words whether or not the address already had an account: the page must not
  // tell a stranger who is registered here. The email itself says which it is.
  return success(
    form,
    'We have sent an email to the address you gave. Open the link in it within 24 hours to finish creating your account.',
  );
}

export default function Register({ loaderData, actionData }: Route.ComponentProps) {
  const kit = useFormKit(registerFormSchema, { failure: failureFor(actionData) });
  const sent = successFor(actionData);

  if (sent !== undefined) {
    return (
      <NarrowPage title="Check your email" trail={[{ label: TITLE }]}>
        <Alert tone="success" role="status" title="One more step">
          <p>{sent}</p>
        </Alert>
        <p className="text-ink-muted">
          Nothing after a few minutes? Look in the spam folder, or{' '}
          <Link to="/verify-email" className={TEXT_LINK}>
            ask for the link again
          </Link>
          .
        </p>
        <p>
          <ButtonLink to="/login" variant="secondary">
            Go to sign in
          </ButtonLink>
        </p>
      </NarrowPage>
    );
  }

  return (
    <NarrowPage
      title={TITLE}
      intro={
        <p>
          An account keeps your delivery addresses and lets a company apply for a business account.
          This is a demonstration build: orders are not taken yet.
        </p>
      }
    >
      <ValidatedForm
        kit={kit}
        csrfToken={loaderData.csrfToken}
        labels={{ fullName: 'Full name', email: 'Email address', password: 'Password' }}
      >
        <TextInput label="Full name" autoComplete="name" {...kit.field('fullName')} />
        <TextInput
          label="Email address"
          hint="We send a link to this address to confirm that it is yours."
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          {...kit.field('email')}
        />
        <TextInput
          label="Password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters. A few unrelated words make a good one.`}
          type="password"
          autoComplete="new-password"
          {...kit.field('password')}
        />
        <FormActions>
          <SubmitButton>Create account</SubmitButton>
        </FormActions>
      </ValidatedForm>

      <p className="border-t border-border pt-4">
        Already have an account?{' '}
        <Link to="/login" className={TEXT_LINK}>
          Sign in
        </Link>
      </p>
    </NarrowPage>
  );
}
