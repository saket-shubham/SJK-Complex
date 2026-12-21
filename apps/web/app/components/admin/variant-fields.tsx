import {
  PACK_UNIT_LABELS,
  packUnitSchema,
  SALE_MODE_LABELS,
  saleModeSchema,
  VARIANT_STATUS_LABELS,
  VARIANT_STATUSES,
  type AdminProduct,
  type AttributeValues,
} from '@app/contracts';
import { Select, TextInput } from '~/components/ui/field';
import type { FormKit } from '~/components/ui/form';
import { attributeLabels, attributeText } from '~/lib/attribute-fields';
import { SpecificationFields } from './catalogue';

const LABELS = {
  sku: 'Product code',
  name: 'Name of this size',
  packQuantity: 'A pack holds',
  packUnit: 'Counted in',
  saleMode: 'How it is sold',
  price: 'Price of one pack, in rupees',
  minQuantity: 'Fewest packs in one order',
  quantityStep: 'Ordered in steps of',
  sortOrder: 'Position in the list',
  status: 'Status',
  shippingWeightG: 'Weight of one pack as it is sent, in grams',
  shippingLengthMm: 'Its longest side, in millimetres',
};

/** The label of every field of a size's form, for the list of problems above it. */
export function variantLabels(product: AdminProduct): Record<string, string> {
  return { ...LABELS, ...attributeLabels(product.attributeSchema) };
}

interface VariantFieldsProps {
  kit: FormKit;
  product: AdminProduct;
  /** A size that exists can be taken off sale; a new one starts on sale. */
  withStatus?: boolean;
  /** The specifications the size holds now, when it exists. */
  current?: AttributeValues;
}

/**
 * The fields of one size or pack: its code, what a pack holds, its price and the order
 * quantities, then the specifications that the product does not give for all its sizes.
 */
export function VariantFields({
  kit,
  product,
  withStatus = false,
  current = {},
}: VariantFieldsProps) {
  // A specification given for the whole product is not asked for again, unless this size
  // already holds a value of its own for it: that value must stay visible and editable.
  const isShared = (code: string): boolean =>
    product.attributes[code] !== undefined && current[code] === undefined;
  const shared = product.attributeSchema.filter((definition) => isShared(definition.code));
  const own = product.attributeSchema.filter((definition) => !isShared(definition.code));

  return (
    <>
      <TextInput
        label={LABELS.sku}
        hint={
          product.everPublished
            ? 'The code is fixed, because the product has been in the store.'
            : 'Capital letters and digits, joined by single hyphens: HNG-100-SS. No other item may have the same code. It is fixed once the product has been in the store.'
        }
        readOnly={product.everPublished}
        maxLength={40}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        {...kit.field('sku')}
      />
      <TextInput
        label={LABELS.name}
        hint="What sets it apart from the other sizes: 100 mm, Pack of 200. Leave empty when the product has only one."
        maxLength={80}
        optional
        autoComplete="off"
        {...kit.field('name')}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextInput
          label={LABELS.packQuantity}
          hint="How many are in one pack. Prices and order quantities are for packs."
          inputMode="numeric"
          autoComplete="off"
          {...kit.field('packQuantity')}
        />
        <Select label={LABELS.packUnit} {...kit.field('packUnit')}>
          {packUnitSchema.options.map((unit) => (
            <option key={unit} value={unit}>
              {PACK_UNIT_LABELS[unit]}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Select label={LABELS.saleMode} {...kit.field('saleMode')}>
          {saleModeSchema.options.map((mode) => (
            <option key={mode} value={mode}>
              {SALE_MODE_LABELS[mode]}
            </option>
          ))}
        </Select>
        <TextInput
          label={LABELS.price}
          hint="Such as 240 or 240.50, with no symbol. 0 for an item sold by quotation only."
          inputMode="decimal"
          autoComplete="off"
          {...kit.field('price')}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <TextInput
          label={LABELS.minQuantity}
          inputMode="numeric"
          autoComplete="off"
          {...kit.field('minQuantity')}
        />
        <TextInput
          label={LABELS.quantityStep}
          hint="1 for any number of packs."
          inputMode="numeric"
          autoComplete="off"
          {...kit.field('quantityStep')}
        />
        <TextInput
          label={LABELS.sortOrder}
          hint="Lower numbers come first."
          inputMode="numeric"
          autoComplete="off"
          {...kit.field('sortOrder')}
        />
      </div>
      {withStatus ? (
        <Select
          label={LABELS.status}
          hint="A size that is not on sale stays here and is not shown in the store. One shown as unavailable is listed on the product page without a price and cannot be ordered."
          {...kit.field('status')}
        >
          {VARIANT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {VARIANT_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      ) : null}

      <fieldset className="space-y-5 rounded-lg border border-border p-4">
        <legend className="px-1 font-semibold">Packed for sending</legend>
        <p className="max-w-prose text-sm text-ink-muted">
          Used to tell a customer whether an order fits a delivery method. Leave a box empty while
          nobody has weighed or measured the pack: the store then says it does not know.
        </p>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextInput
            label={LABELS.shippingWeightG}
            hint="A whole number of grams: 750."
            inputMode="numeric"
            optional
            autoComplete="off"
            {...kit.field('shippingWeightG')}
          />
          <TextInput
            label={LABELS.shippingLengthMm}
            hint="A whole number of millimetres: 420."
            inputMode="numeric"
            optional
            autoComplete="off"
            {...kit.field('shippingLengthMm')}
          />
        </div>
      </fieldset>

      {product.attributeSchema.length > 0 ? (
        <fieldset className="space-y-5 rounded-lg border border-border p-4">
          <legend className="px-1 font-semibold">Specifications of this size</legend>
          {shared.length > 0 ? (
            <p className="max-w-prose text-sm text-ink-muted">
              Given for the whole product:{' '}
              {shared
                .map((definition) => {
                  const value = product.attributes[definition.code];
                  return value === undefined
                    ? definition.label
                    : `${definition.label} ${attributeText(definition, value)}`;
                })
                .join(', ')}
              .
            </p>
          ) : null}
          {own.length > 0 ? (
            <SpecificationFields kit={kit} definitions={own} requiredHere />
          ) : (
            <p className="max-w-prose text-sm text-ink-muted">
              Every specification of this category is given for the whole product.
            </p>
          )}
        </fieldset>
      ) : null}
    </>
  );
}
