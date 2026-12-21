import { TextInput } from '~/components/ui/field';
import type { FormKit } from '~/components/ui/form';
import { formatLength, formatWeight } from '~/lib/format';

export const METHOD_LABELS = {
  code: 'Code',
  name: 'Name customers see',
  maxWeightG: 'Heaviest parcel it takes, in kilograms',
  maxLengthMm: 'Longest parcel it takes, in millimetres',
  sortOrder: 'Position in the list',
  status: 'Status',
};

/** "Up to 20 kg, up to 1.2 m", or "No limits" for a method that takes anything. */
export function limitsText(method: {
  maxWeightG: number | null;
  maxLengthMm: number | null;
}): string {
  const parts = [
    ...(method.maxWeightG === null ? [] : [`up to ${formatWeight(method.maxWeightG)}`]),
    ...(method.maxLengthMm === null ? [] : [`up to ${formatLength(method.maxLengthMm)} long`]),
  ];
  if (parts.length === 0) return 'No limits';
  const text = parts.join(', ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** The fields a delivery method has when it is added and when it is changed. */
export function MethodFields({ kit }: { kit: FormKit }) {
  return (
    <>
      <TextInput
        label={METHOD_LABELS.name}
        hint="2 to 80 characters: Parcel carrier, Goods carrier. Say nothing here about how long it takes."
        maxLength={80}
        autoComplete="off"
        {...kit.field('name')}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextInput
          label={METHOD_LABELS.maxWeightG}
          hint="Such as 20 or 2.5. Leave empty for no limit."
          inputMode="decimal"
          optional
          autoComplete="off"
          {...kit.field('maxWeightG')}
        />
        <TextInput
          label={METHOD_LABELS.maxLengthMm}
          hint="A whole number, such as 1200. Leave empty for no limit."
          inputMode="numeric"
          optional
          autoComplete="off"
          {...kit.field('maxLengthMm')}
        />
      </div>
      <TextInput
        label={METHOD_LABELS.sortOrder}
        hint="A whole number from 0 to 999. Lower numbers come first."
        inputMode="numeric"
        autoComplete="off"
        {...kit.field('sortOrder')}
      />
    </>
  );
}
