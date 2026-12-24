import type { AdminCustomer, Dashboard, StaffRole, SupportNotePage } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AdminChrome } from '~/components/layout/admin-chrome';
import type { FormFailure } from '~/lib/form-state';
import {
  AccountStateSection,
  CustomerBusiness,
  CustomerDetails,
  CustomerRecords,
  CustomersTable,
} from './customers';
import { DashboardFigures } from './dashboard';
import { SupportNotes } from './support-notes';

// The dashboard, the customer pages, the support notes and the staff menu: each shows what
// the server sent and offers what the reader's roles allow.

function show(ui: ReactElement) {
  const Stub = createRoutesStub([{ path: '*', Component: () => ui }]);
  return render(<Stub initialEntries={['/admin']} />);
}

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const ORDER_ID = '0193e7a0-0000-7000-8000-0000000000ab';
const BUSINESS_ID = '0193e7a0-0000-7000-8000-0000000000ac';
const AT = '2026-12-22T04:30:00.000Z';

const CUSTOMER: AdminCustomer = {
  id: ID,
  fullName: 'Asha Verma',
  email: 'asha@shop.example',
  emailVerified: true,
  status: 'active',
  createdAt: AT,
  staff: false,
  business: { id: BUSINESS_ID, name: 'Verma Interiors', status: 'approved', role: 'owner' },
  orders: {
    total: 12,
    items: [
      {
        id: ORDER_ID,
        orderNumber: 'ORD-7Q2M',
        status: 'confirmed',
        placedAt: AT,
        total: { amountMinor: 62000, currency: 'INR' },
        demo: true,
      },
    ],
  },
  returns: { total: 0, items: [] },
  noteCount: 0,
  actions: { suspend: false, reinstate: false },
};

const failed = (intent: string, over: Partial<FormFailure> = {}): FormFailure => ({
  ok: false,
  intent,
  message: undefined,
  fields: {},
  values: {},
  ...over,
});

describe('DashboardFigures', () => {
  const dashboard: Dashboard = {
    generatedAt: AT,
    figures: [
      {
        key: 'orders_to_pack',
        label: 'Orders to pack',
        counts: 'Paid for and not begun.',
        href: '/admin/orders?status=confirmed',
        count: 3,
        includesDemo: true,
      },
      {
        key: 'stock_out',
        label: 'Nothing available',
        counts: 'Every pack is sold or held.',
        href: '/admin/inventory?state=out',
        count: 0,
        includesDemo: false,
      },
    ],
  };

  it('draws one tile for each figure, leading to its list', () => {
    show(<DashboardFigures dashboard={dashboard} />);
    const tiles = screen.getAllByRole('listitem');
    expect(tiles).toHaveLength(2);
    const [first, second] = tiles as [HTMLElement, HTMLElement];

    expect(within(first).getByRole('link', { name: '3 Orders to pack' })).toHaveAttribute(
      'href',
      '/admin/orders?status=confirmed',
    );
    expect(first).toHaveTextContent('Paid for and not begun.');
    expect(within(first).getByText('Includes demo data')).toBeInTheDocument();
    expect(within(second).getByRole('link', { name: '0 Nothing available' })).toBeInTheDocument();
    expect(within(second).queryByText('Includes demo data')).toBeNull();
  });

  it('says so in a sentence when there is no figure for the reader', () => {
    show(<DashboardFigures dashboard={{ generatedAt: AT, figures: [] }} />);
    expect(
      screen.getByRole('heading', { name: 'There are no figures for your roles' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('CustomersTable', () => {
  const table = (roles: StaffRole[]) =>
    show(
      <CustomersTable
        caption="1 account"
        roles={roles}
        customers={[{ ...CUSTOMER, staff: true, emailVerified: false, status: 'suspended' }]}
      />,
    );

  it('says in words how the account stands', () => {
    table(['staff_support']);
    const row = screen.getByRole('row', { name: /Asha Verma/ });
    expect(within(row).getByRole('link', { name: 'Asha Verma' })).toHaveAttribute(
      'href',
      `/admin/customers/${ID}`,
    );
    for (const words of ['Also staff', 'Not confirmed yet', 'Suspended: cannot sign in']) {
      expect(within(row).getByText(words)).toBeInTheDocument();
    }
  });

  it('links to the business only for those who may open it', () => {
    const { unmount } = table(['staff_support']);
    expect(screen.queryByRole('link', { name: 'Verma Interiors' })).toBeNull();
    expect(screen.getByText('Verma Interiors')).toBeInTheDocument();
    unmount();
    table(['staff_sales']);
    expect(screen.getByRole('link', { name: 'Verma Interiors' })).toHaveAttribute(
      'href',
      `/admin/businesses/${BUSINESS_ID}`,
    );
  });
});

describe('one customer', () => {
  it('shows the account and its business', () => {
    show(
      <>
        <CustomerDetails customer={CUSTOMER} />
        <CustomerBusiness business={CUSTOMER.business} roles={['staff_support']} />
      </>,
    );
    expect(screen.getByText('asha@shop.example')).toBeInTheDocument();
    expect(screen.getByText('Owner of the business account')).toBeInTheDocument();
    expect(screen.queryByText(/staff role/)).toBeNull();
  });

  it('lists the newest orders, marks sample ones and leads to all of them', () => {
    show(<CustomerRecords customer={CUSTOMER} />);
    const orders = screen.getByRole('region', { name: 'Orders' });
    expect(within(orders).getByRole('region', { name: 'The newest 1 of 12 orders' })).toBeVisible();
    expect(within(orders).getByRole('link', { name: 'ORD-7Q2M' })).toHaveAttribute(
      'href',
      `/admin/orders/${ORDER_ID}`,
    );
    expect(within(orders).getByText('₹620')).toBeInTheDocument();
    expect(within(orders).getByText('Demo')).toBeInTheDocument();
    expect(within(orders).getByRole('link', { name: /as a list/ })).toHaveAttribute(
      'href',
      `/admin/orders?buyerId=${ID}`,
    );
    expect(screen.getByText('This customer has asked for no return.')).toBeInTheDocument();
  });

  it('lists the newest quotations, each leading to its own page', () => {
    const quotes = {
      total: 1,
      items: [
        {
          id: ORDER_ID,
          quoteNumber: 'QT-7Q2M',
          status: 'submitted' as const,
          createdAt: CUSTOMER.createdAt,
          demo: true,
        },
      ],
    };
    show(<CustomerRecords customer={{ ...CUSTOMER, quotes }} />);
    const section = screen.getByRole('region', { name: 'Quotations' });
    expect(within(section).getByRole('link', { name: 'QT-7Q2M' })).toHaveAttribute(
      'href',
      `/admin/quotes/${ORDER_ID}`,
    );
    expect(within(section).getByText('Demo')).toBeInTheDocument();
    // The quotation desk has no list of one customer's.
    expect(within(section).queryByRole('link', { name: /as a list/ })).toBeNull();
  });

  it('has no section of orders or returns for a reader who was sent none', () => {
    show(<CustomerRecords customer={{ ...CUSTOMER, orders: null, returns: null }} />);
    expect(screen.queryByRole('region')).toBeNull();
  });
});

describe('AccountStateSection', () => {
  const section = (over: Partial<AdminCustomer>, outcome?: FormFailure) =>
    show(
      <AccountStateSection
        customer={{ ...CUSTOMER, ...over }}
        csrfToken="token"
        outcome={outcome}
      />,
    );

  it('offers the step the server allows, with its required reason', () => {
    const { unmount } = section({ actions: { suspend: true, reinstate: false } });
    expect(screen.getByRole('textbox', { name: /Reason for suspending/ })).toBeRequired();
    expect(screen.getByRole('button', { name: 'Suspend the account' })).toBeInTheDocument();
    unmount();

    section({ status: 'suspended', actions: { suspend: false, reinstate: true } });
    expect(screen.getByRole('button', { name: 'Reinstate the account' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Suspend/ })).toBeNull();
  });

  it('offers nothing for a member of staff, and says where to go instead', () => {
    section({ staff: true });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/admin/settings',
    );
  });

  it('still says why a step was refused when its form is gone', () => {
    section(
      { status: 'suspended', actions: { suspend: false, reinstate: true } },
      failed('suspend', { message: 'This account is already suspended.' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('This account is already suspended.');
  });
});

describe('SupportNotes', () => {
  const NOTES: SupportNotePage = {
    items: [
      {
        id: ID,
        body: 'First line.\n<b>Second</b> line.',
        createdAt: AT,
        author: { id: ORDER_ID, fullName: 'Meera Staff' },
      },
    ],
    page: 1,
    pageSize: 20,
    total: 21,
  };
  const notes = (over: Partial<Parameters<typeof SupportNotes>[0]> = {}) =>
    show(
      <SupportNotes
        about="order"
        record={`/admin/orders/${ORDER_ID}`}
        notes={{ status: 'ok', data: NOTES }}
        csrfToken="token"
        outcome={undefined}
        {...over}
      />,
    );

  it('shows who wrote what and when, as plain text, for staff only', () => {
    notes();
    const region = screen.getByRole('region', { name: 'Support notes' });
    expect(region).toHaveTextContent('21 notes');
    expect(region).toHaveTextContent('never shown or sent to the customer');
    expect(region).toHaveTextContent('Meera Staff, 22 Dec 2026, 10:00 IST');
    expect(region).toHaveTextContent('<b>Second</b> line.');
    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute(
      'href',
      `/admin/orders/${ORDER_ID}?notes=2#notes`,
    );
  });

  it('sends a new note to the first page of the record, and offers no way to change one', () => {
    notes();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    const form = screen.getByRole('button', { name: 'Add the note' }).closest('form');
    expect(form).toHaveAttribute('action', `/admin/orders/${ORDER_ID}`);
    expect(form).toHaveFormValues({ _csrf: 'token', _intent: 'add-note', body: '' });
  });

  it('says when there is none yet, and when the page is past the end', () => {
    const { unmount } = notes({ notes: { status: 'ok', data: { ...NOTES, items: [], total: 0 } } });
    expect(screen.getByText('Nobody has written a note about this order yet.')).toBeInTheDocument();
    unmount();
    notes({ notes: { status: 'ok', data: { ...NOTES, items: [], page: 9 } } });
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toBeInTheDocument();
  });

  it('keeps the form when the notes cannot be loaded, with what was typed', () => {
    notes({
      notes: { status: 'unavailable', reference: 'req-1' },
      outcome: failed('add-note', {
        fields: { body: 'Write at least 3 characters' },
        values: { body: 'a' },
      }),
    });
    expect(screen.getByText('The notes could not be loaded')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /New note/ })).toHaveValue('a');
    expect(screen.getAllByText(/Write at least 3 characters/).length).toBeGreaterThan(0);
  });
});

describe('the back-office menu', () => {
  const linksFor = (...roles: StaffRole[]) => {
    const { unmount } = show(
      <AdminChrome viewer={{ name: 'Meera Staff', isStaff: true, roles, csrfToken: 'token' }}>
        <p>Page</p>
      </AdminChrome>,
    );
    const menu = screen.getByRole('navigation', { name: 'Back office', hidden: true });
    const links = within(menu)
      .getAllByRole('link', { hidden: true })
      .map((link) => link.getAttribute('href'));
    const headed = within(menu).getByRole('list', { name: 'Overview', hidden: true });
    expect(headed).toBeInTheDocument();
    unmount();
    return links;
  };

  it('begins with the dashboard and has every page for an administrator', () => {
    const links = linksFor('admin');
    expect(links[0]).toBe('/admin');
    expect(links).toEqual(expect.arrayContaining(['/admin/customers', '/admin/reports']));
  });

  it('offers customers and reports only to the roles that may open them', () => {
    expect(linksFor('staff_support')).toContain('/admin/customers');
    expect(linksFor('staff_support')).not.toContain('/admin/reports');
    expect(linksFor('staff_inventory')).toContain('/admin/reports');
    expect(linksFor('staff_inventory')).not.toContain('/admin/customers');
  });

  it('offers a role no page that would refuse it', () => {
    expect(linksFor('staff_inventory')).toEqual([
      '/admin',
      '/admin/inventory',
      '/admin/suppliers',
      '/admin/delivery',
      '/admin/reports',
    ]);
    expect(linksFor('staff_support')).toEqual([
      '/admin',
      '/admin/orders',
      '/admin/shipments',
      '/admin/returns',
      '/admin/quotes',
      '/admin/customers',
    ]);
  });
});
