import {
  adminCustomerSchema,
  CUSTOMER_READ_ROLES,
  mayCallStaffRoute,
  staffRouteRoles,
} from '@app/contracts';
import { data } from 'react-router';
import {
  AccountStateSection,
  AccountStatusPill,
  CustomerBusiness,
  CustomerDetails,
  CustomerRecords,
} from '~/components/admin/customers';
import { SupportNotes } from '~/components/admin/support-notes';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { apiSend } from '~/lib/api.server';
import { accountStateFormSchema } from '~/lib/backoffice-forms';
import { addSupportNote, getCustomer, getSupportNotes } from '~/lib/backoffice.server';
import { idOf } from '~/lib/catalogue-admin.server';
import { readNotesPage } from '~/lib/customer-lists';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADD_NOTE } from '~/site/backoffice';
import { ADMIN_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/admin-customer';

const LIST = { label: 'Customers', to: '/admin/customers' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  // No name in the tab: a browser keeps the titles of the pages it opened.
  return pageMeta(siteOf(matches), { title: 'Customer | Back office', indexable: false });
}

// A refusal usually means that somebody else changed the account first: the page is read
// again and shows it as it stands beside the reason.
export const shouldRevalidate = rereadWhenRefused;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken, user } = await requireStaff(server, request, ...CUSTOMER_READ_ROLES);
  const id = idOf(params.id);
  const [customer, notes] = await Promise.all([
    getCustomer(server, id),
    getSupportNotes(server, 'customers', id, readNotesPage(new URL(request.url).searchParams)),
  ]);
  if (customer.status === 'not_found') notFound();
  return data(
    {
      csrfToken,
      customer,
      notes,
      roles: user.roles,
      // Whether to show the section at all. The action and the API check again.
      mayChangeState: mayCallStaffRoute('POST /admin/customers/:id/suspend', user.roles),
    },
    { status: customer.status === 'ok' && notes.status === 'ok' ? 200 : 503 },
  );
}

const DONE = {
  suspend: 'The account has been suspended. It is signed out everywhere and cannot sign in.',
  reinstate: 'The account has been reinstated. It can sign in again.',
} as const;

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...CUSTOMER_READ_ROLES);
  const id = idOf(params.id);
  const form = await readForm(request);

  switch (form.intent) {
    case ADD_NOTE:
      return addSupportNote(server, form, 'customers', id);
    case 'suspend':
    case 'reinstate': {
      await requireStaff(
        server,
        request,
        ...staffRouteRoles(`POST /admin/customers/:id/${form.intent}`),
      );
      const checked = checkForm(accountStateFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `/admin/customers/${id}/${form.intent}`,
        body: checked.data,
        csrfToken: form.csrfToken,
        schema: adminCustomerSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, DONE[form.intent]);
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

/**
 * One customer as the people who help them see it: the account, what leads to its business,
 * orders and returns, and what staff have written about it.
 */
export default function AdminCustomerPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, customer, notes, roles, mayChangeState } = loaderData;

  if (customer.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Customer' }]}
          title="Customer"
        />
        <div className="mt-6">
          <ErrorState
            title="This customer could not be loaded"
            reference={customer.status === 'unavailable' ? customer.reference : undefined}
          >
            <p>Nothing about the account has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const account = customer.data;
  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: account.fullName }]}
        title={account.fullName}
        labels={
          <>
            <AccountStatusPill status={account.status} />
            {account.staff ? <Badge>Also staff</Badge> : null}
          </>
        }
      />

      <div className="mt-6 space-y-6">
        {actionData?.ok === true ? (
          <Alert tone="success" role="status" title={actionData.message} />
        ) : null}

        <CustomerDetails customer={account} />
        <CustomerBusiness business={account.business} roles={roles} />
        <CustomerRecords customer={account} />
        <SupportNotes
          about="customer"
          record={`/admin/customers/${account.id}`}
          notes={notes}
          csrfToken={csrfToken}
          outcome={actionData}
        />
        {mayChangeState ? (
          <AccountStateSection customer={account} csrfToken={csrfToken} outcome={actionData} />
        ) : null}
      </div>
    </>
  );
}
