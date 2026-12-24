import {
  MAX_PO_REFERENCE_LENGTH,
  MAX_QUOTE_NOTE_LENGTH,
  type Address,
  type Quote,
  type QuoteOutcome,
} from '@app/contracts';
import { Link } from 'react-router';
import { AddressBlock } from '~/components/account/address-form';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { Checkbox, Select, Textarea, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import type { FormFailure } from '~/lib/form-state';
import {
  quoteAcceptTermsFormSchema,
  quoteChangesTextFormSchema,
  quoteDeclineTextFormSchema,
} from '~/lib/quote-forms';
import { addAddressForQuotePath } from '~/lib/quotes';

// What a buyer does with a quotation: accept it, ask for changes, decline it. Each form
// names the revision it is about; none of them carries an amount.

/** What accepting leads to, said before the buyer accepts. */
export function OutcomeNote({
  outcome,
  reasons,
}: {
  outcome: QuoteOutcome;
  reasons: readonly string[];
}) {
  return (
    <div data-testid="expected-outcome" data-outcome={outcome}>
      {outcome === 'order' ? (
        <Alert tone="info" title="Accepting places an order that you then pay for">
          <p>
            The order is placed at the prices of this quotation and its goods are set aside. The
            order’s page comes next, where you pay for it in full through the store’s checkout.
            Accepting by itself charges nothing.
          </p>
        </Alert>
      ) : (
        <Alert tone="info" title="Accepting places no order yet: our team gets in touch">
          <p>
            Part of this quotation cannot be ordered automatically. If you accept, no order is
            placed and nothing is charged now. A member of staff gets in touch to arrange it.
          </p>
          {reasons.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      )}
    </div>
  );
}

function addressLine(address: Address): string {
  const label = address.label === null ? '' : `${address.label}: `;
  return `${label}${address.fullName}, ${address.line1}, ${address.city} ${address.pinCode}`;
}

/** The names of an acceptance's fields, for the list of problems above the form. */
const ACCEPT_LABELS = {
  shipTo: 'Deliver to',
  billTo: 'Send the bill to',
  poReference: 'Purchase-order reference',
  terms: 'Terms of the quotation',
};

interface AcceptFormProps {
  quote: Quote;
  /** Every address of the buyer. Those in the quotation's PIN code can be delivered to. */
  addresses: readonly Address[];
  /** The key of this attempt, made by the loader: pressing twice accepts once. */
  attempt: string;
  csrfToken: string;
  failed: FormFailure | undefined;
}

/**
 * Accepting the quotation in force. The hidden fields say which revision the buyer read and
 * what the page said would happen; the server accepts nothing else.
 */
export function AcceptForm({ quote, addresses, attempt, csrfToken, failed }: AcceptFormProps) {
  const { acceptance, deliveryPincode } = quote;
  const kit = useFormKit(quoteAcceptTermsFormSchema, { failure: failed });
  const places = addresses.filter((address) => address.pinCode === deliveryPincode);
  const addAddress = addAddressForQuotePath(quote.id);
  const { revisionNo, contentHash, expectedOutcome } = acceptance;
  if (revisionNo === null || contentHash === null || expectedOutcome === null) return null;

  const outcome = <OutcomeNote outcome={expectedOutcome} reasons={acceptance.assistedReasons} />;

  if (places.length === 0) {
    return (
      <div className="space-y-4" data-testid="no-address-for-quote">
        {outcome}
        <p>
          The quotation was made for delivery to PIN code {deliveryPincode}, and none of your saved
          addresses is there. Add one to accept it. You come back to this page afterwards.
        </p>
        <p>
          <ButtonLink to={addAddress}>Add an address in {deliveryPincode}</ButtonLink>
        </p>
      </div>
    );
  }

  const chosen =
    places.find((address) => address.id === failed?.values.shipTo) ??
    places.find((address) => address.isDefaultShipping) ??
    places[0];
  const shipToError = failed?.fields.shipTo;

  return (
    <ValidatedForm kit={kit} csrfToken={csrfToken} intent="accept" labels={ACCEPT_LABELS}>
      <input type="hidden" name="revisionNo" value={revisionNo} readOnly />
      <input type="hidden" name="contentHash" value={contentHash} readOnly />
      <input type="hidden" name="expectedOutcome" value={expectedOutcome} readOnly />
      <input type="hidden" name="attempt" value={attempt} readOnly />
      {outcome}

      <fieldset id={`${kit.id}-shipTo`}>
        <legend className="font-semibold">Deliver to</legend>
        <p className="mt-1 text-sm text-ink-muted">
          The quotation is for delivery to PIN code {deliveryPincode}, so only your addresses there
          are listed.
        </p>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          {places.map((address) => (
            <label
              key={address.id}
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-sm border border-border-strong bg-surface p-3 has-checked:border-2 has-checked:border-ink"
            >
              <input
                type="radio"
                name="shipTo"
                value={address.id}
                defaultChecked={address.id === chosen?.id}
                className="mt-1 size-5 shrink-0 accent-ink"
              />
              <span className="min-w-0">
                {address.label !== null ? (
                  <span className="block text-sm text-ink-muted">{address.label}</span>
                ) : null}
                <AddressBlock address={address} />
              </span>
            </label>
          ))}
        </div>
        {shipToError !== undefined ? (
          <p className="mt-2 text-sm font-semibold text-danger">{shipToError}</p>
        ) : null}
        <p className="mt-2">
          <Link to={addAddress} className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
            Add another address in {deliveryPincode}
          </Link>
        </p>
      </fieldset>

      <div className="max-w-md space-y-5">
        <Select label="Send the bill to" optional {...kit.field('billTo')}>
          <option value="">The delivery address</option>
          {addresses.map((address) => (
            <option key={address.id} value={address.id}>
              {addressLine(address)}
            </option>
          ))}
        </Select>
        <TextInput
          label="Your purchase-order reference"
          optional
          hint={`If your company uses one. It is kept with what you accept. At most ${MAX_PO_REFERENCE_LENGTH} characters.`}
          maxLength={MAX_PO_REFERENCE_LENGTH}
          {...kit.field('poReference')}
        />
      </div>

      <Checkbox
        label="I have read this quotation and its terms, and I accept them"
        {...kit.check('terms')}
      />
      <FormActions>
        <SubmitButton>
          {expectedOutcome === 'order' ? 'Accept and place the order' : 'Accept the quotation'}
        </SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

interface StepFormProps {
  revisionNo: number;
  csrfToken: string;
  failed: FormFailure | undefined;
}

export function ChangesForm({ revisionNo, csrfToken, failed }: StepFormProps) {
  const kit = useFormKit(quoteChangesTextFormSchema, { failure: failed });
  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      intent="request-changes"
      labels={{ note: 'What should change' }}
    >
      <input type="hidden" name="revisionNo" value={revisionNo} readOnly />
      <Textarea
        label="What should change"
        hint="For example a quantity, an item to leave out, or a question about a line. Staff read it."
        maxLength={MAX_QUOTE_NOTE_LENGTH}
        {...kit.field('note')}
      />
      <FormActions>
        <SubmitButton variant="secondary">Ask for changes</SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

export function DeclineForm({ revisionNo, csrfToken, failed }: StepFormProps) {
  const kit = useFormKit(quoteDeclineTextFormSchema, { failure: failed });
  return (
    <ValidatedForm kit={kit} csrfToken={csrfToken} intent="decline" labels={{ reason: 'Reason' }}>
      <input type="hidden" name="revisionNo" value={revisionNo} readOnly />
      <Textarea
        label="Reason"
        optional
        hint="If you want to tell the store why. At most 500 characters."
        rows={3}
        maxLength={500}
        {...kit.field('reason')}
      />
      <FormActions>
        <SubmitButton variant="secondary">Decline the quotation</SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}
