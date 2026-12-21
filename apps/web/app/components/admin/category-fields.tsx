import type { SegmentCode } from '@app/contracts';
import { Checkbox, Textarea, TextInput } from '~/components/ui/field';
import type { FormKit } from '~/components/ui/form';
import { SEGMENTS } from '~/site/navigation';

export const CATEGORY_LABELS = {
  name: 'Name',
  navLabel: 'Short name for menus',
  description: 'Description',
  includes: 'What it includes',
  sortOrder: 'Position in the list',
  parentId: 'Part of',
  reason: 'Reason',
};

interface CategoryWordingFieldsProps {
  kit: FormKit;
  /** The buyer groups the category is listed under now. */
  segments?: readonly SegmentCode[];
}

/**
 * A category's wording and where it is listed. The buyer groups are tick boxes that share
 * one name; the action reads them as a list.
 */
export function CategoryWordingFields({ kit, segments = [] }: CategoryWordingFieldsProps) {
  return (
    <>
      <TextInput
        label={CATEGORY_LABELS.name}
        hint="As it is written on the category's page: Door and window fittings."
        maxLength={80}
        autoComplete="off"
        {...kit.field('name')}
      />
      <TextInput
        label={CATEGORY_LABELS.navLabel}
        hint="At most 24 characters, for the menu: Door & window."
        maxLength={24}
        autoComplete="off"
        {...kit.field('navLabel')}
      />
      <Textarea
        label={CATEGORY_LABELS.description}
        hint="One or two sentences, 10 to 240 characters. Shown on the category's page and to search engines."
        maxLength={240}
        rows={3}
        {...kit.field('description')}
      />
      <Textarea
        label={CATEGORY_LABELS.includes}
        hint="One kind of item to a line, at most 12: Hinges, Handles, Tower bolts."
        rows={5}
        optional
        {...kit.field('includes')}
      />
      <fieldset>
        <legend className="font-semibold">Listed for</legend>
        <p className="mt-1 text-sm text-ink-muted">
          The "shop by requirement" pages that list this category.
        </p>
        {SEGMENTS.map((segment) => (
          <Checkbox
            key={segment.code}
            name="segments"
            value={segment.code}
            label={segment.navLabel}
            defaultChecked={segments.includes(segment.code)}
          />
        ))}
      </fieldset>
      <TextInput
        label={CATEGORY_LABELS.sortOrder}
        hint="Lower numbers come first. The categories the store opened with are 10 to 80."
        inputMode="numeric"
        autoComplete="off"
        {...kit.field('sortOrder')}
      />
    </>
  );
}
