import {
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUSES,
  CUSTOMER_READ_ROLES,
  CUSTOMER_SEARCH_HINT,
  mayCallStaffRoute,
} from '@app/contracts';
import { data, Form } from 'react-router';
import { CustomersTable } from '~/components/admin/customers';
import { EmptyList } from '~/components/admin/orders';
import { Button } from '~/components/ui/button';
import { EmptyState, ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { getCustomers } from '~/lib/backoffice.server';
import {
  customerListHref,
  isCustomerSearch,
  readCustomerListState,
  type CustomerListState,
} from '~/lib/customer-lists';
import { pageCountOf } from '~/lib/order-lists';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-customers';

const TITLE = 'Customers';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { user } = await requireStaff(server, request, ...CUSTOMER_READ_ROLES);
  const state = readCustomerListState(new URL(request.url).searchParams);
  const customers = isCustomerSearch(state) ? await getCustomers(server, state) : null;
  return data(
    { state, customers, roles: user.roles },
    { status: customers === null || customers.status === 'ok' ? 200 : 503 },
  );
}

/** '3 accounts: Active, matching "asha"'. */
function captionOf(total: number, state: CustomerListState): string {
  const parts = [
    ...(state.status !== null ? [ACCOUNT_STATUS_LABELS[state.status]] : []),
    ...(state.q !== '' ? [`matching "${state.q}"`] : []),
  ];
  return `${total} ${total === 1 ? 'account' : 'accounts'}: ${parts.join(', ')}`;
}

export default function AdminCustomers({ loaderData }: Route.ComponentProps) {
  const { state, customers, roles } = loaderData;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>Look up a customer to help with an order or an account.</p>
      </PageHeader>

      {/* A plain GET form, keyed by what is chosen so that the boxes follow the address. */}
      <Form
        key={`${state.typed} ${state.status ?? ''}`}
        method="get"
        role="search"
        aria-label="Customers"
        className="mt-6 flex max-w-4xl flex-wrap items-end gap-3"
      >
        <div className="min-w-0 flex-1 basis-64">
          <TextInput
            label="Find a customer"
            hint={
              // An order number finds its buyer only for somebody who may read orders.
              mayCallStaffRoute('GET /admin/orders', roles)
                ? CUSTOMER_SEARCH_HINT
                : 'Part of a name or of an email address'
            }
            name="q"
            type="search"
            defaultValue={state.typed}
            error={state.problem ?? undefined}
            maxLength={120}
            optional
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="min-w-0 basis-56">
          <Select label="Account" name="status" defaultValue={state.status ?? ''} optional>
            <option value="">All</option>
            {ACCOUNT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {ACCOUNT_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary">
          Find
        </Button>
      </Form>

      <div className="mt-6 space-y-6">
        {customers === null ? (
          <EmptyState title="Nobody has been looked up yet">
            <p>Search for a customer, or choose a kind of account, to see a list here.</p>
          </EmptyState>
        ) : customers.status !== 'ok' ? (
          <ErrorState
            title="The customers could not be loaded"
            reference={customers.status === 'unavailable' ? customers.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : customers.data.items.length === 0 ? (
          <EmptyList
            total={customers.data.total}
            filtered
            firstPage={customerListHref({ ...state, page: 1 })}
            everything={customerListHref()}
            noMatch="No customer matches"
            showAll="Start a new search"
            nothing="There are no customers yet"
          />
        ) : (
          <>
            <CustomersTable
              caption={captionOf(customers.data.total, state)}
              customers={customers.data.items}
              roles={roles}
            />
            <Pagination
              label="Customers"
              page={customers.data.page}
              pageCount={pageCountOf(customers.data)}
              hrefFor={(page) => customerListHref({ ...state, page })}
            />
          </>
        )}
      </div>
    </>
  );
}
