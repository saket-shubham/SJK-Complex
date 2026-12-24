import { sessionResponseSchema } from '@app/contracts';
import { Link } from 'react-router';
import { NarrowPage } from '~/components/layout/narrow-page';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { mergeCartAfterSignIn } from '~/lib/cart.server';
import { signInFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { carryNext, landingFor, nextOf, requireSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/login';

const TITLE = 'Sign in';

/** What other pages can ask this one to say when they send a visitor here. */
const NOTICES: Record<string, { tone: 'success' | 'info'; title: string; text: string }> = {
  verified: {
    tone: 'success',
    title: 'Your email address is confirmed',
    text: 'Sign in to start using your account.',
  },
  'password-changed': {
    tone: 'success',
    title: 'Your password has been changed',
    text: 'Sign in with the new password. Every other device has been signed out.',
  },
  'signed-out': {
    tone: 'success',
    title: 'You have signed out',
    text: 'Sign in again whenever you need your account.',
  },
  'session-ended': {
    tone: 'info',
    title: 'Your session has ended',
    text: 'Sign in again to carry on. Nothing you had saved is lost.',
  },
};

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: 'Sign in with your email address and password to reach your account.',
    indexable: false,
  });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const session = await requireSession(context.get(serverContext));
  const next = nextOf(request);
  // Somebody who is already signed in has no use for this page.
  if (session.authenticated) {
    goTo(session.mfaPending ? carryNext('/login/code', next) : landingFor(request, session.user));
  }

  const notice = new URL(request.url).searchParams.get('notice') ?? '';
  return { csrfToken: session.csrfToken, notice: NOTICES[notice] ?? null };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);
  const checked = checkForm(signInFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'POST',
    path: '/auth/session',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: sessionResponseSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);

  const next = nextOf(request);
  if (result.data.mfaPending) return goTo(carryNext('/login/code', next));
  // What the visitor put in a cart before signing in comes with them.
  await mergeCartAfterSignIn(server);
  return goTo(landingFor(request, result.data.user));
}

export default function Login({ loaderData, actionData }: Route.ComponentProps) {
  const kit = useFormKit(signInFormSchema, { failure: failureFor(actionData) });
  const { notice } = loaderData;

  return (
    <NarrowPage title={TITLE} intro={<p>Use the email address and password of your account.</p>}>
      {notice !== null && actionData === undefined ? (
        <Alert tone={notice.tone} title={notice.title} role="status">
          <p>{notice.text}</p>
        </Alert>
      ) : null}

      <ValidatedForm
        kit={kit}
        csrfToken={loaderData.csrfToken}
        labels={{ email: 'Email address', password: 'Password' }}
      >
        <TextInput
          label="Email address"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          {...kit.field('email')}
        />
        <TextInput
          label="Password"
          type="password"
          autoComplete="current-password"
          {...kit.field('password')}
        />
        <FormActions>
          <SubmitButton>Sign in</SubmitButton>
        </FormActions>
      </ValidatedForm>

      <ul className="space-y-1 border-t border-border pt-4">
        <li>
          <Link to="/forgot-password" className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
            Forgotten your password?
          </Link>
        </li>
        <li>
          <Link to="/verify-email" className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
            Send the email confirmation link again
          </Link>
        </li>
        <li>
          <Link to="/register" className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
            Create an account
          </Link>
        </li>
      </ul>
    </NarrowPage>
  );
}
