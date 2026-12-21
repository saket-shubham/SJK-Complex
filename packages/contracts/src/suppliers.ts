import { z } from 'zod';
import { skuSchema } from './catalogue.js';
import { MAX_PRICE_MINOR } from './catalogue-admin.js';
import { emailSchema, phoneSchema, reasonSchema } from './identity.js';
import { stockItemSchema } from './inventory.js';

// Suppliers: the firms the store buys from. A supplier is a record staff keep for buying; it
// is not a seller, has no account, signs in nowhere and is shown to no customer. Nothing in
// this file is part of a public answer.

export const SUPPLIER_STATUSES = ['pending', 'approved', 'suspended'] as const;
export const supplierStatusSchema = z.enum(SUPPLIER_STATUSES);
export type SupplierStatus = z.infer<typeof supplierStatusSchema>;

export const SUPPLIER_STATUS_LABELS: Record<SupplierStatus, string> = {
  pending: 'Waiting for approval',
  approved: 'Approved',
  suspended: 'Suspended',
};

/** What an administrator can decide about a supplier. */
export const SUPPLIER_DECISIONS = ['approve', 'suspend'] as const;
export const supplierDecisionSchema = z.enum(SUPPLIER_DECISIONS);
export type SupplierDecision = z.infer<typeof supplierDecisionSchema>;

/**
 * The status a decision leads to, or `null` when it cannot be made from where the supplier
 * stands: only a supplier that is not approved can be approved, and only an approved one
 * suspended.
 */
export function supplierStatusAfter(
  status: SupplierStatus,
  decision: SupplierDecision,
): SupplierStatus | null {
  if (decision === 'approve') return status === 'approved' ? null : 'approved';
  return status === 'approved' ? 'suspended' : null;
}

const supplierFields = {
  id: z.uuid(),
  name: z.string(),
  /** The person the store deals with. Personal data: never logged, never in the audit log. */
  contactName: z.string().nullable(),
  contactEmail: z.string().nullable(),
  contactPhone: z.string().nullable(),
  notes: z.string().nullable(),
  status: supplierStatusSchema,
  /** The last decision about the supplier. `null` while none has been made. */
  decision: z
    .object({
      at: z.iso.datetime(),
      by: z.object({ id: z.uuid(), label: z.string() }).nullable(),
    })
    .nullable(),
  /** How many sizes the supplier is on record for. */
  items: z.int().nonnegative(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const adminSupplierSchema = z.object(supplierFields);
export type AdminSupplier = z.infer<typeof adminSupplierSchema>;

/** Query of `GET /admin/suppliers`. */
export const supplierListQuerySchema = z.object({
  /** Part of a name. */
  q: z.string().trim().min(1).max(100).optional(),
  status: supplierStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type SupplierListQuery = z.infer<typeof supplierListQuerySchema>;

/** `GET /admin/suppliers`, by name. */
export const supplierPageSchema = z.object({
  items: z.array(adminSupplierSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type SupplierPage = z.infer<typeof supplierPageSchema>;

/** A size the supplier is on record for, with the terms the store buys it on. */
export const supplierItemSchema = z.object({
  id: z.uuid(),
  item: stockItemSchema,
  /** The supplier's own code for it. */
  supplierSku: z.string().nullable(),
  /**
   * Days the supplier usually needs. A note for buying; it is never shown to a customer and
   * is no delivery time.
   */
  leadTimeDays: z.int().nonnegative().nullable(),
  /** What the store pays for one pack, in paise. Never part of a public answer. */
  costMinor: z.int().nonnegative().nullable(),
});
export type SupplierItem = z.infer<typeof supplierItemSchema>;

/** `GET /admin/suppliers/:id`: the record and the sizes it supplies, by product code. */
export const adminSupplierDetailSchema = z.object({
  ...supplierFields,
  supplies: z.array(supplierItemSchema),
});
export type AdminSupplierDetail = z.infer<typeof adminSupplierDetailSchema>;

/**
 * Body of `POST /admin/suppliers` and of `PATCH /admin/suppliers/:id`. A new supplier waits
 * for an administrator's approval.
 */
export const supplierWriteSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(2).max(100).nullish(),
  contactEmail: emailSchema.nullish(),
  contactPhone: phoneSchema.nullish(),
  notes: z.string().trim().min(1).max(1000).nullish(),
});
export type SupplierWrite = z.infer<typeof supplierWriteSchema>;

/** Body of `POST /admin/suppliers/:id/decision`. Administrators only. */
export const supplierDecisionRequestSchema = z.object({
  decision: supplierDecisionSchema,
  reason: reasonSchema,
});
export type SupplierDecisionRequest = z.infer<typeof supplierDecisionRequestSchema>;

/** The longest time a supplier may be noted as needing: a year. */
export const MAX_LEAD_TIME_DAYS = 365;

/**
 * Body of `PUT /admin/suppliers/:id/items`: put a size on the supplier's record, or change
 * the terms of one that is on it. Only an approved supplier takes a new size.
 */
export const supplierItemWriteSchema = z.object({
  sku: skuSchema,
  supplierSku: z.string().trim().min(1).max(60).nullish(),
  leadTimeDays: z.int().min(0).max(MAX_LEAD_TIME_DAYS).nullish(),
  costMinor: z.int().min(0).max(MAX_PRICE_MINOR).nullish(),
});
export type SupplierItemWrite = z.infer<typeof supplierItemWriteSchema>;
