import { BUSINESS_TYPE_LABELS, businessSchema, myBusinessResponseSchema } from '@app/contracts';
import { data } from 'react-router';
import {
  BUSINESS_LABELS,
  BusinessFields,
  businessValues,
} from '~/components/account/business-form';
import { BUSINESS_STATUS_MEANING, BusinessStatusPill } from '~/components/account/business-status';
import { BusinessQuoteLinks } from '~/components/quotes/business-parts';
import { ButtonLink } from '~/components/ui/button';
import { Alert, EmptyState, ErrorState } from '~/components/ui/feedback';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { businessFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { formatDateIST, formatPhone } from '~/lib/format';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-business';

const TITLE = 'Company profile';
const TRAIL = [ACCOUNT_ROOT, { label: TITLE }];

const NOTICES: Record<string, string> = {
  sent: 'Your application has been sent. We will email you when it has been checked.',
  saved: 'Your changes have been saved and sent for review.',
};

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const mine = await apiGet(server, '/me/business', myBusinessResponseSchema);
  const notice = NOTICES[new URL(request.url).searchParams.get('notice') ?? ''] ?? null;
  return data({ csrfToken, mine, notice }, { status: mine.status === 'ok' ? 200 : 503 });
}

/** The owner corrects an application that is waiting for review or was sent back. */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);
  const checked = checkForm(businessFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);

  const result = await apiSend(server, {
    method: 'PUT',
    path: '/me/business',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: businessSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo('/account/business?notice=saved');
}

export default function AccountBusiness({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, mine, notice } = loaderData;
  const business = mine.status === 'ok' ? mine.data.business : null;
  const kit = useFormKit(businessFormSchema, {
    failure: failureFor(actionData),
    ...(business !== null ? { values: businessValues(business) } : {}),
  });

  const header = (
    <PageHeader variant="plain" trail={TRAIL} title={TITLE}>
      <p>The company your account buys for, and whether it has been verified.</p>
    </PageHeader>
  );

  if (mine.status !== 'ok') {
    return (
      <>
        {header}
        <div className="mt-6">
          <ErrorState
            title="Your company details could not be loaded"
            reference={mine.status === 'unavailable' ? mine.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  if (business === null) {
    return (
      <>
        {header}
        <div className="mt-6">
          <EmptyState
            icon="business"
            title="Your account is a personal account"
            actions={<ButtonLink to="/business/apply">Apply for a business account</ButtonLink>}
          >
            <p>Buying for a company? Apply, and a member of our staff will check the details.</p>
          </EmptyState>
        </div>
      </>
    );
  }

  const isOwner = mine.data.membershipRole === 'owner';
  const editable = isOwner && (business.status === 'submitted' || business.status === 'rejected');

  return (
    <>
      {header}
      <div className="mt-6 space-y-6">
        {notice !== null && actionData === undefined ? (
          <Alert tone="success" role="status" title={notice} />
        ) : null}

        <Section title={business.legalName} aside={<BusinessStatusPill status={business.status} />}>
          <p className="max-w-prose">{BUSINESS_STATUS_MEANING[business.status]}</p>
          {business.reviewNote !== null ? (
            <div className="mt-4">
              <Alert
                tone={business.status === 'approved' ? 'info' : 'warning'}
                title="Note from our staff"
              >
                <p className="whitespace-pre-line">{business.reviewNote}</p>
              </Alert>
            </div>
          ) : null}
          <div className="mt-4">
            <DetailList
              items={[
                ['Registered name', business.legalName],
                ['Trading name', business.tradeName],
                ['Kind of organisation', BUSINESS_TYPE_LABELS[business.businessType]],
                ['GSTIN', business.gstin],
                ['Contact number', formatPhone(business.contactPhone)],
                ['Application sent', formatDateIST(business.submittedAt)],
                [
                  'Last decision',
                  business.reviewedAt === null ? null : formatDateIST(business.reviewedAt),
                ],
                ['Your role', isOwner ? 'Owner: you applied for this business' : 'Buyer'],
                [
                  'Business buyer terms',
                  mine.data.pricingAudience === 'business'
                    ? 'Apply to your account'
                    : 'Do not apply to your account',
                ],
              ]}
            />
          </div>
        </Section>

        {business.status === 'approved' ? (
          <Section
            title="Quotations"
            description="For larger orders: send one list of what you need, and the store answers with a quotation made for this business."
          >
            <BusinessQuoteLinks />
          </Section>
        ) : null}

        {editable ? (
          <Section
            title={business.status === 'rejected' ? 'Correct and send again' : 'Change the details'}
            description={
              business.status === 'rejected'
                ? 'Saving sends the application back for review.'
                : 'You can correct the details while the application is waiting for review.'
            }
          >
            <ValidatedForm kit={kit} csrfToken={csrfToken} labels={BUSINESS_LABELS}>
              <BusinessFields kit={kit} />
              <FormActions>
                <SubmitButton>
                  {business.status === 'rejected' ? 'Save and send again' : 'Save changes'}
                </SubmitButton>
              </FormActions>
            </ValidatedForm>
          </Section>
        ) : (
          <p className="max-w-prose text-ink-muted">
            {isOwner
              ? 'The details of a business that has been decided on cannot be changed here.'
              : 'Only the person who applied for the business can change its details.'}
          </p>
        )}
      </div>
    </>
  );
}
