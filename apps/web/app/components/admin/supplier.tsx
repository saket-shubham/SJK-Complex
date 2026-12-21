import { SUPPLIER_STATUS_LABELS, type SupplierStatus } from '@app/contracts';
import { StatusPill, type Tone } from '~/components/status-pill';
import { Textarea, TextInput } from '~/components/ui/field';
import type { FormKit } from '~/components/ui/form';

const TONES: Record<SupplierStatus, Tone> = {
  pending: 'warning',
  approved: 'success',
  suspended: 'danger',
};

/** Where a supplier stands, as a label that does not rely on colour. */
export function SupplierStatusPill({ status }: { status: SupplierStatus }) {
  return <StatusPill tone={TONES[status]}>{SUPPLIER_STATUS_LABELS[status]}</StatusPill>;
}

export const SUPPLIER_LABELS = {
  name: 'Name of the firm',
  contactName: 'Person the store deals with',
  contactEmail: 'Their email address',
  contactPhone: 'Their mobile number',
  notes: 'Notes',
};

/** The fields of a supplier's record: the same when it is added and when it is changed. */
export function SupplierFields({ kit }: { kit: FormKit }) {
  return (
    <>
      <TextInput
        label={SUPPLIER_LABELS.name}
        hint="2 to 120 characters. No other supplier may have the same name."
        maxLength={120}
        autoComplete="off"
        {...kit.field('name')}
      />
      <TextInput
        label={SUPPLIER_LABELS.contactName}
        maxLength={100}
        optional
        autoComplete="off"
        {...kit.field('contactName')}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextInput
          label={SUPPLIER_LABELS.contactEmail}
          type="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          optional
          autoComplete="off"
          {...kit.field('contactEmail')}
        />
        <TextInput
          label={SUPPLIER_LABELS.contactPhone}
          hint="Ten digits, with or without +91."
          type="tel"
          inputMode="tel"
          optional
          autoComplete="off"
          {...kit.field('contactPhone')}
        />
      </div>
      <Textarea
        label={SUPPLIER_LABELS.notes}
        hint="What the store buys from them, and on what terms. Up to 1000 characters."
        maxLength={1000}
        optional
        {...kit.field('notes')}
      />
    </>
  );
}
