import { doneResponseSchema } from '@app/contracts';
import { NarrowPage } from '~/components/layout/narrow-page';
import { ButtonLink } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { failureFor } from '~/lib/form-state';
import { readForm, refused } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/logout';

const TITLE = 'Sign out';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/**
 * Signing out is a form, sent by the "Sign out" buttons of the account menu and the back
 * office. This page is what a visitor sees when that form could not be accepted (it had been
 * open too long), or when they type the address: a button to press. A link that signed
 * people out just by being opened could be planted on any other site.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const session = await requireSession(context.get(serverContext));
  if (!session.authenticated) goTo('/login');
  return { csrfToken: session.csrfToken };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);
  const result = await apiSend(server, {
    method: 'DELETE',
    path: '/auth/session',
    csrfToken: form.csrfToken,
    schema: doneResponseSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo('/login?notice=signed-out');
}

export default function Logout({ loaderData, actionData }: Route.ComponentProps) {
  const failed = failureFor(actionData);

  return (
    <NarrowPage title={TITLE}>
      {failed !== undefined ? (
        <Alert tone="danger" role="alert" title="You are still signed in">
          <p>{failed.message ?? 'Signing out did not work. Please try again.'}</p>
        </Alert>
      ) : (
        <p className="text-lg">You are signed in. Sign out of this device?</p>
      )}
      <div className="flex flex-wrap gap-3">
        <ActionButton csrfToken={loaderData.csrfToken} variant="primary">
          Sign out
        </ActionButton>
        <ButtonLink to="/account" variant="secondary">
          Stay signed in
        </ButtonLink>
      </div>
    </NarrowPage>
  );
}
