import {
  CART_ADDITIONS_NOTE,
  MAX_LINE_QUANTITY,
  quantityRuleText,
  type CartAdditions,
  type PurchaseListLine,
} from '@app/contracts';
import { Link } from 'react-router';
import { LineIdentity, packsText, unitPriceText } from '~/components/checkout/order-parts';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { ActionButton, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { Section } from '~/components/ui/section';
import { cartQuantityFormSchema } from '~/lib/form-schemas';
import type { FormFailure } from '~/lib/form-state';
import { keepUnitsTogether } from '~/lib/format';
import { additionsTitle, failureText, ORDER_AGAIN_INTENT } from '~/lib/saved-forms';

// What the wish list, the purchase lists and "Order again" share: a refusal, a line of a
// list, and what happened to each line that was put into the cart.

/** Says that a button's change was refused, and why. */
export function RefusedAlert({ failed }: { failed: FormFailure }) {
  return (
    <Alert tone="danger" role="alert" title={failureText(failed)}>
      {failed.reference !== undefined ? (
        <p className="text-sm">
          Reference: <span className="font-mono wrap-anywhere">{failed.reference}</span>
        </p>
      ) : null}
    </Alert>
  );
}

/**
 * What happened to each line of an order or a list that was put into the cart: added, or not
 * and why, in the cart's own words. It says that nothing was ordered, and leads to the cart.
 */
export function CartAdditionsAnswer({ additions }: { additions: CartAdditions }) {
  const tone = additions.notAdded === 0 && additions.added > 0 ? 'success' : 'warning';
  return (
    <Section title="What happened to each line">
      <Alert tone={tone} role="status" title={additionsTitle(additions)}>
        <p>{CART_ADDITIONS_NOTE}</p>
      </Alert>
      <ul className="mt-3 divide-y divide-border" data-testid="cart-additions">
        {additions.lines.map((line, index) => (
          <li
            // An order may hold a size once only, but nothing here depends on it.
            key={`${line.sku}:${String(index)}`}
            className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 py-3"
            data-sku={line.sku}
          >
            <div className="min-w-0">
              {line.title !== null ? (
                <p className="font-semibold wrap-anywhere">{keepUnitsTogether(line.title)}</p>
              ) : null}
              {line.variantName !== null ? (
                <p className="text-ink-muted">{keepUnitsTogether(line.variantName)}</p>
              ) : null}
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="text-ink-muted">Product code</span>
                <span className="font-mono wrap-anywhere">{line.sku}</span>
                {line.demo ? <Badge tone="demo">Demo product</Badge> : null}
              </p>
              <p className="text-sm text-ink-muted">{packsText(line.quantity)} asked for</p>
            </div>
            <div className="max-w-prose sm:max-w-72 sm:text-right">
              <p className="font-semibold">{line.added ? 'Added' : 'Not added'}</p>
              <p className="text-sm">
                {line.message}
                {line.cartQuantity !== null
                  ? ` Your cart holds ${packsText(line.cartQuantity)} of it now.`
                  : ''}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3">
        <ButtonLink to="/cart">Go to your cart</ButtonLink>
      </p>
    </Section>
  );
}

/** "Order again" on an order's page: puts its lines into the cart at today's prices. */
export function OrderAgain({ csrfToken }: { csrfToken: string }) {
  return (
    <Section
      title="Order again"
      description="Puts the same sizes and quantities into your cart, at today’s prices."
    >
      <p className="mb-4 text-sm text-ink-muted">
        Nothing is ordered or charged until you go through the checkout. Packs are added to what
        your cart already holds.
      </p>
      <ActionButton csrfToken={csrfToken} intent={ORDER_AGAIN_INTENT}>
        Put these in my cart
      </ActionButton>
    </Section>
  );
}

/**
 * A line of a purchase list as the catalogue sells it now: the size, its price for one pack
 * and whether it can be ordered. A size that is no longer sold shows its code and says so.
 * No total is shown: the cart works prices out.
 */
export function PurchaseListLineFacts({ line }: { line: PurchaseListLine }) {
  const { product, size } = line;
  if (product === null || size === null) {
    return (
      <div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-ink-muted">Product code</span>
          <span className="font-mono wrap-anywhere">{line.sku}</span>
        </p>
        <p className="mt-1 font-semibold">{line.message}</p>
      </div>
    );
  }
  const facts = {
    sku: line.sku,
    title: product.title,
    variantName: size.name,
    pack: size.pack,
    demo: product.demo,
    quantity: line.quantity,
    unitPrice: size.saleMode === 'quote_only' ? null : size.price,
    lineTotal: null,
  };
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <LineIdentity
          line={facts}
          title={
            <Link
              to={`/p/${product.slug}?variant=${encodeURIComponent(line.sku)}`}
              className={TEXT_LINK}
            >
              {keepUnitsTogether(product.title)}
            </Link>
          }
        />
        <p className="max-sm:w-full" data-testid="line-price">
          {unitPriceText(facts) ?? 'Price on quotation'}
        </p>
      </div>
      <div className="mt-3" data-testid="line-state">
        {line.state === 'can_buy' ? (
          <p>{line.message}</p>
        ) : (
          <Alert tone="warning" title="This line cannot go into your cart as it stands">
            <p>{line.message}</p>
          </Alert>
        )}
      </div>
    </>
  );
}

interface LineCardProps {
  line: PurchaseListLine;
  csrfToken: string;
  /** The refusal of this line's own quantity, if that is what the action returned. */
  failed: FormFailure | undefined;
}

function LineQuantityForm({ line, csrfToken, failed }: LineCardProps) {
  const kit = useFormKit(cartQuantityFormSchema, {
    failure: failed,
    values: { quantity: String(line.quantity) },
  });
  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      intent="line-update"
      labels={{ quantity: 'Packs' }}
    >
      <input type="hidden" name="id" value={line.id} readOnly />
      <div className="max-w-xs">
        <TextInput
          label="Packs"
          hint={line.size === null ? undefined : `${quantityRuleText(line.size)}.`}
          type="number"
          inputMode="numeric"
          // The step is not set here: a quantity that staff's new rule no longer fits could
          // then not be sent without scripts. The server says what the rule is.
          min={1}
          max={MAX_LINE_QUANTITY}
          {...kit.field('quantity')}
        />
      </div>
      <SubmitButton variant="secondary">
        Update<span className="sr-only"> the quantity of {line.sku}</span>
      </SubmitButton>
    </ValidatedForm>
  );
}

/** A line of a purchase list with what can be done to it. */
export function PurchaseListLineCard(props: LineCardProps) {
  const { line, csrfToken } = props;
  return (
    <li
      className="rounded-lg border border-border bg-surface p-4 sm:p-5"
      data-testid="list-line"
      data-sku={line.sku}
    >
      <PurchaseListLineFacts line={line} />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        {line.size !== null ? <LineQuantityForm {...props} /> : <p>{packsText(line.quantity)}</p>}
        <ActionButton csrfToken={csrfToken} intent="line-remove" fields={{ id: line.id }}>
          Remove<span className="sr-only"> {line.sku} from the list</span>
        </ActionButton>
      </div>
    </li>
  );
}
