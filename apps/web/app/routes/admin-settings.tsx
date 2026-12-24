import {
  doneResponseSchema,
  idParamSchema,
  STAFF_ROLE_LABELS,
  STAFF_ROLES,
  staffListResponseSchema,
  staffMemberSchema,
  type StaffMember,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { ListSearch } from '~/components/admin/lists';
import { EmptyList } from '~/components/admin/orders';
import { StatusPill } from '~/components/status-pill';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { Checkbox, Select, Textarea, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import {
  emailFormSchema,
  reasonFormSchema,
  rolesFormSchema,
  rolesListSchema,
} from '~/lib/form-schemas';
import { failureFor, type FormFailure, type FormSuccess } from '~/lib/form-state';
import {
  checkForm,
  failure,
  readForm,
  refused,
  rejected,
  success,
  type SubmittedForm,
} from '~/lib/forms.server';
import { pageCountOf } from '~/lib/order-lists';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import {
  isNarrowed,
  listAddress,
  listApiQuery,
  listCaption,
  matching,
  readStaffListState,
  type StaffListState,
} from '~/lib/staff-lists';
import type { ServerContext } from '~/server-context';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-settings';

const TITLE = 'Settings';

const NOTICES: Record<string, string> = {
  roles: 'The roles have been changed. The change is in the audit log.',
  'two-step':
    'Two-step sign-in has been reset for that account, and it has been signed out everywhere.',
};

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { user, csrfToken } = await requireStaff(server, request, 'admin');
  const url = new URL(request.url);
  // A role, a search or a page number that makes no sense is ignored, not an error.
  const chosen = readStaffListState(url.searchParams);
  const { page, ...choices } = chosen;
  const staff = await apiGet(
    server,
    `/admin/users?${listApiQuery(choices, page)}`,
    staffListResponseSchema,
  );

  const selected = idParamSchema.safeParse(url.searchParams.get('user'));
  return data(
    {
      csrfToken,
      ownId: user.id,
      staff,
      chosen,
      selectedId: selected.success ? selected.data : null,
      notice: NOTICES[url.searchParams.get('notice') ?? ''] ?? null,
    },
    { status: staff.status === 'ok' ? 200 : 503 },
  );
}

/** The account a form was about, found again so that the page can show its form once more. */
type WithTarget<T> = T & { target?: StaffMember };

/**
 * An account by its exact email address. This is how an administrator reaches an account
 * that holds no role yet, and how the page finds the account again after a refused change.
 */
async function lookUp(server: ServerContext, email: string): Promise<StaffMember | undefined> {
  const found = await apiGet(
    server,
    `/admin/users/lookup?${new URLSearchParams({ email })}`,
    staffMemberSchema,
  );
  return found.status === 'ok' ? found.data : undefined;
}

/** A refused change, together with the account it was about. */
async function refusedWithTarget(
  server: ServerContext,
  form: SubmittedForm,
  failed: FormFailure,
  status: number,
) {
  const email = emailFormSchema.safeParse({ email: form.fields.email });
  const target = email.success ? await lookUp(server, email.data.email) : undefined;
  const answer: WithTarget<FormFailure> = target === undefined ? failed : { ...failed, target };
  return data(answer, { status });
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'admin');
  const form = await readForm(request);
  const { csrfToken } = form;

  if (form.intent === 'find') {
    const checked = checkForm(emailFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const target = await lookUp(server, checked.data.email);
    if (target === undefined) {
      return rejected(
        failure(form, {
          fields: {
            email: 'There is no account with this email address. Ask them to register first.',
          },
        }),
      );
    }
    const found: WithTarget<FormSuccess> = { ...success(form, ''), target };
    return found;
  }

  const userId = idParamSchema.safeParse(form.fields.userId);
  if (!userId.success || (form.intent !== 'roles' && form.intent !== 'reset-two-step')) {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }

  if (form.intent === 'roles') {
    const roles = rolesListSchema.safeParse(form.all('roles'));
    const checked = checkForm(rolesFormSchema, form);
    if (!checked.ok || !roles.success) {
      const failed = checked.ok
        ? failure(form, { message: 'One of the roles was not recognised. Nothing was changed.' })
        : checked.failure;
      return refusedWithTarget(server, form, failed, 422);
    }
    const result = await apiSend(server, {
      method: 'PUT',
      path: `/admin/users/${userId.data}/roles`,
      body: { roles: roles.data, reason: checked.data.reason },
      csrfToken,
      schema: staffMemberSchema,
    });
    if (result.status !== 'ok') {
      const answer = refused(server, form, result);
      return refusedWithTarget(server, form, answer.data, answer.init?.status ?? 422);
    }
    return goTo('/admin/settings?notice=roles');
  }

  const checked = checkForm(reasonFormSchema, form);
  if (!checked.ok) return refusedWithTarget(server, form, checked.failure, 422);
  const result = await apiSend(server, {
    method: 'POST',
    path: `/admin/users/${userId.data}/mfa/reset`,
    body: checked.data,
    csrfToken,
    schema: doneResponseSchema,
  });
  if (result.status !== 'ok') {
    const answer = refused(server, form, result);
    return refusedWithTarget(server, form, answer.data, answer.init?.status ?? 422);
  }
  return goTo('/admin/settings?notice=two-step');
}

/** The address of a page of the staff list, with or without one account picked on it. */
function hrefFor({ q, role, page }: Partial<StaffListState> = {}, userId?: string): string {
  const address = listAddress('/admin/settings', { q, role, user: userId }, page);
  return userId === undefined ? address : `${address}#change`;
}

/**
 * The columns of the staff list. "Change" keeps the reader on the page of the list they are
 * on, because the form below it is filled from the account as that page shows it.
 */
const columnsFor = (chosen: StaffListState): readonly Column<StaffMember>[] => [
  { key: 'name', header: 'Name', rowHeader: true, cell: (member) => member.fullName },
  {
    key: 'email',
    header: 'Email address',
    cell: (member) => <span className="wrap-anywhere">{member.email}</span>,
  },
  {
    key: 'roles',
    header: 'Roles',
    cell: (member) => member.roles.map((role) => STAFF_ROLE_LABELS[role]).join(', '),
  },
  {
    key: 'two-step',
    header: 'Two-step sign-in',
    nowrap: true,
    cell: (member) => (
      <StatusPill tone={member.mfaEnabled ? 'success' : 'warning'}>
        {member.mfaEnabled ? 'On' : 'Off'}
      </StatusPill>
    ),
  },
  {
    key: 'change',
    header: 'Change',
    nowrap: true,
    cell: (member) => (
      <Link
        to={hrefFor(chosen, member.id)}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
      >
        Change<span className="sr-only"> {member.fullName}</span>
      </Link>
    ),
  },
];

interface TargetFormsProps {
  target: StaffMember;
  csrfToken: string;
  rolesFailure: FormFailure | undefined;
  resetFailure: FormFailure | undefined;
}

/** The two things an administrator can change about another account. */
function TargetForms({ target, csrfToken, rolesFailure, resetFailure }: TargetFormsProps) {
  const roles = useFormKit(rolesFormSchema, { failure: rolesFailure });
  const reset = useFormKit(reasonFormSchema, { failure: resetFailure });
  // Both forms say which account they are about; the email lets the page find it again.
  const hidden = (
    <>
      <input type="hidden" name="userId" value={target.id} readOnly />
      <input type="hidden" name="email" value={target.email} readOnly />
    </>
  );

  return (
    <>
      <Section
        heading="h3"
        title="Roles"
        description="Tick every role the account should hold. Leaving all of them empty makes it an ordinary customer account again."
      >
        <ValidatedForm
          kit={roles}
          csrfToken={csrfToken}
          intent="roles"
          labels={{ reason: 'Reason' }}
        >
          {hidden}
          <fieldset>
            <legend className="font-semibold">Roles of {target.fullName}</legend>
            {STAFF_ROLES.map((role) => (
              <Checkbox
                key={role}
                name="roles"
                value={role}
                label={STAFF_ROLE_LABELS[role]}
                hint={role === 'admin' ? 'Can do everything, including this page.' : undefined}
                defaultChecked={target.roles.includes(role)}
              />
            ))}
          </fieldset>
          <Textarea
            label="Reason"
            hint="Why the roles are being changed. Kept in the audit log."
            rows={3}
            maxLength={500}
            {...roles.field('reason')}
          />
          <FormActions>
            <SubmitButton>Save roles</SubmitButton>
          </FormActions>
        </ValidatedForm>
      </Section>

      {target.mfaEnabled ? (
        <Section
          heading="h3"
          title="Reset two-step sign-in"
          description="For someone who has lost access to their authenticator app. It switches two-step sign-in off for the account and signs it out everywhere; they set it up again after signing in. Make sure the request really comes from them."
        >
          <ValidatedForm
            kit={reset}
            csrfToken={csrfToken}
            intent="reset-two-step"
            labels={{ reason: 'Reason' }}
          >
            {hidden}
            <Textarea
              label="Reason"
              hint="How you confirmed who was asking. Kept in the audit log."
              rows={3}
              maxLength={500}
              {...reset.field('reason')}
            />
            <FormActions>
              <SubmitButton variant="secondary">Reset two-step sign-in</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </Section>
      ) : null}
    </>
  );
}

export default function AdminSettings({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, ownId, staff, chosen, selectedId, notice } = loaderData;
  const { q, role: onlyRole } = chosen;
  const find = useFormKit(emailFormSchema, { failure: failureFor(actionData, 'find') });

  const members = staff.status === 'ok' ? staff.data.items : [];
  // The account being changed: the one the last form was about, or the one picked in the list.
  const target =
    (actionData !== undefined && 'target' in actionData ? actionData.target : undefined) ??
    members.find((member) => member.id === selectedId);

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Who works in the back office and what each person may do. Settings for tax, delivery and
          policies are added by the phases that build those parts.
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {notice !== null && actionData === undefined ? (
          <Alert tone="success" role="status" title={notice} />
        ) : null}

        <ListSearch
          label="Find by name or email address"
          q={q}
          maxLength={120}
          current={hrefFor(chosen)}
        >
          <div className="min-w-0 basis-56">
            <Select label="Holds the role" name="role" defaultValue={onlyRole ?? ''} optional>
              <option value="">Any role</option>
              {STAFF_ROLES.map((role) => (
                <option key={role} value={role}>
                  {STAFF_ROLE_LABELS[role]}
                </option>
              ))}
            </Select>
          </div>
        </ListSearch>

        {staff.status !== 'ok' ? (
          <ErrorState
            title="The staff list could not be loaded"
            reference={staff.status === 'unavailable' ? staff.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : members.length === 0 ? (
          <EmptyList
            total={staff.data.total}
            filtered={isNarrowed({ q, role: onlyRole })}
            firstPage={hrefFor({ q, role: onlyRole })}
            everything={hrefFor()}
            noMatch="No member of staff matches"
            showAll="Show everybody"
            nothing="No account holds a staff role"
          />
        ) : (
          <>
            <DataTable
              caption={`Staff: ${listCaption(
                staff.data.total,
                ['account', 'accounts'],
                [onlyRole === null ? null : STAFF_ROLE_LABELS[onlyRole], matching(q)],
              )}`}
              columns={columnsFor(chosen)}
              rows={members}
              rowKey={(member) => member.id}
            />
            <Pagination
              label="Staff"
              page={staff.data.page}
              pageCount={pageCountOf(staff.data)}
              hrefFor={(page) => hrefFor({ ...chosen, page })}
            />
          </>
        )}

        <Section
          title="Give a role to another account"
          description="Find the account by its exact email address. The person must have registered and confirmed the address first."
        >
          <ValidatedForm
            kit={find}
            csrfToken={csrfToken}
            intent="find"
            labels={{ email: 'Email address of the account' }}
          >
            <TextInput
              label="Email address of the account"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="off"
              {...find.field('email')}
            />
            <FormActions>
              <SubmitButton variant="secondary">Find account</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </Section>

        {target !== undefined ? (
          <section id="change" aria-labelledby="change-heading" className="scroll-mt-4 space-y-4">
            <h2 id="change-heading" className="text-2xl">
              Change {target.fullName}
            </h2>
            <p className="wrap-anywhere text-ink-muted">
              {target.email}
              {target.suspended ? ' (suspended)' : ''}
            </p>
            {target.id === ownId ? (
              <Alert tone="info" title="This is your own account">
                <p>
                  Nobody can change their own roles or reset their own two-step sign-in. Another
                  administrator has to do it.
                </p>
              </Alert>
            ) : (
              <TargetForms
                key={target.id}
                target={target}
                csrfToken={csrfToken}
                rolesFailure={failureFor(actionData, 'roles')}
                resetFailure={failureFor(actionData, 'reset-two-step')}
              />
            )}
          </section>
        ) : null}
      </div>
    </>
  );
}
