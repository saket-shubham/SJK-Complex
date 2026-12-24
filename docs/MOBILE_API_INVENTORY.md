# API inventory for a future buyer's app

Phase 14 review, 22 December 2026. **There is no app, and nothing here was built or changed for one.** This is a list of the API as it is, seen from an app for buyers written with Flutter or React Native. What an app needs, and in which order, is in [FUTURE_MARKETPLACE_AND_MOBILE.md](FUTURE_MARKETPLACE_AND_MOBILE.md), section 4. Findings named F1 to F18 are in its section 5.

The list was taken from the controllers. 200 routes in all: 87 built and 0 planned for buyers and for the system, 113 built and 0 planned for staff. It was taken again on 23 December 2026, after Phases 9, 10 and 11 were built: every route listed is in a controller, and none is planned.

## How to read it

- Paths are below `/api/v1`. Request and response names are the schemas in `packages/contracts`. "Query" means the part after `?`. Every error is `application/problem+json`.
- **Who**: "Everybody" needs no sign-in. "Signed in" is any customer, and another account's record is a 404. "Strict limit" is the lower rate limit, 10 requests a minute for one network address unless changed.
- **With a cookie jar**: the route needs the session cookie. An app that stores cookies could call it. It should not have to.
- **And a form token**: the route also needs the `csrf` cookie and the header `X-CSRF-Token`, which exist to protect browsers. An app that signs in with a token would need neither.
- What an app "gets by with" was read from the code and not tried with an app.
- No buyer's route answers with HTML or a redirect. Two need care: starting a payment gives an address to open, and pictures are files.

## Routes for buyers, and system routes

### Browse and search

| Route | Who | Request | Response | App screen | Does an app get by with it today | State |
|---|---|---|---|---|---|---|
| `GET /categories` | Everybody | none | `categoryListResponseSchema` | Home, category menu | Yes, as it is | built |
| `GET /categories/:slug` | Everybody | none | `categorySchema` | Category | Yes, as it is | built |
| `GET /categories/:slug/filters` | Everybody | query `categoryFiltersQuerySchema` | `listingFiltersSchema` | Category: filter sheet | Yes, as it is | built |
| `GET /products` | Everybody | query `productListQuerySchema` | `productPageSchema` | Category list, featured products | Yes, as it is | built |
| `GET /products/:slug` | Everybody | none | `productDetailSchema` | Product | Yes, as it is | built |
| `GET /products/:slug/related` | Everybody | none | `relatedProductsSchema` | Product: related products | Yes, as it is | built |
| `GET /media/:key` | Everybody | none | the picture file | Every picture | Yes. The address in an answer begins at `/api/v1`, so the app adds the host. One size only | built |
| `GET /search` | Everybody | query `searchQuerySchema` | `searchResponseSchema` | Search results | Yes, as it is | built |
| `GET /search/suggest` | Everybody | query `suggestQuerySchema` | `suggestResponseSchema` | Search box | Yes, as it is | built |
| `GET /brands` | Everybody | none | `brandListResponseSchema` | Brands | Yes, as it is | built |
| `GET /brands/:slug` | Everybody | query `brandPageQuerySchema` | `brandPageSchema` | Brand | Yes, as it is | built |
| `GET /collections` | Everybody | none | `collectionListResponseSchema` | Home, collections | Yes, as it is | built |
| `GET /collections/:slug` | Everybody | query `collectionPageQuerySchema` | `collectionPageSchema` | Collection | Yes, as it is | built |
| `GET /compare` | Everybody | query `compareQuerySchema` | `compareResponseSchema` | Compare | Yes, as it is | built |
| `GET /delivery/check` | Everybody | query `deliveryCheckQuerySchema` | `deliveryCheckResponseSchema` | Product: delivery check | Yes, as it is | built |

### Account and sign-in

| Route | Who | Request | Response | App screen | Does an app get by with it today | State |
|---|---|---|---|---|---|---|
| `GET /auth/csrf` | Everybody | none | `csrfResponseSchema` | None: exists for forms in a browser | Not needed once an app signs in with a token | built |
| `GET /auth/session` | Everybody | none | `sessionResponseSchema` | Start of the app: who is signed in | With a cookie jar. `GET /me` is enough once an app has a token | built |
| `POST /auth/session` | Everybody (strict limit) | `signInRequestSchema` | `sessionResponseSchema` | Sign in | With the `csrf` cookie and a form token, although nobody is signed in. Needs a sign-in of its own for apps, or no form token | built |
| `POST /auth/session/mfa` | Signed in (strict limit) | `mfaCodeRequestSchema` | `sessionResponseSchema` | Sign in: authenticator code | The answer replaces the session cookie; the new token is in no body. Needs token sign-in | built |
| `DELETE /auth/session` | Everybody | none | `doneResponseSchema` | Sign out | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /auth/register` | Everybody (strict limit) | `registerRequestSchema` | `acceptedResponseSchema` | Register | With the `csrf` cookie and a form token, although nobody is signed in. Needs a sign-in of its own for apps, or no form token | built |
| `POST /auth/verify-email` | Everybody (strict limit) | `verifyEmailRequestSchema` | `doneResponseSchema` | Confirm the address, from the emailed link | With the `csrf` cookie and a form token, although nobody is signed in. Needs a sign-in of its own for apps, or no form token | built |
| `POST /auth/resend-verification` | Everybody (strict limit) | `emailOnlyRequestSchema` | `acceptedResponseSchema` | Register: send the link again | With the `csrf` cookie and a form token, although nobody is signed in. Needs a sign-in of its own for apps, or no form token | built |
| `POST /auth/password/forgot` | Everybody (strict limit) | `emailOnlyRequestSchema` | `acceptedResponseSchema` | Forgotten password | With the `csrf` cookie and a form token, although nobody is signed in. Needs a sign-in of its own for apps, or no form token | built |
| `POST /auth/password/reset` | Everybody (strict limit) | `resetPasswordRequestSchema` | `doneResponseSchema` | New password, from the emailed link | With the `csrf` cookie and a form token, although nobody is signed in. Needs a sign-in of its own for apps, or no form token | built |
| `GET /me` | Signed in | none | `accountSchema` | Account | With a cookie jar only. Needs token sign-in | built |
| `PATCH /me` | Signed in | `updateProfileRequestSchema` | `accountSchema` | Account: name and phone | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/password` | Signed in | `changePasswordRequestSchema` | `doneResponseSchema` | Account: password | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/mfa/setup` | Signed in | none | `mfaSetupResponseSchema` | Account: two-step sign-in | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/mfa/confirm` | Signed in | `mfaCodeRequestSchema` | `doneResponseSchema` | Account: two-step sign-in | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/mfa/disable` | Signed in | `passwordConfirmationRequestSchema` | `doneResponseSchema` | Account: two-step sign-in | With a cookie jar and a form token. Needs token sign-in | built |
| `GET /me/addresses` | Signed in | none | `addressListResponseSchema` | Addresses, checkout | With a cookie jar only. Needs token sign-in | built |
| `GET /me/addresses/:id` | Signed in | none | `addressSchema` | Address | With a cookie jar only. Needs token sign-in | built |
| `POST /me/addresses` | Signed in | `addressInputSchema` | `addressSchema` | Address | With a cookie jar and a form token. Needs token sign-in | built |
| `PUT /me/addresses/:id` | Signed in | `addressInputSchema` | `addressSchema` | Address | With a cookie jar and a form token. Needs token sign-in | built |
| `DELETE /me/addresses/:id` | Signed in | none | `doneResponseSchema` | Addresses | With a cookie jar and a form token. Needs token sign-in | built |

### Cart and checkout

| Route | Who | Request | Response | App screen | Does an app get by with it today | State |
|---|---|---|---|---|---|---|
| `GET /cart` | Everybody | none | `cartSchema` | Cart | With the cart cookie. Needs a cart token in a header | built |
| `GET /cart/count` | Everybody | none | `cartCountSchema` | Cart badge | With the cart cookie. Needs a cart token in a header | built |
| `GET /cart/delivery` | Everybody | query `cartDeliveryQuerySchema` | `basketDeliverySchema` | Cart: delivery estimate | With the cart cookie. Needs a cart token in a header | built |
| `POST /cart/items` | Everybody | `cartItemAddSchema` | `cartSchema` | Product: add to cart | With the cart cookie and a form token, as the other cart changes. A repeated request adds the packs twice (finding F9) | built |
| `PATCH /cart/items/:id` | Everybody | `cartItemUpdateSchema` | `cartSchema` | Cart: quantity | With the cart cookie and a form token. Needs a cart token and no form token | built |
| `DELETE /cart/items/:id` | Everybody | none | `cartSchema` | Cart: remove | With the cart cookie and a form token. Needs a cart token and no form token | built |
| `POST /cart/prices-seen` | Everybody | none | `cartSchema` | Cart: price has changed | With the cart cookie and a form token. Needs a cart token and no form token | built |
| `POST /cart/merge` | Signed in | none | `cartMergeResponseSchema` | After sign-in | Reads the visitor cart from its cookie. Needs the cart token in the request | built |
| `GET /checkout` | Signed in | none | `checkoutSchema` | Checkout | With a cookie jar only. Needs token sign-in | built |
| `PUT /checkout` | Signed in | `checkoutChoicesSchema` | `checkoutSchema` | Checkout: address and method | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /orders` | Signed in | `orderCreateSchema`, `Idempotency-Key` | `orderSchema` | Place the order | With a cookie jar and a form token. The idempotency key already makes a retry safe. Needs token sign-in | built |

### Orders, payment and returns

| Route | Who | Request | Response | App screen | Does an app get by with it today | State |
|---|---|---|---|---|---|---|
| `GET /me/orders` | Signed in | query `orderListQuerySchema` | `orderPageSchema` | Orders | With a cookie jar only. Needs token sign-in | built |
| `GET /me/orders/:id` | Signed in | none | `orderSchema` | Order: status, payment, tracking | With a cookie jar only. Needs token sign-in | built |
| `POST /me/orders/:id/cancel` | Signed in | none | `orderSchema` | Order: cancel | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/orders/:id/payment` | Signed in | none | `paymentStartSchema` | Pay | Answers with a path on the website and has no field for where to return. The website then asks the buyer to sign in again (finding F10) | built |
| `GET /me/orders/:id/summary` | Signed in | none | `orderSummaryDocumentSchema` | Order summary | JSON; the app draws it. There is no file to download. Needs token sign-in | built |
| `POST /me/orders/:id/reorder` | Signed in | none | `cartAdditionsSchema` | Order: order again | With a cookie jar and a form token. A repeated request adds the packs twice (finding F9) | built |
| `POST /me/orders/:id/returns` | Signed in | `returnRequestSchema` | `returnSchema` | Ask for a return | With a cookie jar and a form token. Needs token sign-in | built |
| `GET /me/returns` | Signed in | query `returnListQuerySchema` | `returnPageSchema` | Returns | With a cookie jar only. Needs token sign-in | built |
| `GET /me/returns/:id` | Signed in | none | `returnSchema` | Return | With a cookie jar only. Needs token sign-in | built |
| `GET /payments/simulator/sessions/:ref` | Everybody | none | `simulatorSessionSchema` | None: the simulator page draws it | Not for an app. Exists only while the simulator is the provider | built |
| `POST /payments/simulator/sessions/:ref/outcome` | Everybody | `simulatorOutcomeRequestSchema` | `simulatorOutcomeResultSchema` | None: the simulator page sends it | Not for an app. Exists only while the simulator is the provider | built |
| `POST /webhooks/payments/:provider` | Everybody | none | `webhookAckSchema` | None: the payment provider calls it | Not for an app | built |

### Business and quotations

| Route | Who | Request | Response | App screen | Does an app get by with it today | State |
|---|---|---|---|---|---|---|
| `GET /me/business` | Signed in | none | `myBusinessResponseSchema` | Business account | With a cookie jar only. Needs token sign-in | built |
| `PUT /me/business` | Signed in | `businessApplicationSchema` | `businessSchema` | Business account | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /business-applications` | Signed in | `businessApplicationSchema` | `businessSchema` | Apply for a business account | With a cookie jar and a form token. Needs token sign-in | built |
| `GET /catalogue/products/:slug/business-prices` | Everybody | none | `businessPricesSchema` | Product: business prices | Answers everybody; the prices come only with a session. Needs token sign-in | built |
| `GET /quotes/rules` | Everybody | none | `quoteRulesSchema` | Ask for a quotation | Yes, as it is | built |
| `POST /quotes` | Signed in (strict limit) | `quoteRequestSchema` | `quoteSchema` | Ask for a quotation | With a cookie jar and a form token. No idempotency key: a repeated request makes a second quotation (finding F9) | built |
| `GET /me/quotes` | Signed in | query `quoteListQuerySchema` | `quotePageSchema` | Quotations | With a cookie jar only. Needs token sign-in | built |
| `GET /me/quotes/:id` | Signed in | none | `quoteSchema` | Quotation | With a cookie jar only. Needs token sign-in | built |
| `GET /me/quotes/:id/revisions/:revisionNo` | Signed in | none | `quoteRevisionDocumentSchema` | Quotation: an earlier revision | With a cookie jar only. Needs token sign-in | built |
| `POST /me/quotes/:id/accept` | Signed in | `quoteAcceptSchema`, `Idempotency-Key` | `quoteSchema` | Quotation: accept | With a cookie jar and a form token. The idempotency key already makes a retry safe. Needs token sign-in | built |
| `POST /me/quotes/:id/decline` | Signed in | `quoteDeclineSchema` | `quoteSchema` | Quotation: decline | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/quotes/:id/request-changes` | Signed in | `quoteChangeRequestSchema` | `quoteSchema` | Quotation: ask for changes | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/quotes/:id/withdraw` | Signed in | none | `quoteSchema` | Quotation: withdraw | With a cookie jar and a form token. Needs token sign-in | built |

### Saved lists

| Route | Who | Request | Response | App screen | Does an app get by with it today | State |
|---|---|---|---|---|---|---|
| `GET /me/wishlist` | Signed in | none | `wishlistSchema` | Wish list | With a cookie jar only. Needs token sign-in | built |
| `GET /me/wishlist/saved` | Signed in | query `wishlistStateQuerySchema` | `wishlistStateSchema` | Product and lists: the saved mark | With a cookie jar only. Needs token sign-in | built |
| `POST /me/wishlist` | Signed in | `wishlistSaveSchema` | `wishlistItemSchema` | Product: save | With a cookie jar and a form token. Needs token sign-in | built |
| `DELETE /me/wishlist/:id` | Signed in | none | `removedSchema` | Wish list: remove | With a cookie jar and a form token. Needs token sign-in | built |
| `GET /me/purchase-lists` | Signed in | none | `purchaseListsSchema` | Purchase lists | With a cookie jar only. Needs token sign-in | built |
| `POST /me/purchase-lists` | Signed in | `purchaseListCreateSchema` | `purchaseListSchema` | Purchase lists: new | With a cookie jar and a form token. Needs token sign-in | built |
| `GET /me/purchase-lists/:id` | Signed in | none | `purchaseListSchema` | Purchase list | With a cookie jar only. Needs token sign-in | built |
| `PATCH /me/purchase-lists/:id` | Signed in | `purchaseListRenameSchema` | `purchaseListSchema` | Purchase list: rename | With a cookie jar and a form token. Needs token sign-in | built |
| `DELETE /me/purchase-lists/:id` | Signed in | none | `removedSchema` | Purchase lists: remove | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/purchase-lists/:id/items` | Signed in | `purchaseListLineAddSchema` | `purchaseListSchema` | Product: add to a list | With a cookie jar and a form token. A repeated request adds the packs twice (finding F9) | built |
| `PATCH /me/purchase-lists/:id/items/:itemId` | Signed in | `purchaseListLineUpdateSchema` | `purchaseListSchema` | Purchase list: quantity | With a cookie jar and a form token. Needs token sign-in | built |
| `DELETE /me/purchase-lists/:id/items/:itemId` | Signed in | none | `purchaseListSchema` | Purchase list: remove | With a cookie jar and a form token. Needs token sign-in | built |
| `POST /me/purchase-lists/:id/add-to-cart` | Signed in | none | `cartAdditionsSchema` | Purchase list: put it in the cart | With a cookie jar and a form token. A repeated request adds the packs twice (finding F9) | built |

### System

| Route | Who | Request | Response | App screen | Does an app get by with it today | State |
|---|---|---|---|---|---|---|
| `GET /health` | Everybody | none | `healthResponseSchema` | None: for monitoring | Yes. Not a page for buyers | built |
| `GET /health/ready` | Everybody | none | `readinessResponseSchema` | None: for monitoring | Yes. Not a page for buyers | built |

## Features of an app, and what each needs

"Sign-in" below means the token sign-in for apps, which does not exist (F7).

| Feature | Routes | What is missing |
|---|---|---|
| Browse | `GET /categories`, `/categories/:slug`, `/categories/:slug/filters`, `/products`, `/brands`, `/brands/:slug`, `/collections`, `/collections/:slug`, `/media/:key` | Smaller pictures (F17). Nothing else |
| Search | `GET /search`, `/search/suggest` | Limits by address (F12) |
| Product | `GET /products/:slug`, `/products/:slug/related`, `/delivery/check`, `/compare` | Links that open the app |
| Register and sign in | `POST /auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/session`, `/auth/session/mfa`, `/auth/password/forgot`, `/auth/password/reset`; `DELETE /auth/session` | Sign-in. Emailed links that open the app. Longer sessions (F8) |
| Cart | `GET /cart`, `/cart/count`, `/cart/delivery`; `POST /cart/items`, `/cart/prices-seen`, `/cart/merge`; `PATCH` and `DELETE /cart/items/:id` | A cart token in a header for visitors. Safe repeats (F9) |
| Checkout | `GET` and `PUT /checkout`, `/me/addresses` routes, `POST /orders` | Sign-in. The terms and policies as text (F18) |
| Pay | `POST /me/orders/:id/payment`, `GET /me/orders/:id` | A way back into the app (F10). An approved real provider: today only the simulator exists |
| Orders | `GET /me/orders`, `/me/orders/:id`, `/me/orders/:id/summary`; `POST /me/orders/:id/cancel`, `/me/orders/:id/reorder` | Sign-in. Push messages (F13). Unknown states shown sensibly (F6). A summary as a file, if wanted |
| Returns | `POST /me/orders/:id/returns`; `GET /me/returns`, `/me/returns/:id` | Sign-in. The API takes no photograph with a return |
| Account | `GET` and `PATCH /me`, `POST /me/password`, `/me/mfa/*`, `/me/addresses` routes | Sign-in. Closing the account (F11). A list of signed-in devices. Changing the email address |
| Business | `GET` and `PUT /me/business`, `POST /business-applications`, `GET /catalogue/products/:slug/business-prices` | Sign-in |
| Quotations | `GET /quotes/rules`, `POST /quotes`, `/me/quotes` routes | Sign-in. Safe repeats when asking (F9) |
| Saved lists | `/me/wishlist` and `/me/purchase-lists` routes | Sign-in. Safe repeats when adding (F9) |
| All screens | | "Please update", a published API description (F16), a check for breaking changes (F6) |

## Not for the buyer's app: staff routes

An administrator may call every one of them. A buyer's app must not contain them, and an app session should be refused on them. A staff app would be a separate decision, with two-step sign-in and short sessions.

| Route | Staff roles | Request | Response | State |
|---|---|---|---|---|
| `GET /admin/audit` | admin | query `auditListQuerySchema` | `auditPageSchema` | built |
| `PATCH /admin/brands/:id` | staff_catalogue, admin | `brandUpdateSchema` | `adminBrandSchema` | built |
| `GET /admin/brands` | staff_catalogue, admin | query `adminBrandListQuerySchema` | `adminBrandListSchema` | built |
| `POST /admin/brands` | staff_catalogue, admin | `brandCreateSchema` | `adminBrandSchema` | built |
| `DELETE /admin/businesses/:id/members/:userId` | staff_sales, admin | none | `adminBusinessSchema` | built |
| `POST /admin/businesses/:id/members` | staff_sales, admin | `addBusinessMemberRequestSchema` | `adminBusinessSchema` | built |
| `POST /admin/businesses/:id/review` | staff_sales, admin | `businessReviewRequestSchema` | `adminBusinessSchema` | built |
| `GET /admin/businesses/:id` | staff_sales, admin | none | `adminBusinessSchema` | built |
| `GET /admin/businesses` | staff_sales, admin | query `adminBusinessListQuerySchema` | `adminBusinessPageSchema` | built |
| `POST /admin/catalogue/media/:id/approve` | staff_catalogue, admin | none | `adminProductSchema` | built |
| `GET /admin/catalogue/media/:id/file` | staff_catalogue, admin | none | the picture file | built |
| `DELETE /admin/catalogue/media/:id` | staff_catalogue, admin | none | `adminProductSchema` | built |
| `DELETE /admin/catalogue/price-tiers/:id` | staff_catalogue, admin | none | `adminProductSchema` | built |
| `POST /admin/catalogue/products/:id/media` | staff_catalogue, admin | `mediaUploadSchema` | `adminProductSchema` | built |
| `POST /admin/catalogue/products/:id/transition` | staff_catalogue, admin | `productTransitionRequestSchema` | `adminProductSchema` | built |
| `POST /admin/catalogue/products/:id/variants` | staff_catalogue, admin | `variantCreateSchema` | `adminProductSchema` | built |
| `GET /admin/catalogue/products/:id` | staff_catalogue, admin | none | `adminProductSchema` | built |
| `PATCH /admin/catalogue/products/:id` | staff_catalogue, admin | `productUpdateSchema` | `adminProductSchema` | built |
| `DELETE /admin/catalogue/products/:id` | staff_catalogue, admin | none | `removedSchema` | built |
| `GET /admin/catalogue/products` | staff_catalogue, admin | query `adminProductListQuerySchema` | `adminProductPageSchema` | built |
| `POST /admin/catalogue/products` | staff_catalogue, admin | `productCreateSchema` | `adminProductSchema` | built |
| `POST /admin/catalogue/variants/:id/price-tiers` | staff_catalogue, admin | `priceTierCreateSchema` | `adminProductSchema` | built |
| `PATCH /admin/catalogue/variants/:id` | staff_catalogue, admin | `variantUpdateSchema` | `adminProductSchema` | built |
| `POST /admin/categories/:id/attributes` | staff_catalogue, admin | `categoryAttributeCreateSchema` | `adminCategorySchema` | built |
| `POST /admin/categories/:id/availability` | admin | `categoryAvailabilitySchema` | `adminCategorySchema` | built |
| `GET /admin/categories/:id` | staff_catalogue, admin | none | `adminCategorySchema` | built |
| `PATCH /admin/categories/:id` | staff_catalogue, admin | `categoryUpdateSchema` | `adminCategorySchema` | built |
| `GET /admin/categories` | staff_catalogue, admin | query `adminCategoryListQuerySchema` | `adminCategoryListSchema` | built |
| `POST /admin/categories` | admin | `categoryCreateSchema` | `adminCategorySchema` | built |
| `PATCH /admin/category-attributes/:id` | staff_catalogue, admin | `categoryAttributeUpdateSchema` | `adminCategorySchema` | built |
| `DELETE /admin/category-attributes/:id` | staff_catalogue, admin | none | `adminCategorySchema` | built |
| `PUT /admin/collections/:id/order` | staff_catalogue, admin | `collectionOrderSchema` | `adminCollectionDetailSchema` | built |
| `DELETE /admin/collections/:id/products/:productId` | staff_catalogue, admin | none | `adminCollectionDetailSchema` | built |
| `POST /admin/collections/:id/products` | staff_catalogue, admin | `collectionProductAddSchema` | `adminCollectionDetailSchema` | built |
| `POST /admin/collections/:id/visibility` | admin | `collectionVisibilitySchema` | `adminCollectionDetailSchema` | built |
| `GET /admin/collections/:id` | staff_catalogue, admin | none | `adminCollectionDetailSchema` | built |
| `PATCH /admin/collections/:id` | staff_catalogue, admin | `collectionUpdateSchema` | `adminCollectionDetailSchema` | built |
| `GET /admin/collections` | staff_catalogue, admin | none | `adminCollectionListSchema` | built |
| `POST /admin/collections` | staff_catalogue, admin | `collectionCreateSchema` | `adminCollectionDetailSchema` | built |
| `GET /admin/customers/:id/notes` | staff_support, staff_orders, staff_sales, admin | query `supportNoteListQuerySchema` | `supportNotePageSchema` | built |
| `POST /admin/customers/:id/notes` | staff_support, staff_orders, staff_sales, admin | `addSupportNoteRequestSchema` | `supportNoteSchema` | built |
| `POST /admin/customers/:id/reinstate` | admin | `reasonRequestSchema` | `adminCustomerSchema` | built |
| `POST /admin/customers/:id/suspend` | admin | `reasonRequestSchema` | `adminCustomerSchema` | built |
| `GET /admin/customers/:id` | staff_support, staff_orders, staff_sales, admin | none | `adminCustomerSchema` | built |
| `GET /admin/customers` | staff_support, staff_orders, staff_sales, admin | query `adminCustomerListQuerySchema` | `adminCustomerPageSchema` | built |
| `GET /admin/dashboard` | every member of staff | none | `dashboardSchema` | built |
| `PUT /admin/delivery/methods/:id/rates` | staff_inventory, admin | `deliveryRateSetSchema` | `adminDeliveryMethodDetailSchema` | built |
| `GET /admin/delivery/methods/:id` | staff_inventory, admin | none | `adminDeliveryMethodDetailSchema` | built |
| `PATCH /admin/delivery/methods/:id` | staff_inventory, admin | `deliveryMethodUpdateSchema` | `adminDeliveryMethodDetailSchema` | built |
| `GET /admin/delivery/methods` | staff_inventory, admin | none | `adminDeliveryMethodListSchema` | built |
| `POST /admin/delivery/methods` | staff_inventory, admin | `deliveryMethodCreateSchema` | `adminDeliveryMethodDetailSchema` | built |
| `PATCH /admin/delivery/pincodes/:pincode` | staff_inventory, admin | `pincodeUpdateSchema` | `adminPincodeSchema` | built |
| `GET /admin/delivery/pincodes` | staff_inventory, admin | query `adminPincodeListQuerySchema` | `adminPincodePageSchema` | built |
| `POST /admin/delivery/pincodes` | staff_inventory, admin | `pincodesAddSchema` | `pincodesAddedSchema` | built |
| `DELETE /admin/delivery/rates/:id` | staff_inventory, admin | none | `adminDeliveryMethodDetailSchema` | built |
| `GET /admin/exports/audit` | admin | query `exportQuerySchema` | `exportAnswerSchema` | built |
| `GET /admin/exports/order-lines` | staff_orders, admin | query `exportQuerySchema` | `exportAnswerSchema` | built |
| `GET /admin/exports/orders` | staff_orders, admin | query `exportQuerySchema` | `exportAnswerSchema` | built |
| `GET /admin/exports/quotes` | staff_sales, admin | query `exportQuerySchema` | `exportAnswerSchema` | built |
| `GET /admin/exports/refunds` | staff_orders, admin | query `exportQuerySchema` | `exportAnswerSchema` | built |
| `GET /admin/exports/returns` | staff_orders, admin | query `exportQuerySchema` | `exportAnswerSchema` | built |
| `GET /admin/exports/stock-movements` | staff_inventory, admin | query `exportQuerySchema` | `exportAnswerSchema` | built |
| `GET /admin/exports/stock` | staff_inventory, admin | query `exportQuerySchema` | `exportAnswerSchema` | built |
| `GET /admin/exports` | every member of staff | none | `exportListSchema` | built |
| `POST /admin/imports/:id/commit` | staff_catalogue, admin | none | `importJobSchema` | built |
| `GET /admin/imports/:id/rejected` | staff_catalogue, admin | none | `importRejectedReportSchema` | built |
| `GET /admin/imports/:id` | staff_catalogue, admin | query `importRowsQuerySchema` | `importJobSchema` | built |
| `GET /admin/imports` | staff_catalogue, admin | query `importListQuerySchema` | `importJobPageSchema` | built |
| `POST /admin/imports` | staff_catalogue, admin | `importUploadSchema` | `importJobSchema` | built |
| `POST /admin/inventory/:id/adjust` | staff_inventory, admin | `stockAdjustSchema` | `adminStockRecordSchema` | built |
| `GET /admin/inventory/:id` | staff_inventory, admin | query `stockDetailQuerySchema` | `adminStockDetailSchema` | built |
| `PATCH /admin/inventory/:id` | staff_inventory, admin | `stockThresholdSchema` | `adminStockRecordSchema` | built |
| `GET /admin/inventory/reconciliation` | staff_inventory, admin | none | `stockReconciliationSchema` | built |
| `GET /admin/inventory/untracked` | staff_inventory, admin | query `untrackedListQuerySchema` | `untrackedPageSchema` | built |
| `GET /admin/inventory` | staff_inventory, admin | query `adminStockListQuerySchema` | `adminStockPageSchema` | built |
| `POST /admin/inventory` | staff_inventory, admin | `stockTrackSchema` | `adminStockRecordSchema` | built |
| `POST /admin/orders/:id/cancel` | staff_orders, admin | `cancelOrderRequestSchema` | `adminOrderSchema` | built |
| `POST /admin/orders/:id/deliver` | staff_orders, admin | none | `adminOrderSchema` | built |
| `GET /admin/orders/:id/notes` | staff_orders, staff_support, admin | query `supportNoteListQuerySchema` | `supportNotePageSchema` | built |
| `POST /admin/orders/:id/notes` | staff_orders, staff_support, admin | `addSupportNoteRequestSchema` | `supportNoteSchema` | built |
| `POST /admin/orders/:id/ship` | staff_orders, admin | `handOverRequestSchema` | `adminOrderSchema` | built |
| `POST /admin/orders/:id/start-packing` | staff_orders, admin | none | `adminOrderSchema` | built |
| `POST /admin/orders/:id/tracking/resolve` | staff_orders, admin | `resolveShipmentRequestSchema` | `adminOrderSchema` | built |
| `POST /admin/orders/:id/tracking` | staff_orders, admin | `recordTrackingRequestSchema` | `adminOrderSchema` | built |
| `GET /admin/orders/:id` | staff_orders, staff_support, admin | none | `adminOrderSchema` | built |
| `GET /admin/orders` | staff_orders, staff_support, admin | query `adminOrderListQuerySchema` | `adminOrderPageSchema` | built |
| `POST /admin/payments/:id/refund` | staff_orders, admin | `refundPaymentRequestSchema` | `adminOrderSchema` | built |
| `POST /admin/quotes/:id/close` | staff_sales, admin | `quoteCloseSchema` | `adminQuoteSchema` | built |
| `PUT /admin/quotes/:id/draft` | staff_sales, admin | `quoteDraftSchema` | `adminQuoteSchema` | built |
| `POST /admin/quotes/:id/publish` | staff_sales, admin | `quotePublishSchema` | `adminQuoteSchema` | built |
| `POST /admin/quotes/:id/review-handled` | staff_sales, admin | `quoteReviewHandledSchema` | `adminQuoteSchema` | built |
| `GET /admin/quotes/:id` | staff_sales, staff_orders, staff_support, admin | none | `adminQuoteSchema` | built |
| `GET /admin/quotes` | staff_sales, staff_orders, staff_support, admin | query `adminQuoteListQuerySchema` | `adminQuotePageSchema` | built |
| `POST /admin/returns/:id/accept` | staff_orders, staff_support, admin | `acceptReturnRequestSchema` | `adminReturnSchema` | built |
| `POST /admin/returns/:id/receive` | staff_orders, admin | none | `adminReturnSchema` | built |
| `POST /admin/returns/:id/reject` | staff_orders, staff_support, admin | `rejectReturnRequestSchema` | `adminReturnSchema` | built |
| `GET /admin/returns/:id` | staff_orders, staff_support, admin | none | `adminReturnSchema` | built |
| `GET /admin/returns` | staff_orders, staff_support, admin | query `adminReturnListQuerySchema` | `adminReturnPageSchema` | built |
| `GET /admin/shipments` | staff_orders, staff_support, admin | query `adminShipmentListQuerySchema` | `adminShipmentPageSchema` | built |
| `DELETE /admin/supplier-items/:id` | staff_inventory, admin | none | `adminSupplierDetailSchema` | built |
| `POST /admin/suppliers/:id/decision` | admin | `supplierDecisionRequestSchema` | `adminSupplierDetailSchema` | built |
| `PUT /admin/suppliers/:id/items` | staff_inventory, admin | `supplierItemWriteSchema` | `adminSupplierDetailSchema` | built |
| `GET /admin/suppliers/:id` | staff_inventory, admin | none | `adminSupplierDetailSchema` | built |
| `PATCH /admin/suppliers/:id` | staff_inventory, admin | `supplierWriteSchema` | `adminSupplierDetailSchema` | built |
| `GET /admin/suppliers` | staff_inventory, admin | query `supplierListQuerySchema` | `supplierPageSchema` | built |
| `POST /admin/suppliers` | staff_inventory, admin | `supplierWriteSchema` | `adminSupplierDetailSchema` | built |
| `POST /admin/users/:id/mfa/reset` | admin | `reasonRequestSchema` | `doneResponseSchema` | built |
| `PUT /admin/users/:id/roles` | admin | `setRolesRequestSchema` | `staffMemberSchema` | built |
| `GET /admin/users/lookup` | admin | query `userLookupQuerySchema` | `staffMemberSchema` | built |
| `GET /admin/users` | admin | query `staffListQuerySchema` | `staffListResponseSchema` | built |
| `PATCH /admin/warehouses/:id` | staff_inventory, admin | `warehouseUpdateSchema` | `adminWarehouseSchema` | built |
| `GET /admin/warehouses` | staff_inventory, admin | none | `adminWarehouseListSchema` | built |
| `POST /admin/warehouses` | staff_inventory, admin | `warehouseCreateSchema` | `adminWarehouseSchema` | built |

## Not in the API at all

There is no route for sellers, commissions, settlements or payouts, and none is planned for this product ([ADR 0010](adr/0010-marketplace-boundaries.md), [ADR 0025](adr/0025-marketplace-and-mobile-readiness-review.md)). `/api/v1/docs` describes the running API everywhere except in production.
