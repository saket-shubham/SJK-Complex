import { MAX_LINE_QUANTITY, quantityRuleText, type ProductVariant } from '@app/contracts';
import { Link } from 'react-router';
import { RefusedAlert } from '~/components/account/lists';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import { ActionButton, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { failureFor, type FormFailure, type FormOutcome } from '~/lib/form-state';
import { KEEP_INTENTS, productListFormSchema } from '~/lib/saved-forms';
import type { ProductSaves } from '~/lib/saved.server';

type Ready = Extract<ProductSaves, { state: 'ready' }>;

/** "Add to a purchase list": which list and how many packs of the chosen size. */
function AddToListForm({
  variant,
  lists,
  csrfToken,
  failed,
}: {
  variant: ProductVariant;
  lists: Ready['lists'];
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  const kit = useFormKit(productListFormSchema, {
    failure: failed,
    values: { list: lists[0]?.id, quantity: String(variant.minQuantity) },
  });
  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      intent={KEEP_INTENTS.addToList}
      labels={{ list: 'List', quantity: 'Quantity for the list', sku: 'Product code' }}
    >
      <input type="hidden" name="sku" value={variant.sku} readOnly />
      <div className="grid max-w-md gap-4 sm:grid-cols-2">
        <Select label="List" {...kit.field('list')}>
          {lists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </Select>
        <TextInput
          label="Quantity for the list"
          hint={`${quantityRuleText(variant)}.`}
          type="number"
          inputMode="numeric"
          min={variant.minQuantity}
          max={MAX_LINE_QUANTITY}
          step={variant.quantityStep}
          {...kit.field('quantity')}
        />
      </div>
      <SubmitButton variant="secondary">
        Add to the list<span className="sr-only">: {variant.sku}</span>
      </SubmitButton>
    </ValidatedForm>
  );
}

function Controls({
  saves,
  variant,
  severalSizes,
  csrfToken,
  outcome,
}: {
  saves: Ready;
  variant: ProductVariant | null;
  severalSizes: boolean;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}) {
  const { saved, lists, done } = saves;
  const refusedSave =
    failureFor(outcome, KEEP_INTENTS.save) ?? failureFor(outcome, KEEP_INTENTS.remove);
  const saveFields: Record<string, string> = variant === null ? {} : { sku: variant.sku };
  const otherSize =
    saved !== null && severalSizes && variant !== null && saved.savedSku !== variant.sku;

  return (
    <div className="space-y-5">
      {refusedSave !== undefined ? (
        <RefusedAlert failed={refusedSave} />
      ) : done !== null && outcome === undefined ? (
        <Alert tone="success" role="status" title={done.text}>
          <Link to={done.to} className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
            {done.link}
          </Link>
        </Alert>
      ) : null}

      {saved === null ? (
        <ActionButton csrfToken={csrfToken} intent={KEEP_INTENTS.save} fields={saveFields}>
          Save to wish list
        </ActionButton>
      ) : (
        <div>
          <p>
            This product is on your wish list
            {saved.savedSku !== null && severalSizes ? (
              <>
                {' '}
                with size <span className="font-mono text-sm wrap-anywhere">{saved.savedSku}</span>
              </>
            ) : null}
            .
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {otherSize ? (
              <ActionButton csrfToken={csrfToken} intent={KEEP_INTENTS.save} fields={saveFields}>
                Save this size instead
              </ActionButton>
            ) : null}
            <ActionButton
              csrfToken={csrfToken}
              intent={KEEP_INTENTS.remove}
              fields={{ id: saved.itemId }}
            >
              Remove from wish list
            </ActionButton>
          </div>
        </div>
      )}

      <div>
        <h3 className="text-lg">Add to a purchase list</h3>
        <div className="mt-2">
          {variant === null || variant.saleMode === 'quote_only' ? (
            <p>
              {variant === null
                ? 'This size cannot be ordered at present, so it cannot be put on a purchase list.'
                : 'This size is sold on quotation only, so it cannot be put on a purchase list.'}
            </p>
          ) : lists.length === 0 ? (
            <p>
              A purchase list keeps what you buy regularly. You have none yet.{' '}
              <Link
                to="/account/purchase-lists"
                className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
              >
                Create a purchase list
              </Link>
            </p>
          ) : (
            <AddToListForm
              // A new size is a new form: its box starts at that size's smallest order.
              key={variant.sku}
              variant={variant}
              lists={lists}
              csrfToken={csrfToken}
              failed={failureFor(outcome, KEEP_INTENTS.addToList)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

interface KeepForLaterProps {
  saves: ProductSaves;
  /** The size the page shows, when it is on sale. `null` for a size that is unavailable. */
  variant: ProductVariant | null;
  /** True when the product comes in more than one size or pack. */
  severalSizes: boolean;
  /** `null` when the session could not be read. */
  csrfToken: string | null;
  outcome: FormOutcome | undefined;
}

/**
 * The part of a product page for keeping the product: on the wish list, or on a purchase
 * list with a quantity. A visitor who is not signed in is offered the way to sign in, which
 * comes back to the product. Nothing here orders anything, and no price is sent or stored.
 */
export function KeepForLater({ saves, csrfToken, ...rest }: KeepForLaterProps) {
  return (
    <section aria-labelledby="keep-heading" id="keep" className="mt-8 scroll-mt-4">
      <h2 id="keep-heading" className="text-2xl">
        Keep for later
      </h2>
      <div className="mt-3 max-w-prose" data-testid="keep-for-later">
        {saves.state === 'signed_out' ? (
          <p>
            <Link to={saves.signInTo} className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
              Sign in to save this product
            </Link>{' '}
            to your wish list or to a purchase list. You come back to this page afterwards.
          </p>
        ) : saves.state === 'unavailable' || csrfToken === null ? (
          <p>
            Your wish list and purchase lists cannot be shown right now. Try loading the page again
            in a moment.
          </p>
        ) : (
          <Controls saves={saves} csrfToken={csrfToken} {...rest} />
        )}
      </div>
    </section>
  );
}
