import {
  ACCOUNT_STATUS_LABELS,
  mayCallStaffRoute,
  type AccountStatus,
  type AdminCustomer,
  type AdminCustomerBusiness,
  type AdminCustomerListItem,
  type AdminCustomerOrder,
  type AdminCustomerQuote,
  type AdminCustomerReturn,
  type StaffRole,
} from '@app/contracts';
import { Link } from 'react-router';
import { BusinessStatusPill } from '~/components/account/business-status';
import { Outcome } from '~/components/admin/catalogue';
import { OrderStatusPill, Reference, ReturnStatePill } from '~/components/admin/orders';
import { QuoteStatusPill } from '~/components/admin/quotes';
import { StatusPill } from '~/components/status-pill';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge } from '~/components/ui/feedback';
import { Textarea } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { accountStateFormSchema } from '~/lib/backoffice-forms';
import { acceptedFor, failureFor, type FormOutcome } from '~/lib/form-state';
import { formatDateIST, formatDateTimeIST, formatMoney } from '~/lib/format';

// The customer pages of the back office. They show what the server sent about an account and
// nothing else: it sends no address, no phone number and nothing about how the person signs in.

/** Whether an account can be used, as a label that does not rely on colour. */
export function AccountStatusPill({ status }: { status: AccountStatus }) {
  return (
    <StatusPill tone={status === 'active' ? 'success' : 'danger'}>
      {ACCOUNT_STATUS_LABELS[status]}
    </StatusPill>
  );
}

const EMAIL_STATE = { confirmed: 'Confirmed', waiting: 'Not confirmed yet' };

/** The business by name: a link for those who may open its page, plain text for the others. */
function BusinessName({
  business,
  roles,
}: {
  business: AdminCustomerBusiness;
  roles: readonly StaffRole[];
}) {
  return mayCallStaffRoute('GET /admin/businesses/:id', roles) ? (
    <Link to={`/admin/businesses/${business.id}`} className={TEXT_LINK}>
      {business.name}
    </Link>
  ) : (
    <span>{business.name}</span>
  );
}

const customerColumns = (roles: readonly StaffRole[]): readonly Column<AdminCustomerListItem>[] => [
  {
    key: 'name',
    header: 'Name',
    rowHeader: true,
    cell: (customer) => (
      <>
        <Link to={`/admin/customers/${customer.id}`} className={`${TEXT_LINK} wrap-anywhere`}>
          {customer.fullName}
        </Link>
        {customer.staff ? (
          <span className="ml-2">
            <Badge>Also staff</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'email',
    header: 'Email address',
    cell: (customer) => (
      <>
        <span className="wrap-anywhere">{customer.email}</span>
        {customer.emailVerified ? null : (
          <span className="block text-ink-muted">{EMAIL_STATE.waiting}</span>
        )}
      </>
    ),
  },
  {
    key: 'status',
    header: 'Account',
    cell: (customer) => <AccountStatusPill status={customer.status} />,
  },
  {
    key: 'business',
    header: 'Business',
    cell: (customer) =>
      customer.business === null ? (
        <span className="text-ink-muted">None</span>
      ) : (
        <span className="wrap-anywhere">
          <BusinessName business={customer.business} roles={roles} />
        </span>
      ),
  },
  {
    key: 'since',
    header: 'Registered',
    nowrap: true,
    cell: (customer) => formatDateIST(customer.createdAt),
  },
];

/** The accounts a search found. `roles` are the reader's, and decide which links there are. */
export function CustomersTable({
  caption,
  customers,
  roles,
}: {
  caption: string;
  customers: readonly AdminCustomerListItem[];
  roles: readonly StaffRole[];
}) {
  return (
    <DataTable
      caption={caption}
      columns={customerColumns(roles)}
      rows={customers}
      rowKey={(customer) => customer.id}
    />
  );
}

/** Who the account belongs to and how it stands. */
export function CustomerDetails({ customer }: { customer: AdminCustomer }) {
  return (
    <Section title="Account" aside={<AccountStatusPill status={customer.status} />}>
      <DetailList
        items={[
          ['Name', customer.fullName],
          ['Email address', customer.email],
          ['Email confirmed', customer.emailVerified ? EMAIL_STATE.confirmed : EMAIL_STATE.waiting],
          ['State', ACCOUNT_STATUS_LABELS[customer.status]],
          ['Registered', formatDateTimeIST(customer.createdAt)],
          ...(customer.staff ? [['Staff', 'This account also holds a staff role'] as const] : []),
        ]}
      />
    </Section>
  );
}

const BUSINESS_ROLES: Record<AdminCustomerBusiness['role'], string> = {
  owner: 'Owner of the business account',
  buyer: 'Buyer for the business',
};

/** The business the account buys for, if there is one. */
export function CustomerBusiness({
  business,
  roles,
}: {
  business: AdminCustomerBusiness | null;
  roles: readonly StaffRole[];
}) {
  return (
    <Section
      title="Business"
      aside={business === null ? undefined : <BusinessStatusPill status={business.status} />}
    >
      {business === null ? (
        <p className="text-ink-muted">This account belongs to no business.</p>
      ) : (
        <DetailList
          items={[
            ['Legal name', <BusinessName key="name" business={business} roles={roles} />],
            ['Role in the business', BUSINESS_ROLES[business.role]],
          ]}
        />
      )}
    </Section>
  );
}

const DEMO_COLUMN = {
  key: 'notes',
  header: 'Notes',
  cell: (record: { demo: boolean }) =>
    record.demo ? <Badge tone="demo">Demo</Badge> : <span className="text-ink-muted">None</span>,
};

const ORDER_COLUMNS: readonly Column<AdminCustomerOrder>[] = [
  {
    key: 'reference',
    header: 'Order reference',
    rowHeader: true,
    nowrap: true,
    cell: (order) => (
      <Link to={`/admin/orders/${order.id}`} className={TEXT_LINK}>
        <Reference>{order.orderNumber}</Reference>
      </Link>
    ),
  },
  { key: 'placed', header: 'Placed', cell: (order) => formatDateIST(order.placedAt) },
  { key: 'status', header: 'Status', cell: (order) => <OrderStatusPill status={order.status} /> },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    nowrap: true,
    cell: (order) => formatMoney(order.total),
  },
  DEMO_COLUMN,
];

const RETURN_COLUMNS: readonly Column<AdminCustomerReturn>[] = [
  {
    key: 'asked',
    header: 'Asked for on',
    rowHeader: true,
    cell: (request) => (
      <Link to={`/admin/returns/${request.id}`} className={TEXT_LINK}>
        <span className="sr-only">Return asked for on </span>
        {formatDateTimeIST(request.createdAt)}
      </Link>
    ),
  },
  {
    key: 'order',
    header: 'Order',
    nowrap: true,
    cell: (request) => (
      <Link to={`/admin/orders/${request.orderId}`} className={TEXT_LINK}>
        <Reference>{request.orderNumber}</Reference>
      </Link>
    ),
  },
  { key: 'state', header: 'State', cell: (request) => <ReturnStatePill state={request.state} /> },
  DEMO_COLUMN,
];

const QUOTE_COLUMNS: readonly Column<AdminCustomerQuote>[] = [
  {
    key: 'reference',
    header: 'Quotation reference',
    rowHeader: true,
    nowrap: true,
    cell: (quote) => (
      <Link to={`/admin/quotes/${quote.id}`} className={TEXT_LINK}>
        <Reference>{quote.quoteNumber}</Reference>
      </Link>
    ),
  },
  { key: 'asked', header: 'Asked for on', cell: (quote) => formatDateIST(quote.createdAt) },
  { key: 'status', header: 'Status', cell: (quote) => <QuoteStatusPill status={quote.status} /> },
  DEMO_COLUMN,
];

interface RecentProps<Row extends { id: string }> {
  title: string;
  /** One record and several: `['order', 'orders']`. */
  noun: readonly [one: string, many: string];
  recent: { total: number; items: readonly Row[] };
  columns: readonly Column<Row>[];
  /** The staff list of all of them. Left out where no list shows one customer's. */
  all?: string;
  nothing: string;
}

function Recent<Row extends { id: string }>({
  title,
  noun: [one, many],
  recent,
  columns,
  all,
  nothing,
}: RecentProps<Row>) {
  const { total, items } = recent;
  return (
    <Section title={title}>
      {total === 0 ? (
        <p className="text-ink-muted">{nothing}</p>
      ) : (
        <div className="space-y-4">
          <DataTable
            caption={
              total > items.length
                ? `The newest ${items.length} of ${total} ${many}`
                : `${total} ${total === 1 ? one : many}`
            }
            columns={columns}
            rows={items}
            rowKey={(row) => row.id}
          />
          {all !== undefined ? (
            <p>
              <Link to={all} className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
                Open this customer's {many} as a list
              </Link>
            </p>
          ) : null}
        </div>
      )}
    </Section>
  );
}

/**
 * The newest orders, returns and quotations of the account. The server leaves out what the
 * reader's roles may not read, and then there is no such section.
 */
export function CustomerRecords({ customer }: { customer: AdminCustomer }) {
  const { orders, returns, quotes } = customer;
  return (
    <>
      {orders !== null ? (
        <Recent
          title="Orders"
          noun={['order', 'orders']}
          recent={orders}
          columns={ORDER_COLUMNS}
          all={`/admin/orders?buyerId=${customer.id}`}
          nothing="This customer has placed no order."
        />
      ) : null}
      {returns !== null ? (
        <Recent
          title="Returns"
          noun={['return', 'returns']}
          recent={returns}
          columns={RETURN_COLUMNS}
          all={`/admin/returns?buyerId=${customer.id}`}
          nothing="This customer has asked for no return."
        />
      ) : null}
      {quotes !== null && quotes !== undefined ? (
        <Recent
          title="Quotations"
          noun={['quotation', 'quotations']}
          recent={quotes}
          columns={QUOTE_COLUMNS}
          nothing="This customer has asked for no quotation."
        />
      ) : null}
    </>
  );
}

const STATE_CHANGES = {
  suspend: {
    description:
      'The person is signed out on every device at once and cannot sign in until the account is reinstated. Orders already placed stay as they are.',
    button: 'Suspend the account',
    label: 'Reason for suspending',
  },
  reinstate: {
    description: 'The person can sign in again with the password they had.',
    button: 'Reinstate the account',
    label: 'Reason for reinstating',
  },
} as const;

type StateChange = keyof typeof STATE_CHANGES;

interface StateFormProps {
  customer: AdminCustomer;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

function StateForm({
  change,
  csrfToken,
  outcome,
}: Omit<StateFormProps, 'customer'> & { change: StateChange }) {
  const { description, button, label } = STATE_CHANGES[change];
  const kit = useFormKit(accountStateFormSchema, {
    failure: failureFor(outcome, change),
    accepted: acceptedFor(outcome, change),
  });
  return (
    <>
      <p className="mb-4 max-w-prose">{description}</p>
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent={change} labels={{ reason: label }}>
        <Textarea
          label={label}
          hint="Kept in the audit log. At least 5 characters. No personal details."
          rows={3}
          maxLength={500}
          {...kit.field('reason')}
        />
        <FormActions>
          <SubmitButton variant="secondary">{button}</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </>
  );
}

/**
 * Suspending and reinstating an account. For administrators: the page leaves the section out
 * for everybody else. Which of the two is offered, if either, is what the server says.
 */
export function AccountStateSection({ customer, csrfToken, outcome }: StateFormProps) {
  const { suspend, reinstate } = customer.actions;
  const change: StateChange | null = suspend ? 'suspend' : reinstate ? 'reinstate' : null;
  // A step somebody else took first is refused, and its form is gone when the page is read
  // again: the reason is said here then.
  const gone = (['suspend', 'reinstate'] as const)
    .filter((step) => step !== change)
    .map((step) => failureFor(outcome, step))
    .find((failed) => failed !== undefined);

  return (
    <Section
      id="state"
      title={change === 'reinstate' ? 'Reinstate the account' : 'Suspend the account'}
    >
      <Outcome failed={gone} />
      {change !== null ? (
        // Keyed by the step, so that the box is empty for the next one.
        <StateForm key={change} change={change} csrfToken={csrfToken} outcome={outcome} />
      ) : customer.staff ? (
        <p className="max-w-prose">
          This account holds a staff role, so it is not suspended here. Take its roles away in{' '}
          <Link to="/admin/settings" className={TEXT_LINK}>
            Settings
          </Link>{' '}
          first.
        </p>
      ) : (
        <p className="max-w-prose">This account cannot be suspended or reinstated by you.</p>
      )}
    </Section>
  );
}
