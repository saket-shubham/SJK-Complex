import type { ExportAnswer, ExportOffer } from '@app/contracts';
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ReportOutcome } from '~/lib/reports.server';
import { ListSearch, OneBuyer } from './lists';
import { ReportSection } from './reports';

function show(ui: ReactElement) {
  const Stub = createRoutesStub([{ path: '*', Component: () => ui }]);
  return render(<Stub initialEntries={['/admin/reports']} />);
}

const OFFER: ExportOffer = {
  report: 'orders',
  label: 'Orders',
  contains: 'One row for each order.',
  path: '/admin/exports/orders',
  dateOf: 'the day the order was placed',
  filter: { label: 'Order status', options: [{ value: 'shipped', label: 'Sent' }] },
  columns: ['order_number'],
};
const FILTERS = { from: '2026-12-01', to: '', status: 'shipped' };

const answered = (data: ExportAnswer): ReportOutcome => ({
  status: 'answered',
  answer: { status: 'ok', data },
});
const section = (outcome: ReportOutcome | null, offer = OFFER) =>
  show(
    <ReportSection
      offer={offer}
      rowLimit={5000}
      asked={outcome === null ? null : { filters: FILTERS, outcome }}
    />,
  );

describe('ReportSection', () => {
  it('says what the file holds and offers its filters, and no file yet', () => {
    section(null);
    expect(screen.getByRole('region', { name: 'Orders' })).toHaveTextContent('5,000 rows');
    expect(screen.getByLabelText(/First day/)).toHaveValue('');
    expect(screen.getByRole('button', { name: /Count the rows/ })).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('draws no days for a report of this moment', () => {
    section(null, { ...OFFER, dateOf: null });
    expect(screen.queryByLabelText(/First day/)).toBeNull();
  });

  it('offers the file with the same choices once its rows are counted', () => {
    section(answered({ status: 'counted', report: 'orders', rowCount: 1200, rowLimit: 5000 }));
    expect(screen.getByText('The file would have 1,200 rows')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Download the file/ })).toHaveAttribute(
      'href',
      '/admin/reports/orders/file.csv?from=2026-12-01&status=shipped',
    );
    expect(screen.getByLabelText(/First day/)).toHaveValue('2026-12-01');
  });

  it('offers no file where there is nothing in it, or too much', () => {
    const { unmount } = section(
      answered({ status: 'counted', report: 'orders', rowCount: 0, rowLimit: 5000 }),
    );
    expect(screen.getByText('No row fits what is chosen')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    unmount();
    section(
      answered({
        status: 'too_many_rows',
        report: 'orders',
        rowCount: 9000,
        rowLimit: 5000,
        message: 'Choose fewer days.',
      }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Choose fewer days.');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says which box is wrong, and what to do when the API did not answer', () => {
    const { unmount } = section({ status: 'refused', problems: { to: 'Too early' } });
    expect(screen.getByLabelText(/Last day/)).toHaveAccessibleDescription('Too early');
    unmount();
    section({ status: 'answered', answer: { status: 'unavailable', reference: 'req-9' } });
    expect(screen.getByText('The rows could not be counted')).toBeInTheDocument();
    expect(screen.getByText('req-9')).toBeInTheDocument();
  });
});

describe('ListSearch', () => {
  it('keeps the choices made outside it, and only those that are made', () => {
    show(
      <ListSearch
        label="Find"
        q="abc"
        maxLength={40}
        current="/list?q=abc"
        keep={{ state: 'shipped', buyerId: null }}
      />,
    );
    const form = screen.getByRole<HTMLFormElement>('search');
    expect(form.method).toBe('get');
    expect([...new FormData(form).entries()]).toEqual([
      ['state', 'shipped'],
      ['q', 'abc'],
    ]);
  });
});

describe('OneBuyer', () => {
  it('names the customer, or says "one customer" when the name could not be read', () => {
    const { unmount } = show(
      <OneBuyer buyer={{ id: 'a1', fullName: 'Asha Verma' }} what="orders" everything="/all" />,
    );
    expect(screen.getByText('Only the orders of Asha Verma are listed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the customer' })).toHaveAttribute(
      'href',
      '/admin/customers/a1',
    );
    unmount();
    show(<OneBuyer buyer={{ id: 'a1', fullName: null }} what="returns" everything="/all" />);
    expect(screen.getByText('Only the returns of one customer are listed')).toBeInTheDocument();
  });
});
