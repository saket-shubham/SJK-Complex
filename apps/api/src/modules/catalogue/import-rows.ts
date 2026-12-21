import {
  IMPORT_ATTRIBUTE_PREFIX,
  IMPORT_REPORT_COLUMNS,
  IMPORT_COLUMNS,
  IMPORT_MAX_ROWS,
  IMPORT_REQUIRED_COLUMNS,
  MAX_PRICE_MINOR,
  attributeCodeSchema,
  packUnitSchema,
  parseRupees,
  saleModeSchema,
  skuSchema,
  type AttributeValues,
  type PackUnit,
  type SaleMode,
} from '@app/contracts';
import { checkAttributeValues, type AttributeDefinition } from './attributes.js';
import { parseCsv } from './csv.js';

// Reading an import file: pure checks, with everything they need to know about the
// catalogue handed in. The same function runs when a file is previewed and again when it is
// committed, so a row cannot be imported on the strength of a check that is out of date.

/** What the checks need to know about the catalogue as it stands. */
export interface ImportContext {
  /** Categories by slug. */
  categories: ReadonlyMap<
    string,
    { id: string; restricted: boolean; definitions: readonly AttributeDefinition[] }
  >;
  /** Brands by slug. */
  brands: ReadonlyMap<string, { id: string }>;
  /** Every code in the catalogue. */
  skus: ReadonlySet<string>;
  /** Every product in the catalogue, as `categoryId|title in lower case`. */
  products: ReadonlySet<string>;
}

/** One variant a row would create, with the product it belongs to. */
export interface PlannedVariant {
  /** Rows with the same key are the variants of one product. */
  productKey: string;
  title: string;
  categoryId: string;
  brandId: string | null;
  description: string;
  demo: boolean;
  sku: string;
  name: string | null;
  packQuantity: number;
  packUnit: PackUnit;
  priceMinor: number;
  minQuantity: number;
  quantityStep: number;
  saleMode: SaleMode;
  attributes: AttributeValues;
}

export interface ReadRow {
  /** The row's number in the file, counting the heading row as 1. */
  rowNumber: number;
  /** The row as it was read: column and value, in the file's order. */
  cells: [column: string, value: string][];
  errors: string[];
  /** Present when the row has no errors. */
  planned?: PlannedVariant;
}

export type ReadImport =
  | { ok: true; columns: string[]; rows: ReadRow[] }
  /** The file as a whole cannot be read: nothing is stored. */
  | { ok: false; message: string };

const WHOLE_NUMBER = /^\d{1,6}$/;
const YES = new Set(['yes', 'true', 'y', '1']);
const NO = new Set(['no', 'false', 'n', '0', '']);

/** Columns the report of rejected rows adds. They are skipped, never read or stored. */
const REPORT_COLUMNS = new Set<string>(IMPORT_REPORT_COLUMNS);

function readColumns(heading: readonly string[]): ReadImport | string[] {
  const columns = heading.map((cell) => cell.trim().toLowerCase());
  const known = new Set<string>(IMPORT_COLUMNS);
  const unknown = columns.filter((column) => {
    if (known.has(column) || REPORT_COLUMNS.has(column)) return false;
    if (!column.startsWith(IMPORT_ATTRIBUTE_PREFIX)) return true;
    return !attributeCodeSchema.safeParse(column.slice(IMPORT_ATTRIBUTE_PREFIX.length)).success;
  });
  if (unknown.length > 0) {
    return {
      ok: false,
      message: `The heading row has columns the import does not know: ${unknown
        .map((column) => `"${column}"`)
        .join(', ')}. Specifications are named "${IMPORT_ATTRIBUTE_PREFIX}" and the code.`,
    };
  }
  const repeated = columns.find((column, index) => columns.indexOf(column) !== index);
  if (repeated !== undefined) {
    return { ok: false, message: `The heading row has the column "${repeated}" twice.` };
  }
  const missing = IMPORT_REQUIRED_COLUMNS.filter((column) => !columns.includes(column));
  if (missing.length > 0) {
    return { ok: false, message: `The heading row has no column: ${missing.join(', ')}.` };
  }
  return columns;
}

function readVariant(
  values: ReadonlyMap<string, string>,
  context: ImportContext,
  errors: string[],
): PlannedVariant | undefined {
  const text = (column: string): string => values.get(column) ?? '';

  const title = text('product_title');
  if (title.length < 3 || title.length > 160) {
    errors.push('product_title must be 3 to 160 characters.');
  }

  const categorySlug = text('category').toLowerCase();
  const category = context.categories.get(categorySlug);
  if (category === undefined) {
    errors.push(`category "${text('category')}" does not exist. Use the category's address name.`);
  } else if (category.restricted) {
    errors.push(`category "${categorySlug}" is restricted: nothing in it may be sold.`);
  }

  const brandSlug = text('brand').toLowerCase();
  const brand = brandSlug === '' ? undefined : context.brands.get(brandSlug);
  if (brandSlug !== '' && brand === undefined) {
    errors.push(`brand "${text('brand')}" does not exist. Add the brand first.`);
  }

  const description = text('description');
  if (description.length > 2000) errors.push('description is longer than 2000 characters.');

  const sku = text('sku').toUpperCase();
  if (!skuSchema.safeParse(sku).success) {
    errors.push('sku must be 3 to 40 capitals and digits joined by single hyphens.');
  }

  const name = text('variant_name');
  if (name.length > 80) errors.push('variant_name is longer than 80 characters.');

  const wholeNumber = (column: string, fallback?: number): number => {
    const raw = text(column);
    if (raw === '' && fallback !== undefined) return fallback;
    const value = WHOLE_NUMBER.test(raw) ? Number(raw) : 0;
    if (value < 1 || value > 100_000) {
      errors.push(`${column} must be a whole number from 1 to 100000.`);
    }
    return value;
  };
  const packQuantity = wholeNumber('pack_quantity');
  const minQuantity = wholeNumber('min_quantity', 1);
  const quantityStep = wholeNumber('quantity_step', 1);

  const packUnit = packUnitSchema.safeParse(text('pack_unit').toLowerCase());
  if (!packUnit.success) {
    errors.push(`pack_unit must be one of: ${packUnitSchema.options.join(', ')}.`);
  }

  const saleMode = saleModeSchema.safeParse(text('sale_mode').toLowerCase() || 'buy');
  if (!saleMode.success) {
    errors.push(`sale_mode must be one of: ${saleModeSchema.options.join(', ')}.`);
  }

  const priceMinor = parseRupees(text('price'));
  if (priceMinor === null || priceMinor > MAX_PRICE_MINOR) {
    errors.push('price must be an amount in rupees such as 240 or 240.50, with no symbol.');
  } else if (priceMinor === 0 && saleMode.success && saleMode.data === 'buy') {
    errors.push('price must be above zero unless sale_mode is quote_only.');
  }

  const demoText = text('demo').toLowerCase();
  if (!YES.has(demoText) && !NO.has(demoText)) errors.push('demo must be yes or no.');

  const given: Record<string, string> = {};
  for (const [column, value] of values) {
    if (column.startsWith(IMPORT_ATTRIBUTE_PREFIX)) {
      given[column.slice(IMPORT_ATTRIBUTE_PREFIX.length)] = value;
    }
  }
  const attributes = checkAttributeValues(category?.definitions ?? [], given);
  if (category !== undefined) {
    for (const problem of attributes.problems) errors.push(`${problem.message}.`);
  }

  if (
    errors.length > 0 ||
    category === undefined ||
    priceMinor === null ||
    !packUnit.success ||
    !saleMode.success
  ) {
    return undefined;
  }
  return {
    productKey: `${category.id}|${title.toLowerCase()}`,
    title,
    categoryId: category.id,
    brandId: brand?.id ?? null,
    description,
    demo: YES.has(demoText),
    sku,
    name: name === '' ? null : name,
    packQuantity,
    packUnit: packUnit.data,
    priceMinor,
    minQuantity,
    quantityStep,
    saleMode: saleMode.data,
    attributes: attributes.values,
  };
}

/**
 * Reads an import file and checks every row. A row is either ready, with the variant it
 * would create, or rejected, with every reason.
 *
 * Duplicates are rejected, never merged: a code that is already in the catalogue, a code
 * that appears twice in the file, and a product that already exists. A product is imported
 * whole or not at all, so one rejected row rejects the other rows of the same product.
 */
export function readImport(text: string, context: ImportContext): ReadImport {
  const parsed = parseCsv(text);
  if (!parsed.ok) return parsed;
  const [heading, ...lines] = parsed.rows;
  if (heading === undefined) return { ok: false, message: 'The file is empty.' };
  const columns = readColumns(heading);
  if (!Array.isArray(columns)) return columns;
  if (lines.length === 0) {
    return { ok: false, message: 'The file has a heading row and no rows of products.' };
  }
  if (lines.length > IMPORT_MAX_ROWS) {
    return {
      ok: false,
      message: `The file has ${lines.length} rows of products. One file may hold ${IMPORT_MAX_ROWS}: split it.`,
    };
  }

  const rows: ReadRow[] = lines.map((line, index) => {
    const errors: string[] = [];
    if (line.length > columns.length) {
      errors.push(`The row has ${line.length} values and the heading row ${columns.length}.`);
    }
    const cells = columns.flatMap((column, at): [string, string][] =>
      REPORT_COLUMNS.has(column) ? [] : [[column, (line[at] ?? '').trim()]],
    );
    const planned = readVariant(new Map(cells), context, errors);
    return {
      rowNumber: index + 2,
      cells,
      errors,
      ...(errors.length === 0 && planned !== undefined ? { planned } : {}),
    };
  });

  const reject = (row: ReadRow, reason: string): void => {
    row.errors.push(reason);
    delete row.planned;
  };

  // Codes: one row per code in the file, and none that the catalogue already has.
  const firstRowOfSku = new Map<string, number>();
  for (const row of rows) {
    const sku = new Map(row.cells).get('sku')?.toUpperCase() ?? '';
    if (sku === '') continue;
    const first = firstRowOfSku.get(sku);
    if (first !== undefined) {
      reject(row, `sku ${sku} is also on row ${first}. A code can be used once.`);
      continue;
    }
    firstRowOfSku.set(sku, row.rowNumber);
    if (context.skus.has(sku)) reject(row, `sku ${sku} is already in the catalogue.`);
  }

  /** What says which product a row belongs to, whether or not the row passed. */
  const keyOf = (row: ReadRow): string => {
    const values = new Map(row.cells);
    const category = context.categories.get((values.get('category') ?? '').toLowerCase());
    return `${category?.id ?? values.get('category') ?? ''}|${(values.get('product_title') ?? '').toLowerCase()}`;
  };

  // Products: the product must be new, and its rows must agree.
  for (const row of rows) {
    if (context.products.has(keyOf(row))) {
      reject(
        row,
        'A product with this title already exists in this category. Add variants to it in the back office.',
      );
    }
  }
  const firstOfProduct = new Map<string, ReadRow>();
  for (const row of rows) {
    const { planned } = row;
    if (planned === undefined) continue;
    const first = firstOfProduct.get(planned.productKey);
    if (first?.planned === undefined) {
      firstOfProduct.set(planned.productKey, row);
      continue;
    }
    const differs = (['brandId', 'description', 'demo'] as const).filter(
      (field) => first.planned?.[field] !== planned[field],
    );
    if (differs.length > 0) {
      reject(
        row,
        `brand, description and demo must be the same on every row of a product; this row differs from row ${first.rowNumber}.`,
      );
    }
  }

  // A product is imported whole or not at all.
  const rejectedRowOf = new Map<string, number>();
  for (const row of rows) {
    if (row.errors.length > 0 && !rejectedRowOf.has(keyOf(row))) {
      rejectedRowOf.set(keyOf(row), row.rowNumber);
    }
  }
  for (const row of rows) {
    const rejected = rejectedRowOf.get(keyOf(row));
    if (row.errors.length === 0 && rejected !== undefined) {
      reject(row, `Row ${rejected} of the same product was rejected. A product is imported whole.`);
    }
  }

  return { ok: true, columns: columns.filter((column) => !REPORT_COLUMNS.has(column)), rows };
}
