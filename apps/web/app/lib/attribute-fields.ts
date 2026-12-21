import type { AttributeValues, CategoryAttribute } from '@app/contracts';

// A category's specifications as form fields.
//
// Which specifications a product has depends on its category, so they cannot be fields of a
// fixed schema. Each one is a field named `attr_` and its code (`attr_material`). The page
// draws them from the list the API sent, the action collects them, and the API, which knows
// the category, is the one that checks the values.

const PREFIX = 'attr_';

/** The name of the form field that holds a specification's value. */
export function attributeField(code: string): string {
  return `${PREFIX}${code}`;
}

/**
 * The specification values of a submitted form, by code. A box left empty is left out: the
 * API treats a value that is absent as "not stated".
 */
export function attributesFrom(fields: Readonly<Record<string, string>>): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(fields)) {
    if (name.startsWith(PREFIX) && value.trim() !== '') {
      values[name.slice(PREFIX.length)] = value.trim();
    }
  }
  return values;
}

/**
 * How the API's names for these fields (`attributes.material`) map to the form's
 * (`attr_material`), for every specification field the form sent.
 */
export function attributeRenames(fields: Readonly<Record<string, string>>): Record<string, string> {
  const renames: Record<string, string> = {};
  for (const name of Object.keys(fields)) {
    if (name.startsWith(PREFIX)) renames[`attributes.${name.slice(PREFIX.length)}`] = name;
  }
  return renames;
}

/** Stored values as the text a form starts with: a number as digits, yes/no as words. */
export function attributeFormValues(values: AttributeValues): Record<string, string> {
  const text: Record<string, string> = {};
  for (const [code, value] of Object.entries(values)) {
    text[attributeField(code)] =
      typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
  }
  return text;
}

/** The label of each specification field, for the list of problems above a form. */
export function attributeLabels(definitions: readonly CategoryAttribute[]): Record<string, string> {
  return Object.fromEntries(
    definitions.map((definition) => [attributeField(definition.code), definition.label]),
  );
}

/** A stored value as a person reads it: "Yes", "40 mm", "Brass". */
export function attributeText(
  definition: Pick<CategoryAttribute, 'unit'> | undefined,
  value: string | number | boolean,
): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const unit = definition?.unit ?? null;
  return unit === null ? String(value) : `${value}\u00A0${unit}`;
}
