import type { DeliveryChargeStep, DeliveryOption, ParcelFit } from '@app/contracts';
import { Badge } from '~/components/ui/feedback';
import { formatMoney } from '~/lib/format';

/**
 * The charges of one method as sentences, lowest order value first. A charge of zero is said
 * as "no delivery charge", which is what staff set; an order below the first step is not
 * sent this way at all, and the list says so.
 */
export function chargeLines(steps: readonly DeliveryChargeStep[]): string[] {
  const ordered = [...steps].sort(
    (a, b) => a.fromOrderValue.amountMinor - b.fromOrderValue.amountMinor,
  );
  const lines: string[] = [];
  const [first] = ordered;
  if (first !== undefined && first.fromOrderValue.amountMinor > 0) {
    lines.push(`Orders under ${formatMoney(first.fromOrderValue)}: not sent this way`);
  }
  ordered.forEach((step, index) => {
    const next = ordered[index + 1];
    const charge = step.charge.amountMinor === 0 ? 'no delivery charge' : formatMoney(step.charge);
    const from = formatMoney(step.fromOrderValue);
    if (next === undefined) {
      lines.push(
        step.fromOrderValue.amountMinor === 0
          ? `An order of any value: ${charge}`
          : `Orders of ${from} or more: ${charge}`,
      );
    } else {
      const under = formatMoney(next.fromOrderValue);
      lines.push(
        step.fromOrderValue.amountMinor === 0
          ? `Orders under ${under}: ${charge}`
          : `Orders of ${from} or more, under ${under}: ${charge}`,
      );
    }
  });
  return lines;
}

/** What the store can say about whether the size asked about fits a method. */
export function fitText(fits: ParcelFit, packs: number): string {
  const what = packs === 1 ? 'One pack of this size' : `${packs} packs of this size`;
  switch (fits) {
    case 'yes':
      return `${what} can be sent this way.`;
    case 'too_heavy':
      return `${what} ${packs === 1 ? 'is' : 'are'} too heavy for this method.`;
    case 'too_long':
      return `${what} ${packs === 1 ? 'is' : 'are'} too long for this method.`;
    case 'unknown':
      return 'The store has not recorded the packed weight or length of this size, so it cannot say whether it can be sent this way.';
  }
}

interface DeliveryOptionsProps {
  methods: readonly DeliveryOption[];
  /** How many packs the question was about: the fewest that can be ordered. */
  packs: number;
}

/**
 * The delivery methods the store has set a charge for in the visitor's area, with those
 * charges. It shows what staff configured and nothing else: no delivery time, because none
 * is configured anywhere.
 */
export function DeliveryOptions({ methods, packs }: DeliveryOptionsProps) {
  return (
    <ul className="mt-3 space-y-3" data-testid="delivery-methods">
      {methods.map((method) => (
        <li key={method.code} className="rounded-sm border border-border bg-surface p-3">
          <p className="font-semibold">
            {method.name}
            {method.demo ? (
              <span className="ml-2">
                <Badge tone="demo">Demo</Badge>
              </span>
            ) : null}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {chargeLines(method.charges).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {method.fits !== null ? (
            <p className="mt-1 text-ink-muted" data-fit={method.fits}>
              {fitText(method.fits, packs)}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
