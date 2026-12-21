import type { DeliveryChargeStep, DeliveryOption } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readableText } from '~/test/readable-text';
import { chargeLines, DeliveryOptions, fitText } from './delivery-options';

const step = (fromRupees: number, chargeRupees: number): DeliveryChargeStep => ({
  fromOrderValue: { amountMinor: fromRupees * 100, currency: 'INR' },
  charge: { amountMinor: chargeRupees * 100, currency: 'INR' },
});

const PARCEL: DeliveryOption = {
  code: 'DEMO-PARCEL',
  name: 'Parcel carrier',
  demo: true,
  fits: 'yes',
  charges: [step(0, 80), step(2000, 40)],
};

const GOODS: DeliveryOption = {
  code: 'GOODS',
  name: 'Goods carrier',
  demo: false,
  fits: null,
  charges: [step(0, 450)],
};

describe('chargeLines', () => {
  it('says one charge for every order when there is one step from zero', () => {
    expect(chargeLines([step(0, 450)])).toEqual(['An order of any value: ₹450']);
  });

  it('says each step with the order values it holds for, lowest first', () => {
    expect(chargeLines([step(2000, 40), step(0, 80), step(5000, 0)])).toEqual([
      'Orders under ₹2,000: ₹80',
      'Orders of ₹2,000 or more, under ₹5,000: ₹40',
      'Orders of ₹5,000 or more: no delivery charge',
    ]);
  });

  it('says that a smaller order is not sent this way when the first step starts above zero', () => {
    expect(chargeLines([step(1000, 120)])).toEqual([
      'Orders under ₹1,000: not sent this way',
      'Orders of ₹1,000 or more: ₹120',
    ]);
  });

  it('never calls a charge of zero "free"', () => {
    expect(chargeLines([step(0, 0)]).join(' ')).not.toMatch(/free/i);
  });
});

describe('fitText', () => {
  it('says what the store knows, for one pack and for several', () => {
    expect(fitText('yes', 1)).toBe('One pack of this size can be sent this way.');
    expect(fitText('too_heavy', 1)).toBe('One pack of this size is too heavy for this method.');
    expect(fitText('too_long', 5)).toBe('5 packs of this size are too long for this method.');
  });

  it('says that it does not know when no weight or length is recorded', () => {
    expect(fitText('unknown', 1)).toMatch(/has not recorded .* cannot say/);
  });
});

describe('DeliveryOptions', () => {
  it('lists each method with its charges, and labels sample data', () => {
    render(<DeliveryOptions methods={[PARCEL, GOODS]} packs={1} />);
    const [parcel, goods] = within(screen.getByTestId('delivery-methods'))
      .getAllByRole('listitem')
      .filter((item) => item.parentElement === screen.getByTestId('delivery-methods'));
    if (parcel === undefined || goods === undefined) throw new Error('two methods expected');

    expect(readableText(parcel)).toContain('Parcel carrier');
    expect(within(parcel).getByText('Demo')).toBeInTheDocument();
    expect(within(parcel).getByText('Orders under ₹2,000: ₹80')).toBeInTheDocument();
    expect(within(parcel).getByText('Orders of ₹2,000 or more: ₹40')).toBeInTheDocument();
    expect(within(parcel).getByText('One pack of this size can be sent this way.')).toBeVisible();

    // A method that is not sample data carries no label, and one asked about without a
    // size says nothing about fitting.
    expect(within(goods).queryByText('Demo')).toBeNull();
    expect(within(goods).getByText('An order of any value: ₹450')).toBeInTheDocument();
    expect(readableText(goods)).not.toMatch(/sent this way|too heavy|too long/);
  });

  it('states no delivery time and promises nothing', () => {
    const { container } = render(<DeliveryOptions methods={[PARCEL, GOODS]} packs={1} />);
    expect(readableText(container)).not.toMatch(
      /\b(days?|hours?|tomorrow|today|within|free|guarantee|express|fast)\b/i,
    );
  });
});
