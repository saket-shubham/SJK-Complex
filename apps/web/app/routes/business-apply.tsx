import { businessSchema, myBusinessResponseSchema } from '@app/contracts';
import { BUSINESS_LABELS, BusinessFields } from '~/components/account/business-form';
import { NarrowPage } from '~/components/layout/narrow-page';
import { ButtonLink } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { goTo, unavailable } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { businessFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireSession, requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/business-apply';

const TITLE = 'Apply for a business account';
const PATH = '/business/apply';
const NEXT = `?next=${encodeURIComponent(PATH)}`;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description:
      'Give the details of your company and ask for it to be verified as a business buyer. Every application is checked by a member of staff.',
    indexable: false,
  });
}

/**
 * Open to everyone, because the footer links here: a visitor who is not signed in reads what
 * applying involves and is offered sign-in. The form itself is for a signed-in person whose
 * account does not belong to a business yet.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const session = await requireSession(server);
  if (!session.authenticated) return { signedIn: false as const };
  if (session.mfaPending) goTo(`/login/code${NEXT}`);

  const mine = await apiGet(server, '/me/business', myBusinessResponseSchema);
  if (mine.status !== 'ok') unavailable(server.requestId);
  if (mine.data.business !== null) goTo('/account/business');
  return { signedIn: true as const, csrfToken: session.csrfToken };
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);
  const checked = checkForm(businessFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'POST',
    path: '/business-applications',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: businessSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo('/account/business?notice=sent');
}

function HowItWorks() {
  return (
    <section aria-labelledby="how-heading">
      <h2 id="how-heading" className="text-2xl">
        How it works
      </h2>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>You give the registered details of the business.</li>
        <li>
          A member of our staff checks them. Nothing is approved automatically, and a GSTIN that
          merely looks right is not proof.
        </li>
        <li>
          You are told the decision by email and in your account. Until the business is approved,
          your account works as a personal account.
        </li>
      </ol>
    </section>
  );
}

export default function BusinessApply({ loaderData, actionData }: Route.ComponentProps) {
  const kit = useFormKit(businessFormSchema, { failure: failureFor(actionData) });
  const intro = (
    <p>For companies, contractors and institutions that buy hardware for their own work.</p>
  );
  const trail = [{ label: 'Business purchasing', to: '/business' }, { label: 'Apply' }];

  if (!loaderData.signedIn) {
    return (
      <NarrowPage title={TITLE} intro={intro} trail={trail}>
        <Alert tone="info" title="Sign in to apply">
          <p>
            A business account belongs to a person who can be contacted about it. Sign in, or create
            an account first, and you will come back to this page.
          </p>
        </Alert>
        <div className="flex flex-wrap gap-3">
          <ButtonLink to={`/login${NEXT}`}>Sign in</ButtonLink>
          <ButtonLink to="/register" variant="secondary">
            Create an account
          </ButtonLink>
        </div>
        <HowItWorks />
      </NarrowPage>
    );
  }

  return (
    <NarrowPage title={TITLE} intro={intro} trail={trail}>
      <HowItWorks />
      <section aria-labelledby="details-heading" className="space-y-4">
        <h2 id="details-heading" className="text-2xl">
          Business details
        </h2>
        <ValidatedForm kit={kit} csrfToken={loaderData.csrfToken} labels={BUSINESS_LABELS}>
          <BusinessFields kit={kit} />
          <FormActions>
            <SubmitButton>Send application</SubmitButton>
          </FormActions>
        </ValidatedForm>
      </section>
    </NarrowPage>
  );
}
