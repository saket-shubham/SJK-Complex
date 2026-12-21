import type { AttributeDataType, AttributeValues, Specification } from '@app/contracts';

/** One specification a category asks for, as far as checking values is concerned. */
export interface AttributeDefinition {
  code: string;
  label: string;
  dataType: AttributeDataType;
  unit: string | null;
  required: boolean;
  allowedValues: readonly string[];
  sortOrder: number;
}

export interface AttributeProblem {
  code: string;
  message: string;
}

const NUMBER = /^-?\d{1,9}(?:\.\d{1,4})?$/;
const YES = new Set(['yes', 'true', 'y', '1']);
const NO = new Set(['no', 'false', 'n', '0']);

type Read = { ok: true; value: string | number | boolean } | { ok: false; message: string };

function readValue(definition: AttributeDefinition, raw: unknown): Read {
  switch (definition.dataType) {
    case 'text': {
      if (typeof raw !== 'string' && typeof raw !== 'number') {
        return { ok: false, message: 'must be text' };
      }
      const text = String(raw).trim();
      if (text === '' || text.length > 160) {
        return { ok: false, message: 'must be text of 1 to 160 characters' };
      }
      return { ok: true, value: text };
    }
    case 'number': {
      const text =
        typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
      if (!NUMBER.test(text)) {
        return { ok: false, message: 'must be a number, written with digits only' };
      }
      return { ok: true, value: Number(text) };
    }
    case 'option': {
      const text = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      const match = definition.allowedValues.find((allowed) => allowed.toLowerCase() === text);
      if (match === undefined) {
        return { ok: false, message: `must be one of: ${definition.allowedValues.join(', ')}` };
      }
      return { ok: true, value: match };
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return { ok: true, value: raw };
      const text = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      if (YES.has(text)) return { ok: true, value: true };
      if (NO.has(text)) return { ok: true, value: false };
      return { ok: false, message: 'must be yes or no' };
    }
  }
}

/**
 * Checks specification values against what the category asks for and puts each into its
 * stored form: a number as a number, a choice in the spelling of the list, yes/no as a
 * boolean. A value that is blank is left out. A code the category does not know is a problem,
 * not something to keep quietly.
 */
export function checkAttributeValues(
  definitions: readonly AttributeDefinition[],
  values: Readonly<Record<string, unknown>>,
): { values: AttributeValues; problems: AttributeProblem[] } {
  const byCode = new Map(definitions.map((definition) => [definition.code, definition]));
  const checked: AttributeValues = {};
  const problems: AttributeProblem[] = [];

  for (const [code, raw] of Object.entries(values)) {
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
      continue;
    }
    const definition = byCode.get(code);
    if (definition === undefined) {
      problems.push({ code, message: `"${code}" is not a specification of this category` });
      continue;
    }
    const read = readValue(definition, raw);
    if (read.ok) checked[code] = read.value;
    else problems.push({ code, message: `${definition.label} ${read.message}` });
  }
  return { values: checked, problems };
}

/** The required specifications that `values` does not have. */
export function missingRequired(
  definitions: readonly AttributeDefinition[],
  values: Readonly<Record<string, unknown>>,
): AttributeDefinition[] {
  return definitions.filter(
    (definition) => definition.required && values[definition.code] === undefined,
  );
}

/**
 * Stored values that no longer fit: the category was changed, or the product was moved to
 * another one. Used to decide whether a product may be published.
 */
export function staleValues(
  definitions: readonly AttributeDefinition[],
  values: Readonly<Record<string, unknown>>,
): AttributeProblem[] {
  return checkAttributeValues(definitions, values).problems;
}

/** A stored specification value as the store shows it. `undefined` for anything else. */
export function displayValue(value: unknown): string | undefined {
  // Stored values are text, numbers and yes/no. Anything else is not a value to show.
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string' && value !== '') return value;
  return undefined;
}

function show(definition: AttributeDefinition, value: string): Specification {
  return { code: definition.code, label: definition.label, value, unit: definition.unit };
}

/**
 * Values ready to show, in the category's order. A value whose specification the category
 * no longer has is not shown.
 */
export function toSpecifications(
  definitions: readonly AttributeDefinition[],
  values: Readonly<Record<string, unknown>>,
): Specification[] {
  return [...definitions]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label))
    .flatMap((definition) => {
      const value = displayValue(values[definition.code]);
      return value === undefined ? [] : [show(definition, value)];
    });
}
