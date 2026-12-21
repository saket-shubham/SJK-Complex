import {
  acceptedResponseSchema,
  doneResponseSchema,
  mailTokenSchema,
  verifyEmailRequestSchema,
} from '@app/contracts';
import { NarrowPage } from '~/components/layout/narrow-page';
import { Alert } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { emailFormSchema } from '~/lib/form-schemas';
import { failureFor, successFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected, success } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/verify-email';

const TITLE = 'Confirm your email address';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return [
    ...pageMeta(siteOf(matches), { title: TITLE, indexable: false }),
    // The address of this page can hold the secret from the email. It must not travel to
    // another site as the "referrer" when the visitor follows a link away from here.
    { name: 'referrer', content: 'no-referrer' },
  ];
}

/**
 * The page the confirmation link in the email opens.
 *
 * Opening it confirms nothing: the visitor presses a button, which sends a form. Mail
 * scanners and link previews open every link in a message; if opening were enough, they
 * would use the link up before its owner got to it.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const session = await requireSession(context.get(serverContext));
  const token = mailTokenSchema.safeParse(new URL(request.url).searchParams.get('token'));
  return { csrfToken: session.csrfToken, token: token.success ? token.data : null };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);

  if (form.intent === 'confirm') {
    const checked = checkForm(verifyEmailRequestSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const result = await apiSend(server, {
      method: 'POST',
      path: '/auth/verify-email',
      body: checked.data,
      csrfToken: form.csrfToken,
      schema: doneResponseSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return goTo('/login?notice=verified');
  }

  const checked = checkForm(emailFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: '/auth/resend-verification',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: acceptedResponseSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return success(
    form,
    'If that address has an account that is waiting to be confirmed, a link is on its way. If one was sent in the last minute, use that one. A link works for 24 hours, and only the newest one works.',
  );
}

export default function VerifyEmail({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, token } = loaderData;
  const confirmFailed = failureFor(actionData, 'confirm');
  const resendKit = useFormKit(emailFormSchema, { failure: failureFor(actionData, 'resend') });
  const resent = successFor(actionData, 'resend');
  // The link itself was refused (expired, used, or cut short), as opposed to the form.
  const linkRefused =
    confirmFailed?.code === 'LINK_EXPIRED' || confirmFailed?.fields.token !== undefined;
  const canConfirm = token !== null && !linkRefused && resent === undefined;

  return (
    <NarrowPage title={TITLE}>
      {canConfirm ? (
        <div className="space-y-4">
          <p className="text-lg">Press the button to confirm that this email address is yours.</p>
          <ActionButton csrfToken={csrfToken} intent="confirm" fields={{ token }} variant="primary">
            Confirm email address
          </ActionButton>
        </div>
      ) : null}

      {confirmFailed !== undefined ? (
        <Alert
          tone="danger"
          role="alert"
          title={linkRefused ? 'This link could not be used' : 'That did not work'}
        >
          <p>
            {confirmFailed.message ??
              confirmFailed.fields.token ??
              'The link is not complete. Open it again from the email.'}
          </p>
        </Alert>
      ) : null}

      {resent !== undefined ? (
        <Alert tone="success" role="status" title="Check your email">
          <p>{resent}</p>
        </Alert>
      ) : null}

      {!canConfirm && resent === undefined ? (
        <section aria-labelledby="resend-heading" className="space-y-4">
          <h2 id="resend-heading" className="text-2xl">
            Send the link again
          </h2>
          <p className="text-ink-muted">
            Enter the email address you registered with. If the account has not been confirmed yet,
            we will send a new link.
          </p>
          <ValidatedForm
            kit={resendKit}
            csrfToken={csrfToken}
            intent="resend"
            action="/verify-email"
            labels={{ email: 'Email address' }}
          >
            <TextInput
              label="Email address"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              {...resendKit.field('email')}
            />
            <FormActions>
              <SubmitButton>Send a new link</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </section>
      ) : null}
    </NarrowPage>
  );
}
