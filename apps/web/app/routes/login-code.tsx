import { sessionResponseSchema } from '@app/contracts';
import { NarrowPage } from '~/components/layout/narrow-page';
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
import { mergeCartAfterSignIn } from '~/lib/cart.server';
import { codeFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { carryNext, landingFor, nextOf, requireSession } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/login-code';

const TITLE = 'Enter your sign-in code';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/**
 * The second step of signing in, for an account that uses two-step sign-in. It is reached
 * only with a session whose password was accepted and whose code is still owed.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const session = await requireSession(context.get(serverContext));
  const next = nextOf(request);
  if (!session.authenticated) goTo(carryNext('/login', next));
  if (!session.mfaPending) goTo(landingFor(request, session.user));
  return { csrfToken: session.csrfToken };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  const form = await readForm(request);
  const checked = checkForm(codeFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'POST',
    path: '/auth/session/mfa',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: sessionResponseSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  // Signing in is complete now: what was in the visitor's cart comes with them.
  await mergeCartAfterSignIn(server);
  return goTo(landingFor(request, result.data.user));
}

export default function LoginCode({ loaderData, actionData }: Route.ComponentProps) {
  const kit = useFormKit(codeFormSchema, { failure: failureFor(actionData) });

  return (
    <NarrowPage
      title={TITLE}
      trail={[{ label: 'Sign in', to: '/login' }, { label: 'Code' }]}
      intro={
        <p>
          Your password was accepted. Open your authenticator app and enter the 6-digit code it
          shows for this site.
        </p>
      }
    >
      <ValidatedForm kit={kit} csrfToken={loaderData.csrfToken} labels={{ code: 'Code' }}>
        <TextInput
          label="Code"
          hint="Six digits. A new one appears every 30 seconds."
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          {...kit.field('code')}
        />
        <FormActions>
          <SubmitButton>Finish signing in</SubmitButton>
        </FormActions>
      </ValidatedForm>

      <div className="border-t border-border pt-4">
        <p className="text-ink-muted">
          Not you, or no access to the app? Cancel and start again. An administrator can reset
          two-step sign-in for a member of staff.
        </p>
        <div className="mt-3">
          <ActionButton csrfToken={loaderData.csrfToken} action="/logout">
            Cancel signing in
          </ActionButton>
        </div>
      </div>
    </NarrowPage>
  );
}
