import { Textarea, TextInput } from '~/components/ui/field';
import type { FormKit } from '~/components/ui/form';

export const COLLECTION_LABELS = {
  title: 'Title',
  summary: 'Summary',
  sortOrder: 'Position',
  demo: 'Sample data',
};

/** What staff write about a collection: the same fields when it is made and when it is edited. */
export function CollectionWordingFields({ kit }: { kit: FormKit }) {
  return (
    <>
      <TextInput
        label={COLLECTION_LABELS.title}
        hint="The job the products are for: Fit an internal door."
        maxLength={80}
        autoComplete="off"
        {...kit.field('title')}
      />
      <Textarea
        label={COLLECTION_LABELS.summary}
        hint="A sentence or two for buyers: what the products do together. State only what the store knows."
        rows={3}
        maxLength={300}
        {...kit.field('summary')}
      />
      <TextInput
        label={COLLECTION_LABELS.sortOrder}
        hint="Where it stands among the collections, from 0 to 999. Lower numbers come first."
        inputMode="numeric"
        autoComplete="off"
        {...kit.field('sortOrder')}
      />
    </>
  );
}
