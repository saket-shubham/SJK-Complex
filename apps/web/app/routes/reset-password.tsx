import {
  doneResponseSchema,
  mailTokenSchema,
  PASSWORD_MIN_LENGTH,
  resetPasswordRequestSchema,
} from '@app/contracts';
import { NarrowPage } from '~/components/layout/narrow-page';
import { ButtonLink } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { newPasswordFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/reset-password';

const TITLE = 'Choose a new password';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return [
    ...pageMeta(siteOf(matches), { title: TITLE, indexable: false }),
    // The address of this page holds the secret from the email. It must not travel to
    // another site as the "referrer".
    { name: 'referrer', content: 'no-referrer' },
  ];
}

/** The page the password link in the email opens. The link is used up only by the form. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const session = await requireSession(context.get(serverContext));
  const token = mailTokenSchema.safeParse(new URL(request.url).searchParams.get('token'));
  return { csrfToken: session.csrfToken, token: token.success ? token.data : null };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);
  const checked = checkForm(resetPasswordRequestSchema, form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'POST',
    path: '/auth/password/reset',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: doneResponseSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo('/login?notice=password-changed');
}

export default function ResetPassword({ loaderData, actionData }: Route.ComponentProps) {
  const failed = failureFor(actionData);
  const kit = useFormKit(newPasswordFormSchema, { failure: failed });
  const { csrfToken, token } = loaderData;
  // The link itself was refused (expired, used, or cut short), not the new password.
  const linkRefused =
    token === null || failed?.code === 'LINK_EXPIRED' || failed?.fields.token !== undefined;

  if (linkRefused) {
    return (
      <NarrowPage title={TITLE}>
        <Alert tone="danger" role="alert" title="This link could not be used">
          <p>
            {failed?.message ??
              failed?.fields.token ??
              'The link is not complete, has expired or has already been used.'}
          </p>
        </Alert>
        <p>
          <ButtonLink to="/forgot-password">Ask for a new link</ButtonLink>
        </p>
      </NarrowPage>
    );
  }

  return (
    <NarrowPage
      title={TITLE}
      intro={
        <p>After this you will be signed out everywhere and can sign in with the new password.</p>
      }
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} labels={{ password: 'New password' }}>
        <input type="hidden" name="token" value={token} readOnly />
        <TextInput
          label="New password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters. A few unrelated words make a good one.`}
          type="password"
          autoComplete="new-password"
          {...kit.field('password')}
        />
        <FormActions>
          <SubmitButton>Change password</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </NarrowPage>
  );
}
