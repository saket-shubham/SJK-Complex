import { z } from 'zod';
import { calendarDaySchema } from './dates.js';

// The audit log: a record of privileged changes that nothing can edit or delete.

/** Every kind of entry written so far. A later phase adds its own. */
export const AUDIT_ACTIONS = [
  'staff.roles_changed',
  'staff.admin_bootstrapped',
  'staff.mfa_reset',
  'account.mfa_enabled',
  'account.mfa_disabled',
  'account.password_changed',
  'account.password_reset',
  'account.locked',
  'business.submitted',
  'business.resubmitted',
  'business.approved',
  'business.rejected',
  'business.suspended',
  'business.reinstated',
  'business.member_added',
  'business.member_removed',
  'catalogue.category_created',
  'catalogue.category_updated',
  'catalogue.category_availability_changed',
  'catalogue.attribute_created',
  'catalogue.attribute_updated',
  'catalogue.attribute_removed',
  'catalogue.brand_created',
  'catalogue.brand_updated',
  'catalogue.product_created',
  'catalogue.product_updated',
  'catalogue.product_deleted',
  'catalogue.product_submitted',
  'catalogue.product_sent_back',
  'catalogue.product_published',
  'catalogue.product_unpublished',
  'catalogue.variant_created',
  'catalogue.variant_updated',
  'catalogue.price_tier_added',
  'catalogue.price_tier_removed',
  'catalogue.media_uploaded',
  'catalogue.media_approved',
  'catalogue.media_removed',
  'catalogue.import_previewed',
  'catalogue.import_committed',
  'catalogue.collection_created',
  'catalogue.collection_updated',
  'catalogue.collection_visibility_changed',
  'catalogue.collection_product_added',
  'catalogue.collection_product_removed',
  'catalogue.collection_reordered',
  'inventory.warehouse_created',
  'inventory.warehouse_updated',
  'inventory.stock_tracked',
  'inventory.stock_adjusted',
  'inventory.threshold_changed',
  'supplier.created',
  'supplier.updated',
  'supplier.approved',
  'supplier.suspended',
  'supplier.item_set',
  'supplier.item_removed',
  'delivery.pincodes_added',
  'delivery.pincode_updated',
  'delivery.method_created',
  'delivery.method_updated',
  'delivery.rate_set',
  'delivery.rate_removed',
  'order.packing_started',
  'order.shipped',
  'order.delivered',
  'order.cancelled_by_staff',
  'payment.held_for_review',
  'payment.refund_requested',
  'return.accepted',
  'return.rejected',
  'return.received',
  'quote.draft_saved',
  'quote.revision_published',
  'quote.closed',
  'quote.review_handled',
  'account.suspended',
  'account.reinstated',
  'shipment.problem_recorded',
  'shipment.sent_again',
  'order.cancelled_undelivered',
  'report.exported',
] as const;
export const auditActionSchema = z.enum(AUDIT_ACTIONS);
export type AuditAction = z.infer<typeof auditActionSchema>;

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  'staff.roles_changed': 'Staff roles changed',
  'staff.admin_bootstrapped': 'First administrator created from the command line',
  'staff.mfa_reset': 'Two-step sign-in reset by an administrator',
  'account.mfa_enabled': 'Two-step sign-in switched on',
  'account.mfa_disabled': 'Two-step sign-in switched off',
  'account.password_changed': 'Password changed',
  'account.password_reset': 'Password reset by emailed link',
  'account.locked': 'Sign-in locked after repeated wrong passwords',
  'business.submitted': 'Business application sent',
  'business.resubmitted': 'Business application corrected and sent again',
  'business.approved': 'Business approved',
  'business.rejected': 'Business application rejected',
  'business.suspended': 'Business suspended',
  'business.reinstated': 'Business reinstated',
  'business.member_added': 'Member added to a business',
  'business.member_removed': 'Member removed from a business',
  'catalogue.category_created': 'Category added',
  'catalogue.category_updated': 'Category wording changed',
  'catalogue.category_availability_changed': 'Category hidden, shown, restricted or released',
  'catalogue.attribute_created': 'Specification added to a category',
  'catalogue.attribute_updated': 'Specification of a category changed',
  'catalogue.attribute_removed': 'Specification removed from a category',
  'catalogue.brand_created': 'Brand added',
  'catalogue.brand_updated': 'Brand changed',
  'catalogue.product_created': 'Product draft created',
  'catalogue.product_updated': 'Product details changed',
  'catalogue.product_deleted': 'Product draft deleted',
  'catalogue.product_submitted': 'Product sent for review',
  'catalogue.product_sent_back': 'Product sent back to draft',
  'catalogue.product_published': 'Product published',
  'catalogue.product_unpublished': 'Product taken out of the store',
  'catalogue.variant_created': 'Variant added to a product',
  'catalogue.variant_updated': 'Variant or its price changed',
  'catalogue.price_tier_added': 'Quantity price added',
  'catalogue.price_tier_removed': 'Quantity price removed',
  'catalogue.media_uploaded': 'Product picture uploaded',
  'catalogue.media_approved': 'Product picture approved',
  'catalogue.media_removed': 'Product picture removed',
  'catalogue.import_previewed': 'Import file checked',
  'catalogue.import_committed': 'Import file imported',
  'catalogue.collection_created': 'Collection added',
  'catalogue.collection_updated': 'Collection wording changed',
  'catalogue.collection_visibility_changed': 'Collection shown or hidden',
  'catalogue.collection_product_added': 'Product added to a collection',
  'catalogue.collection_product_removed': 'Product removed from a collection',
  'catalogue.collection_reordered': 'Products of a collection put in another order',
  'inventory.warehouse_created': 'Warehouse added',
  'inventory.warehouse_updated': 'Warehouse changed',
  'inventory.stock_tracked': 'Stock record started',
  'inventory.stock_adjusted': 'Stock adjusted',
  'inventory.threshold_changed': 'Low-stock level changed',
  'supplier.created': 'Supplier added',
  'supplier.updated': 'Supplier details changed',
  'supplier.approved': 'Supplier approved',
  'supplier.suspended': 'Supplier suspended',
  'supplier.item_set': 'Supplied item added or its terms changed',
  'supplier.item_removed': 'Supplied item removed',
  'delivery.pincodes_added': 'Delivery PIN codes added',
  'delivery.pincode_updated': 'Delivery PIN code changed',
  'delivery.method_created': 'Delivery method added',
  'delivery.method_updated': 'Delivery method changed',
  'delivery.rate_set': 'Delivery charge set',
  'delivery.rate_removed': 'Delivery charge removed',
  'order.packing_started': 'Packing of an order started',
  'order.shipped': 'Order handed to the carrier',
  'order.delivered': 'Order marked as delivered',
  'order.cancelled_by_staff': 'Paid order cancelled by staff',
  'payment.held_for_review': 'Payment received that could not be used for its order',
  'payment.refund_requested': 'Refund asked of the payment provider',
  'return.accepted': 'Return accepted',
  'return.rejected': 'Return refused',
  'return.received': 'Returned goods received and refunded',
  'quote.draft_saved': 'Draft of a quotation saved',
  'quote.revision_published': 'Quotation sent to the buyer',
  'quote.closed': 'Request for a quotation closed by staff',
  'quote.review_handled': 'Accepted quotation followed up',
  'account.suspended': 'Account suspended by an administrator',
  'account.reinstated': 'Account reinstated by an administrator',
  'shipment.problem_recorded': 'Delivery problem recorded for a shipment',
  'shipment.sent_again': 'Shipment sent again after a delivery problem',
  'order.cancelled_undelivered': 'Order that could not be delivered cancelled and refunded',
  'report.exported': 'Report taken away as a file',
};

/**
 * The detail that says an entry names the code of a sample product. An entry that carries a
 * product code carries this too when the product is sample data, so that the page listing
 * the entry can say "Demo product" beside the code, as every page that shows such a code must.
 */
export const AUDIT_DEMO_PRODUCT_KEY = 'demoProduct';

/** Spread into the details of an entry that names a product code. Adds nothing for a real product. */
export function demoMark(isDemo: boolean): { demoProduct?: true } {
  return isDemo ? { [AUDIT_DEMO_PRODUCT_KEY]: true } : {};
}

export const auditEventSchema = z.object({
  id: z.uuid(),
  occurredAt: z.iso.datetime(),
  /** Who did it. `null` for something the system did, or a command run on the server. */
  actor: z.object({ id: z.uuid(), label: z.string() }).nullable(),
  /** A string, not the enum, so that an older page still lists entries of a newer kind. */
  action: z.string(),
  /**
   * What kind of thing was changed: `user`, `business`, `product`, `category`, `brand`,
   * `collection`, `import`, `warehouse`, `inventory`, `supplier`, `pincode`, `delivery_method`,
   * `order`, `payment`, `return`, `shipment`, `report`, `quote`.
   */
  targetType: z.string(),
  targetId: z.string().nullable(),
  /** Reference of the request that made the change, to find its log lines. */
  requestId: z.string().nullable(),
  /** Details of the change: identifiers, statuses and the reason given. Never personal data. */
  data: z.record(z.string(), z.unknown()),
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

/** Query of `GET /admin/audit`. */
export const auditListQuerySchema = z.object({
  action: auditActionSchema.optional(),
  /** Only entries about one kind of thing: `order`, `user`, `product` and so on. */
  targetType: z
    .string()
    .trim()
    .regex(/^[a-z_]{1,40}$/, 'Use small letters and underscores only')
    .optional(),
  /** With `targetType`: only entries about this one thing, by its reference. */
  targetId: z.string().trim().min(1).max(64).optional(),
  /** Only entries of this day of the UTC calendar or later. */
  from: calendarDaySchema.optional(),
  /** Only entries of this day of the UTC calendar or earlier. */
  to: calendarDaySchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AuditListQuery = z.infer<typeof auditListQuerySchema>;

/** `GET /admin/audit`, newest first. */
export const auditPageSchema = z.object({
  items: z.array(auditEventSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type AuditPage = z.infer<typeof auditPageSchema>;

/** Returns true when `action` is a kind of entry this version of the contracts knows. */
export function isKnownAuditAction(action: string): action is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(action);
}
