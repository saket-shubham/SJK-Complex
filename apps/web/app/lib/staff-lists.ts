// What the staff lists share: reading a choice from the address, the query of the API for a
// list, and the address of each other choice; and the choices of the lists of the catalogue,
// of businesses, of staff and of the audit log. Orders, shipments and returns are in
// `order-lists.ts`.
//
// Every choice is in the address and is read on the server. A value that makes no sense is
// dropped without a word, each on its own.
import {
  adminBrandListQuerySchema,
  adminBusinessListQuerySchema,
  adminCategoryListQuerySchema,
  adminProductListQuerySchema,
  auditListQuerySchema,
  staffListQuerySchema,
} from '@app/contracts';
import type { z } from 'zod';

/** How many rows a page of a staff list has. */
export const STAFF_LIST_PAGE_SIZE = 25;

/** The page number above which no list goes: beyond it an address is read as page 1. */
const MAX_PAGE = 100_000;

/** One value from the address, or nothing when it is missing, empty or fails its schema. */
export function readChoice<T>(schema: z.ZodType<T>, value: string | null): T | undefined {
  if (value === null || value.trim() === '') return undefined;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** A page number from the address. Anything that is not one is page 1. */
export function readPage(value: string | null): number {
  // Digits only: "1e3" and "0x10" are numbers to a computer and nonsense in an address.
  if (value === null || !/^\d{1,6}$/.test(value)) return 1;
  const page = Number(value);
  return page < 1 || page > MAX_PAGE ? 1 : page;
}

/** What is chosen, by its name in the address. Nothing chosen is `null`, empty or left out. */
type Choices = Readonly<Record<string, string | null | undefined>>;

function add(query: URLSearchParams, choices: Choices): void {
  for (const [name, value] of Object.entries(choices)) {
    if (value !== undefined && value !== null && value !== '') query.set(name, value);
  }
}

/** The query of the API for one page of a list with these choices. */
export function listApiQuery(choices: Choices, page: number): string {
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(STAFF_LIST_PAGE_SIZE),
  });
  add(query, choices);
  return query.toString();
}

/** The address of a list with these choices. The page is named only after the first. */
export function listAddress(path: string, choices: Choices, page = 1): string {
  const query = new URLSearchParams();
  add(query, choices);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? path : `${path}?${text}`;
}

/** True when one of these choices is made. */
export function isNarrowed(choices: Choices): boolean {
  return listAddress('', choices) !== '';
}

/** "3 brands: In use, matching "steel"": what a list holds, and what it is narrowed to. */
export function listCaption(
  total: number,
  [one, many]: readonly [one: string, many: string],
  narrowedTo: readonly (string | null)[] = [],
): string {
  const count = `${total} ${total === 1 ? one : many}`;
  const parts = narrowedTo.filter((part) => part !== null);
  return parts.length === 0 ? count : `${count}: ${parts.join(', ')}`;
}

/** What was searched for, as a caption says it, or `null` when nothing was. */
export function matching(q: string): string | null {
  return q === '' ? null : `matching "${q}"`;
}

// --- The catalogue ------------------------------------------------------------------------

export function readProductListState(params: URLSearchParams) {
  const { shape } = adminProductListQuerySchema;
  return {
    state: readChoice(shape.state, params.get('state')) ?? null,
    categoryId: readChoice(shape.categoryId, params.get('categoryId')) ?? null,
    q: readChoice(shape.q, params.get('q')) ?? '',
    page: readPage(params.get('page')),
  };
}
export type ProductListState = ReturnType<typeof readProductListState>;

export function readCategoryListState(params: URLSearchParams) {
  const { shape } = adminCategoryListQuerySchema;
  return {
    q: readChoice(shape.q, params.get('q')) ?? '',
    status: readChoice(shape.status, params.get('status')) ?? null,
  };
}
export type CategoryListState = ReturnType<typeof readCategoryListState>;

export function readBrandListState(params: URLSearchParams) {
  const { shape } = adminBrandListQuerySchema;
  return {
    q: readChoice(shape.q, params.get('q')) ?? '',
    status: readChoice(shape.status, params.get('status')) ?? null,
    page: readPage(params.get('page')),
  };
}
export type BrandListState = ReturnType<typeof readBrandListState>;

// --- Businesses and staff -----------------------------------------------------------------

export function readBusinessListState(params: URLSearchParams) {
  const { shape } = adminBusinessListQuerySchema;
  return {
    status: readChoice(shape.status, params.get('status')) ?? null,
    q: readChoice(shape.q, params.get('q')) ?? '',
    page: readPage(params.get('page')),
  };
}
export type BusinessListState = ReturnType<typeof readBusinessListState>;

export function readStaffListState(params: URLSearchParams) {
  const { shape } = staffListQuerySchema;
  return {
    q: readChoice(shape.q, params.get('q')) ?? '',
    role: readChoice(shape.role, params.get('role')) ?? null,
    page: readPage(params.get('page')),
  };
}
export type StaffListState = ReturnType<typeof readStaffListState>;

// --- The audit log ------------------------------------------------------------------------

export function readAuditListState(params: URLSearchParams) {
  const { shape } = auditListQuerySchema;
  const targetType = readChoice(shape.targetType, params.get('targetType')) ?? null;
  return {
    action: readChoice(shape.action, params.get('action')) ?? null,
    targetType,
    // A reference says nothing without the kind of thing it belongs to.
    targetId:
      targetType === null ? null : (readChoice(shape.targetId, params.get('targetId')) ?? null),
    from: readChoice(shape.from, params.get('from')) ?? null,
    to: readChoice(shape.to, params.get('to')) ?? null,
    page: readPage(params.get('page')),
  };
}
export type AuditListState = ReturnType<typeof readAuditListState>;
