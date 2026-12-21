import {
  addBusinessMemberRequestSchema,
  adminBusinessSchema,
  BUSINESS_TYPE_LABELS,
  idParamSchema,
  type AdminBusiness,
  type BusinessDecision,
  type BusinessMember,
  type BusinessStatus,
} from '@app/contracts';
import { data } from 'react-router';
import { BusinessStatusPill } from '~/components/account/business-status';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { Textarea, TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet, apiSend } from '~/lib/api.server';
import { emailFormSchema, reviewFormSchema, reviewNoteFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatDateIST, formatDateTimeIST, formatPhone } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-business';

const LIST = { label: 'Businesses', to: '/admin/businesses' };

/** What staff may decide from each status, with the words on the button. */
const DECISIONS: Record<BusinessStatus, readonly { decision: BusinessDecision; label: string }[]> =
  {
    submitted: [
      { decision: 'approve', label: 'Approve' },
      { decision: 'reject', label: 'Send back for changes' },
    ],
    approved: [{ decision: 'suspend', label: 'Suspend' }],
    suspended: [{ decision: 'reinstate', label: 'Reinstate' }],
    rejected: [],
  };

const DECIDED: Record<BusinessDecision, string> = {
  approve: 'The business has been approved. Its members are now business buyers.',
  reject: 'The application has been sent back. The applicant can correct it and send it again.',
  suspend: 'The business has been suspended. Its members are no longer business buyers.',
  reinstate: 'The business has been reinstated. Its members are business buyers again.',
};

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Business | Back office', indexable: false });
}

/** The id from the address bar, or "not found" when it is not an id at all. */
function businessIdOf(params: { id?: string }): string {
  const id = idParamSchema.safeParse(params.id);
  if (!id.success) notFound();
  return id.data;
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_sales');
  const business = await apiGet(
    server,
    `/admin/businesses/${businessIdOf(params)}`,
    adminBusinessSchema,
  );
  if (business.status === 'not_found') notFound();
  return data({ csrfToken, business }, { status: business.status === 'ok' ? 200 : 503 });
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_sales');
  const base = `/admin/businesses/${businessIdOf(params)}`;
  const form = await readForm(request);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'review': {
      const checked = checkForm(reviewFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/review`,
        body: checked.data,
        csrfToken,
        schema: adminBusinessSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, DECIDED[checked.data.decision]);
    }
    case 'add-member': {
      const checked = checkForm(addBusinessMemberRequestSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/members`,
        body: checked.data,
        csrfToken,
        schema: adminBusinessSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The account has been added as a buyer for this business.');
    }
    case 'remove-member': {
      const userId = idParamSchema.safeParse(form.fields.userId);
      if (!userId.success) {
        return rejected(failure(form, { message: 'This form was not recognised.' }));
      }
      const result = await apiSend(server, {
        method: 'DELETE',
        path: `${base}/members/${userId.data}`,
        csrfToken,
        schema: adminBusinessSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The member has been removed from this business.');
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

function membersColumns(csrfToken: string): readonly Column<BusinessMember>[] {
  return [
    { key: 'name', header: 'Name', rowHeader: true, cell: (member) => member.fullName },
    {
      key: 'email',
      header: 'Email address',
      cell: (member) => <span className="wrap-anywhere">{member.email}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      nowrap: true,
      cell: (member) => (member.role === 'owner' ? 'Owner (applicant)' : 'Buyer'),
    },
    { key: 'since', header: 'Since', nowrap: true, cell: (member) => formatDateIST(member.since) },
    {
      key: 'remove',
      header: 'Remove',
      cell: (member) =>
        member.role === 'owner' ? (
          <span className="text-ink-muted">Cannot be removed</span>
        ) : (
          <ActionButton
            csrfToken={csrfToken}
            intent="remove-member"
            fields={{ userId: member.userId }}
          >
            Remove<span className="sr-only"> {member.fullName}</span>
          </ActionButton>
        ),
    },
  ];
}

function Details({ business }: { business: AdminBusiness }) {
  return (
    <DetailList
      items={[
        ['Registered name', business.legalName],
        ['Trading name', business.tradeName],
        ['Kind of organisation', BUSINESS_TYPE_LABELS[business.businessType]],
        [
          'GSTIN',
          business.gstin === null ? null : <span className="font-mono">{business.gstin}</span>,
        ],
        ['Contact number', formatPhone(business.contactPhone)],
        ['Application sent', formatDateTimeIST(business.submittedAt)],
        [
          'Last decision',
          business.reviewedAt === null ? null : formatDateTimeIST(business.reviewedAt),
        ],
        ['Note of the last decision', business.reviewNote],
      ]}
    />
  );
}

export default function AdminBusinessPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, business } = loaderData;
  const review = useFormKit(reviewNoteFormSchema, {
    failure: failureFor(actionData, 'review'),
    accepted: acceptedFor(actionData, 'review'),
  });
  const addMember = useFormKit(emailFormSchema, {
    failure: failureFor(actionData, 'add-member'),
    accepted: acceptedFor(actionData, 'add-member'),
  });
  const removeFailure = failureFor(actionData, 'remove-member');

  if (business.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Business' }]}
          title="Business"
        />
        <div className="mt-6">
          <ErrorState
            title="This business could not be loaded"
            reference={business.status === 'unavailable' ? business.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const record = business.data;
  const decisions = DECISIONS[record.status];
  const memberMessage =
    successFor(actionData, 'add-member') ?? successFor(actionData, 'remove-member');

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: record.legalName }]}
        title={record.legalName}
        labels={<BusinessStatusPill status={record.status} />}
      />

      <div className="mt-6 space-y-6">
        <Section title="Details given by the applicant">
          <Details business={record} />
          <p className="mt-3 max-w-prose text-sm text-ink-muted">
            The GSTIN has the right form and check character. That does not show that it is
            registered or that it belongs to the applicant: check it against the GST portal before
            approving.
          </p>
        </Section>

        <Section
          title="Decision"
          description="The note is sent to the applicant by email, shown in their account and kept in the audit log."
        >
          {successFor(actionData, 'review') !== undefined ? (
            <div className="mb-4">
              <Alert tone="success" role="status" title={successFor(actionData, 'review') ?? ''} />
            </div>
          ) : null}
          {decisions.length === 0 ? (
            <p className="max-w-prose">
              This application was sent back for changes. It returns to "Waiting for review" when
              the applicant sends it again; there is nothing to decide until then.
            </p>
          ) : (
            <ValidatedForm
              kit={review}
              csrfToken={csrfToken}
              intent="review"
              labels={{ note: 'Note' }}
            >
              <Textarea
                label="Note"
                hint="What was checked, or what the applicant needs to correct. At least 5 characters."
                maxLength={500}
                {...review.field('note')}
              />
              <FormActions>
                {decisions.map(({ decision, label }, index) => (
                  <SubmitButton
                    key={decision}
                    name="decision"
                    value={decision}
                    variant={index === 0 ? 'primary' : 'secondary'}
                  >
                    {label}
                  </SubmitButton>
                ))}
              </FormActions>
            </ValidatedForm>
          )}
        </Section>

        <Section
          title="Members"
          description="Accounts that buy for this business. They count as business buyers only while the business is verified."
        >
          {memberMessage !== undefined ? (
            <div className="mb-4">
              <Alert tone="success" role="status" title={memberMessage} />
            </div>
          ) : null}
          {removeFailure !== undefined ? (
            <div className="mb-4">
              <Alert
                tone="danger"
                role="alert"
                title={removeFailure.message ?? 'The member could not be removed'}
              />
            </div>
          ) : null}
          <DataTable
            caption={`${record.members.length} ${record.members.length === 1 ? 'member' : 'members'}`}
            columns={membersColumns(csrfToken)}
            rows={record.members}
            rowKey={(member) => member.userId}
            empty="This business has no members."
          />

          <h3 className="mt-6 text-lg">Add a buyer</h3>
          <p className="mt-1 mb-4 max-w-prose text-ink-muted">
            The person must already have an account with a confirmed email address, and must not
            belong to another business.
          </p>
          <ValidatedForm
            kit={addMember}
            csrfToken={csrfToken}
            intent="add-member"
            labels={{ email: 'Email address of the account' }}
          >
            <TextInput
              label="Email address of the account"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="off"
              {...addMember.field('email')}
            />
            <FormActions>
              <SubmitButton variant="secondary">Add as buyer</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </Section>
      </div>
    </>
  );
}
