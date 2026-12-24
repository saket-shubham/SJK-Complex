# Entity relationship diagrams

Produced on 22 December 2026 from [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) by a script that reads every model, its `@@map` name, keys and relations. The columns shown besides keys, and the rules under each diagram, were chosen by hand from the migrations in `apps/api/prisma/migrations`. The schema was still being worked on that day. Compared with the finished schema on 23 December 2026: all 57 tables are drawn, and every column name drawn exists; the relations and the rules under each diagram were not checked again one by one.

For what the tables are for, see [DATA_MODEL.md](DATA_MODEL.md).

How to read: `||--o{` is one to many; `|o--o{` means the reference may be empty; `||--o|` is at most one. A table drawn without columns belongs to another diagram. All amounts are whole paise (`_minor`). `enum` marks a fixed list of values.

## Identity and business

```mermaid
erDiagram
  users ||--o{ user_roles : "user_id"
  users |o--o{ user_roles : "granted_by"
  users ||--o{ sessions : "user_id"
  users ||--o{ auth_tokens : "user_id"
  users |o--o{ businesses : "reviewed_by"
  businesses ||--o{ memberships : "business_id"
  users ||--o{ memberships : "user_id"
  users |o--o{ addresses : "user_id"
  businesses |o--o{ addresses : "business_id"
  users {
    uuid id PK
    string email UK
    timestamp email_verified_at
    enum status
    timestamp locked_until
    timestamp mfa_enabled_at
  }
  user_roles {
    uuid user_id PK, FK
    enum role PK
    uuid granted_by FK
  }
  sessions {
    uuid id PK
    uuid user_id FK
    string token_hash UK
    timestamp expires_at
    timestamp revoked_at
    boolean mfa_pending
  }
  auth_tokens {
    uuid id PK
    uuid user_id FK
    enum purpose
    string token_hash UK
    timestamp expires_at
    timestamp used_at
  }
  businesses {
    uuid id PK
    string legal_name
    string gstin
    enum status
    uuid reviewed_by FK
  }
  memberships {
    uuid id PK
    uuid business_id FK
    uuid user_id FK
    enum role
    enum status
    timestamp removed_at
  }
  addresses {
    uuid id PK
    uuid user_id FK
    uuid business_id FK
    string state
    string pin_code
    boolean is_default_shipping
    boolean is_default_billing
  }
```

**Rules the database keeps**

- An email address is stored in lower case. `user_roles.role` can never be `seller`, and nobody is recorded as granting their own role.
- A session is revoked with a reason or not at all.
- A tax number (GSTIN) is in use by at most one business that is not rejected.
- An account has at most one active membership, and a business at most one active owner.
- An address belongs to an account or a business, never both; it is in India, with a six-digit PIN code; an account has at most one default for deliveries and one for billing.

## Catalogue and search

```mermaid
erDiagram
  categories |o--o{ categories : "parent_id"
  categories ||--o{ category_attributes : "category_id"
  categories ||--o{ products : "category_id"
  brands |o--o{ products : "brand_id"
  products ||--o{ variants : "product_id"
  sellers ||--o{ offers : "seller_id"
  variants ||--o{ offers : "variant_id"
  offers ||--o{ price_tiers : "offer_id"
  products ||--o{ product_media : "product_id"
  variants |o--o{ product_media : "variant_id"
  import_jobs ||--o{ import_rows : "job_id"
  products ||--o{ product_search : "product_id"
  categories {
    uuid id PK
    uuid parent_id FK
    string slug UK
    boolean is_restricted
    enum status
  }
  category_attributes {
    uuid id PK
    uuid category_id FK
    string code
    enum data_type
    boolean is_required
    boolean is_filterable
  }
  brands {
    uuid id PK
    string slug UK
    enum status
  }
  products {
    uuid id PK
    uuid category_id FK
    uuid brand_id FK
    string slug UK
    json attributes
    enum publication_state
    boolean is_demo
  }
  variants {
    uuid id PK
    uuid product_id FK
    string canonical_sku UK
    enum pack_unit
    int pack_quantity
    enum status
  }
  sellers {
    uuid id PK
    enum type
    enum status
  }
  offers {
    uuid id PK
    uuid seller_id FK
    uuid variant_id FK
    string seller_sku
    bigint unit_price_minor
    int min_qty
    int qty_step
    enum sale_mode
    enum status
  }
  price_tiers {
    uuid id PK
    uuid offer_id FK
    enum audience
    int min_qty
    int max_qty
    bigint tier_price_minor
  }
  product_media {
    uuid id PK
    uuid product_id FK
    uuid variant_id FK
    string storage_key UK
    string content_type
    timestamp approved_at
  }
  import_jobs {
    uuid id PK
    enum status
    int row_count
  }
  import_rows {
    uuid id PK
    uuid job_id FK
    int row_no
    enum outcome
  }
  product_search {
    uuid product_id PK, FK
    string codes
    tsvector document
    string codes_compact
    tsvector name_document
  }
  search_synonyms {
    uuid id PK
    string key UK
    string terms
    boolean is_active
  }
```

**Rules the database keeps**

- Categories have two levels at most.
- There is exactly one kind of seller, the store itself (`type = 'platform'`), and only one such row.
- Product codes are capitals, digits and hyphens. An offer's currency is INR; an offer sold at its price has a price above zero. A quantity price starts at 2 packs or more.
- A published or unpublished product has its publication times.
- A picture is PNG, JPEG or WebP, with a description and a source; approval names who and when.
- A brand's and a collection's slug never change (trigger). A product's slug is kept by the application.
- `product_search` is written only by the database: triggers on products, variants, brands and categories call `product_search_refresh`.

## Stock, suppliers and delivery

```mermaid
erDiagram
  warehouses ||--o{ inventory : "warehouse_id"
  offers ||--o{ inventory : "offer_id"
  inventory ||--o{ stock_reservations : "inventory_id"
  inventory ||--o{ stock_movements : "inventory_id"
  suppliers ||--o{ supplier_items : "supplier_id"
  offers ||--o{ supplier_items : "offer_id"
  delivery_methods ||--o{ delivery_rates : "method_id"
  warehouses {
    uuid id PK
    string code UK
    string pincode
    enum status
    boolean is_demo
  }
  inventory {
    uuid id PK
    uuid warehouse_id FK
    uuid offer_id FK
    int on_hand
    int reserved
    int low_stock_threshold
  }
  stock_reservations {
    uuid id PK
    uuid inventory_id FK
    int qty
    enum status
    string reference_type
    string reference_id
    timestamp expires_at
  }
  stock_movements {
    uuid id PK
    uuid inventory_id FK
    int delta_on_hand
    int delta_reserved
    enum reason
    timestamp created_at
  }
  suppliers {
    uuid id PK
    string name
    enum approval_status
  }
  supplier_items {
    uuid id PK
    uuid supplier_id FK
    uuid offer_id FK
    string supplier_sku
    int lead_time_days
    bigint cost_minor
  }
  serviceable_pincodes {
    string pincode PK
    string city
    string state
    string zone
    boolean is_active
  }
  delivery_methods {
    uuid id PK
    string code UK
    int max_weight_g
    int max_length_mm
    enum status
  }
  delivery_rates {
    uuid id PK
    uuid method_id FK
    string zone
    bigint min_order_minor
    bigint charge_minor
  }
```

**Rules the database keeps**

- `reserved` is zero or more and never above `on_hand`. What can be sold is the difference and is not stored.
- One stock record for a warehouse and an offer.
- `stock_movements` is append-only: update, delete and truncate are refused.
- A hold is active exactly while it has no closing time; one hold per reference and stock record.
- A delivery charge and its order value are not negative; one charge per method, area and starting value.
- `delivery_rates.zone` and `serviceable_pincodes.zone` are matched by value, not by a foreign key.

## Cart, checkout and orders

`idempotency_keys` is drawn here because placing an order and accepting a quotation use it.

```mermaid
erDiagram
  users |o--o{ carts : "user_id"
  addresses |o--o{ carts : "ship_to_address_id"
  addresses |o--o{ carts : "bill_to_address_id"
  carts ||--o{ cart_items : "cart_id"
  offers ||--o{ cart_items : "offer_id"
  users ||--o{ idempotency_keys : "user_id"
  users ||--o{ orders : "buyer_id"
  businesses |o--o{ orders : "business_id"
  carts |o--o{ orders : "cart_id"
  quotes |o--o{ orders : "quote_id"
  orders ||--o{ order_items : "order_id"
  offers ||--o{ order_items : "offer_id"
  sellers ||--o{ order_items : "seller_id"
  orders ||--o{ order_status_history : "order_id"
  orders ||--o| order_documents : "order_id"
  carts {
    uuid id PK
    uuid user_id FK
    string guest_token_hash UK
    enum status
    uuid ship_to_address_id FK
    uuid bill_to_address_id FK
    string delivery_method_code
    timestamp expires_at
  }
  cart_items {
    uuid id PK
    uuid cart_id FK
    uuid offer_id FK
    int quantity
    bigint seen_price_minor
  }
  idempotency_keys {
    uuid id PK
    string scope
    uuid user_id FK
    string key
    string request_hash
    uuid response_ref
  }
  orders {
    uuid id PK
    string order_number UK
    uuid buyer_id FK
    uuid business_id FK
    uuid cart_id FK
    enum status
    bigint total_minor
    timestamp expires_at
    uuid quote_id FK
    int quote_revision_no
    string po_reference
  }
  order_items {
    uuid id PK
    uuid order_id FK
    int line_no
    uuid offer_id FK
    uuid seller_id FK
    string sku
    int quantity
    bigint unit_price_minor
    bigint line_total_minor
  }
  order_status_history {
    uuid id PK
    uuid order_id FK
    enum from_status
    enum to_status
    timestamp created_at
  }
  order_documents {
    uuid id PK
    string number UK
    uuid order_id FK, UK
    enum kind
    boolean sandbox
    timestamp paid_at
  }
```

**Rules the database keeps**

- A cart belongs to an account or to a visitor's token, never both. An account has one active cart; a quantity is 1 to 9999.
- A cart has one order waiting for payment at most.
- An order's total is goods plus delivery plus tax; a line's amount is its price times its packs.
- An order cannot be deleted, and what it was placed with cannot change, its quotation and purchase-order reference included. The permitted status steps are: `pending_payment` to `confirmed`, `cancelled` or `expired`; `confirmed` to `processing` or `cancelled`; `processing` to `shipped` or `cancelled`; `shipped` to `delivered`; and `shipped` to `cancelled` only while its shipment is `exception` or `undelivered`.
- The time of payment is written once, at confirmation.
- `order_items`, `order_status_history` and `order_documents` are append-only.
- One idempotency key per scope and account.

## Payments, shipments and returns

```mermaid
erDiagram
  orders ||--o{ payment_attempts : "order_id"
  payment_attempts |o--o{ provider_events : "attempt_id"
  payment_attempts ||--o{ refunds : "attempt_id"
  orders ||--o{ refunds : "order_id"
  returns |o--o| refunds : "return_id"
  orders ||--o| shipments : "order_id"
  sellers ||--o{ shipments : "seller_id"
  shipments ||--o{ shipment_events : "shipment_id"
  orders ||--o{ returns : "order_id"
  users ||--o{ returns : "requested_by"
  returns ||--o{ return_items : "return_id"
  order_items ||--o{ return_items : "order_item_id"
  payment_attempts {
    uuid id PK
    uuid order_id FK
    string provider
    string provider_ref
    bigint amount_minor
    enum status
    bigint captured_minor
    bigint refunded_minor
    enum review
  }
  provider_events {
    uuid id PK
    string provider
    string event_id
    string type
    uuid attempt_id FK
    enum outcome
  }
  refunds {
    uuid id PK
    uuid attempt_id FK
    uuid order_id FK
    uuid return_id FK, UK
    bigint amount_minor
    enum status
    enum reason
    string provider_ref
  }
  shipments {
    uuid id PK
    uuid order_id FK, UK
    uuid seller_id FK
    enum state
    string carrier
    string tracking_ref
    boolean is_demo
    string provider
  }
  shipment_events {
    uuid id PK
    uuid shipment_id FK
    enum kind
    enum exception_reason
    string source
    timestamp occurred_at
  }
  returns {
    uuid id PK
    uuid order_id FK
    uuid requested_by FK
    enum state
    enum reason
    timestamp decided_at
    timestamp received_at
  }
  return_items {
    uuid id PK
    uuid return_id FK
    uuid order_item_id FK
    int quantity
  }
```

**Rules the database keeps**

- `0 <= refunded_minor <= captured_minor`. An order has at most one open payment attempt and at most one payment that is not under review.
- A provider's message is filed once per provider and event id. Payment attempts, provider events and refunds are never deleted.
- One shipment for each order. Its steps: `preparing` to `shipped`; `shipped` to `delivered` or `exception`; `exception` to `shipped` or `undelivered`, the last only with a cancelled order. It is deleted only while being prepared.
- A simulated shipment or event is marked as sample data. `shipment_events` is append-only, and there are none before the hand-over.
- A return's steps: `requested` to `accepted` or `rejected`; `accepted` to `received`; `received` to `refunded`. What it was asked with cannot change.
- A return names lines of its own order, and never more packs than were ordered across returns that were not rejected. `return_items` is append-only.
- A refund has a `return_id` exactly when its reason is `return`, and a return has at most one refund.

## Quotations

```mermaid
erDiagram
  users ||--o{ quotes : "requester_id"
  businesses |o--o{ quotes : "business_id"
  orders |o--o| quotes : "order_id"
  quotes ||--o{ quote_items : "quote_id"
  offers |o--o{ quote_items : "offer_id"
  quotes ||--o{ quote_revisions : "quote_id"
  quote_revisions ||--o{ quote_revision_items : "revision_id"
  offers |o--o{ quote_revision_items : "offer_id"
  sellers |o--o{ quote_revision_items : "seller_id"
  quotes ||--o{ quote_events : "quote_id"
  quotes {
    uuid id PK
    string quote_number UK
    uuid requester_id FK
    uuid business_id FK
    enum status
    int current_revision_no
    int accepted_revision_no
    enum outcome
    uuid order_id FK, UK
  }
  quote_items {
    uuid id PK
    uuid quote_id FK
    int line_no
    uuid offer_id FK
    string sku
    string description
    int quantity
  }
  quote_revisions {
    uuid id PK
    uuid quote_id FK
    int revision_no
    enum state
    timestamp valid_until
    bigint total_minor
    string content_hash
  }
  quote_revision_items {
    uuid id PK
    uuid revision_id FK
    int line_no
    uuid offer_id FK
    uuid seller_id FK
    string sku
    int quantity
    bigint unit_price_minor
    bigint line_total_minor
  }
  quote_events {
    uuid id PK
    uuid quote_id FK
    enum kind
    int revision_no
    timestamp created_at
  }
```

**Rules the database keeps**

- A quotation cannot be deleted, and what was asked cannot change. Its steps: `submitted` to `quoted`, `withdrawn` or `closed`; `quoted` to `changes_requested`, `accepted`, `declined`, `expired`, `withdrawn` or `closed`; `changes_requested` to `quoted`, `withdrawn` or `closed`; `accepted` back to `quoted` only when its order closed without any payment.
- The revision in force changes only to a newer published one. An acceptance cannot be changed while accepted; a follow-up is recorded once.
- A revision begins as a draft, and is published only with at least one line and a subtotal equal to its lines. A published revision changes only to `superseded`. Lines can be written only in a draft.
- At most one draft and one published revision for each quotation; at most one order that stands (not cancelled or lapsed).
- `quote_items` and `quote_events` are append-only.

## Saved lists and collections

```mermaid
erDiagram
  users ||--o{ wishlist_items : "user_id"
  products ||--o{ wishlist_items : "product_id"
  variants |o--o{ wishlist_items : "variant_id"
  users ||--o{ purchase_lists : "user_id"
  businesses |o--o{ purchase_lists : "business_id"
  purchase_lists ||--o{ purchase_list_items : "list_id"
  variants ||--o{ purchase_list_items : "variant_id"
  collections ||--o{ collection_items : "collection_id"
  products ||--o{ collection_items : "product_id"
  wishlist_items {
    uuid id PK
    uuid user_id FK
    uuid product_id FK
    uuid variant_id FK
    timestamp created_at
  }
  purchase_lists {
    uuid id PK
    uuid user_id FK
    uuid business_id FK
    string name
  }
  purchase_list_items {
    uuid id PK
    uuid list_id FK
    uuid variant_id FK
    int quantity
  }
  collections {
    uuid id PK
    string slug UK
    string title
    enum status
    boolean is_demo
  }
  collection_items {
    uuid id PK
    uuid collection_id FK
    uuid product_id FK
    int sort_order
  }
```

**Rules the database keeps**

- One wish-list entry for an account and a product; a saved size must be a size of that product (trigger). No price is stored.
- A list's name is not blank and is unique within an account, whatever its capitals. One line per size; 1 to 9999 packs. No price is stored.
- A product is in a collection once. A collection's slug never changes (trigger).
- The limits on the number of entries are kept by the application, not the database.

## Platform: outbox, audit, notifications, support notes

```mermaid
erDiagram
  users ||--o{ notifications : "user_id"
  users |o--o{ support_notes : "customer_id"
  orders |o--o{ support_notes : "order_id"
  outbox_events {
    uuid id PK
    string type
    enum state
    int attempts
    timestamp next_attempt_at
  }
  audit_events {
    uuid id PK
    timestamp occurred_at
    string action
    string target_type
    string target_id
  }
  notifications {
    uuid id PK
    uuid outbox_event_id UK
    uuid user_id FK
    string kind
    uuid order_id
    uuid quote_id
    timestamp sent_at
  }
  support_notes {
    uuid id PK
    uuid customer_id FK
    uuid order_id FK
    uuid author_id
    timestamp created_at
  }
```

**Rules the database keeps**

- An outbox event is locked exactly while it is being processed, and has a processed time exactly when done.
- `audit_events` and `support_notes` are append-only: update, delete and truncate are refused.
- A support note is about a customer or an order, never both.
- One notification for each outbox event, so a repeated delivery sends one email.

## Columns that name a record without a foreign key

The schema declares no relation for these, so no line is drawn for them:

`audit_events.actor_id`, `products.created_by`, `products.reviewed_by`, `sellers.owner_business_id`, `product_media.uploaded_by`, `product_media.approved_by`, `import_jobs.uploaded_by`, `import_jobs.committed_by`, `suppliers.decided_by`, `stock_movements.actor_id`, `order_status_history.actor_id`, `refunds.requested_by`, `returns.decided_by`, `notifications.outbox_event_id`, `notifications.order_id`, `notifications.quote_id`, `shipment_events.actor_id`, `support_notes.author_id`, `quotes.review_handled_by`, `quote_revisions.prepared_by`, `quote_revisions.published_by`, `quote_events.actor_id`, `collections.created_by`, `collection_items.added_by`.
