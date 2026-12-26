# Using the store

For a customer or a business buyer. It describes the pilot build: **a demonstration, not a shop that takes real orders.**

- **No money moves.** Every payment and every refund goes through a payment simulator.
- **Nothing is delivered.** The products, prices, stock and delivery charges are samples, marked "Demo".
- The store is called "KP", short for "Krishna Ply". Its logo is a placeholder.

Each task below gives the page's address and the words on its buttons.

## What the store does not do or say

- It shows **no stock numbers**. A size is "In stock", "Out of stock", or has no stock record.
- It states **no delivery time**, on any page.
- It charges and shows **no tax**. No document it gives you is a tax invoice.
- It gives **no credit**, no payment on account and no payment in parts.
- It has no reviews, ratings or recommendations.
- Its policy pages ([`/policy/terms`, `/policy/returns`, `/policy/delivery`, `/policy/privacy`](#policies-and-help)) are drafts that the business owner has not approved.

## Finding goods

### Browse

1. Open `/categories`, or choose a category from the header.
2. A category page is `/c/…`. A product page is `/p/…`.
3. Other ways in: `/solutions/home`, `/solutions/office`, `/solutions/business`, `/collections` (sets of products for one job, chosen by the store's staff) and `/brands`.

### Search

1. Type in the box "Search products and categories". Suggestions appear as you type.
2. You can search by name, product code, brand, specification or a common other word for the same thing.
3. The results are at `/search`. If a word is misspelt, the page may say "Showing results for …".

### Filter and sort

On a category, search or brand page:

1. Choose values under "Filters", or a price under "Price of one pack" ("From ₹", "To ₹").
2. Press "Apply filters". "Clear filters" takes them all off.
3. Choose an "Order" and press "Sort".

Your choices are in the page's address, so you can bookmark or send it. A list is filtered and ordered by the price shown on each card.

### Choose a size and check delivery

1. On a product page, choose under "Choose a size or pack". The code, price, pack and specifications change with it.
2. "Prices for larger quantities" shows a lower price per pack where there is one.
3. Under "Delivery to your PIN code", enter six digits and press "Check". The page says whether the store delivers there and, where staff have set them, the delivery methods and charges.

### Compare

1. Press "Compare" on a product card in a list, or on a product page. Choose up to four.
2. The comparison is at `/compare`. "Not specified" means the catalogue has no value.
3. "Remove" takes a product out.

## Wish list

You need to be signed in.

1. On a product page, under "Keep for later", press "Save to wish list". "Save this size instead" changes the saved size. "Remove from wish list" takes it off.
2. Open `/account/wishlist`. Press "Move to cart" or "Remove".

The wish list keeps no price. A product that is no longer sold stays on the list and says so.

## Cart

You do not need an account to fill a cart. A visitor's cart belongs to one browser and is kept for 30 days after the last addition.

1. On a product page, enter "Packs" and press "Add to cart". Some sizes have a minimum, or are sold in steps.
2. Open `/cart`. Change the packs and press "Update", or press "Remove".
3. To see what delivery would cost, enter a PIN code and press "Check".

The cart works out every price again each time you look. If a price has changed, it shows both; press "I have seen the new prices". A line that cannot be ordered stays in the cart and says why.

If you chose items before signing in and they are not in your account's cart, press "Add them to my cart".

## Checkout and payment

### Place the order

1. In the cart, press "Go to checkout" (`/checkout`). Sign in if asked.
2. Under "Deliver to" choose an address, or use "Add an address". Choose "Send the bill to".
3. Under "Delivery method" choose one and press "Update".
4. Read "What you are ordering" and "Order total".
5. Tick "I have read the terms of sale and the returns policy, and I accept them".
6. Press "Place order".

If a price or the stock changed while you were looking, **nothing is ordered**. The page shows the change and clears your tick. Read it, tick again and place the order.

### Pay (simulated)

An order waits 15 minutes for payment, with the goods held for it. One order can wait at a time.

1. On the order's page (`/checkout/order/…`) press "Pay now".
2. You reach the **payment simulator**. It asks for no card, bank or UPI details, and no money moves. Its buttons decide what a real provider would have reported:
   - "Payment succeeds"
   - "Payment fails"
   - "The attempt expires unfinished"
   - "Payment succeeds and the provider reports it twice"
   - "Payment succeeds and the provider reports it late"
   - "The provider reports a different amount"
3. You return to `/checkout/payment-result`. It waits for the provider's word. "Check again" asks again.
4. When the payment is confirmed you reach `/order-confirmation/…`.

If a payment fails, press "Try again" while the order is still waiting. If nobody pays in time, the order lapses and your cart is still there. A payment that does not match its order, or arrives after the order was closed, is checked by the store's staff and refunded.

## Your orders

Open `/account/orders`, then an order (`/account/orders/…`).

- **Where it stands:** Waiting for payment; Paid, to be packed; Being packed; Sent; Delivered; Cancelled; or Lapsed.
- **Shipment:** the carrier's name and reference once it is sent. "What the carrier reported" lists what was recorded, with the time it was recorded. It promises no delivery time. A simulated carrier is marked "Demo".
- **Order summary:** press "Order summary". It is **not a tax invoice**. "Print" opens your browser's print window.

### Cancel

Press "Cancel order". You can cancel until the store begins packing. What was paid is refunded in full (simulated). There is no part-cancellation.

### Order again

Under "Order again" press "Put these in my cart". Prices and stock are those of today. The page lists what happened to each line. Nothing is ordered or charged.

## Returns and refunds

1. Open a delivered order and press "Return goods". A return can be asked for within 7 days of delivery; the order page shows the last moment.
2. Enter "Packs to return", choose a "Reason", add a "Note" if you like, and press "Ask for the return".
3. Follow it at `/account/returns`: Waiting for the store; Accepted: send the goods back; Not accepted; Goods received, refund on its way; or Refunded.

The refund is the value of the returned goods at the order's prices. It does not include the delivery charge.

## Your account

| Task | How |
| --- | --- |
| Create an account | `/register`: "Full name", "Email address", "Password" (at least 12 characters), then "Create account". Follow the link that is emailed to you. On this build, mail goes to a local test mailbox, not to real inboxes |
| Confirmation link lost | `/verify-email`: "Send a new link" |
| Sign in | `/login`: "Sign in". Five wrong passwords in a row lock sign-in for 15 minutes; the page does not say that it is locked |
| Forgotten password | `/forgot-password`: "Send the link", then "Change password" |
| Name and mobile number | `/account/profile`: "Save details" |
| Change password | `/account/profile`: "Change password" |
| Addresses | `/account/addresses`: "Add an address", "Change", "Use for deliveries", "Use for billing". "Delete address" is on the address's own page |
| Sign out | "Sign out" in the account menu |

### Two-step sign-in (optional for buyers)

1. On `/account/profile` press "Set up two-step sign-in".
2. Type the key into an authenticator app, or press "Open the key in the app" on the same phone. There is no QR code.
3. Enter the "Code from the app" and press "Switch on".

There are no recovery codes. If you lose the app, an administrator has to reset it. "Switch off two-step sign-in" asks for your password.

You cannot change your email address or close your account yourself.

## Buying as a business

The page `/business` explains what a verified business gets.

### Apply

1. Sign in and open `/business/apply`.
2. Give the "Registered name of the business", "Trading name" (if different), "Kind of organisation", "GSTIN" (optional) and "Contact mobile number".
3. Press "Send application".
4. Follow it at `/account/business`: Waiting for review; Verified; Changes needed; or Suspended. If changes are needed, correct the details and press "Save and send again".

Staff check an application outside the system. No documents are uploaded. Staff add further buyers to a business.

### Business prices

When your business is verified, the product page shows "Business prices" where a size has them, and your cart and checkout say "Buying for …" your business. You are charged the lower of the ordinary and the business price. An order you place is recorded for the business.

## Quotations

Any signed-in customer can ask for one.

### Ask

1. Open `/bulk-quote` (the header's "Bulk quote"). From a product page, "Request a quotation for this size"; from the cart, "Ask for a quotation for these items".
2. For each item give a "Product code" **or** "Or a description", and "Packs". "More rows" adds rows. Without scripts, press it before you type: it loses what you have typed.
3. Give the "Delivery PIN code" and any note.
4. Press "Send the request". A request has at most 50 lines.

### Read and answer

Open `/account/quotes`, then your request. The store answers with a **revision**. A new revision replaces the one before. "Open to print" shows a revision as a document; it is not a tax invoice. The terms shown are marked "Draft terms, not yet approved by the business owner".

You can:

- **Ask for changes:** write "What should change" and press "Ask for changes".
- **Decline:** press "Decline the quotation". A reason is optional.
- **Withdraw** your request: "Withdraw request".
- **Accept** it, below.

### Accept

A quotation can be accepted until the end of the date shown on it (Indian time). Before you accept, the page says which of two things will happen:

- **"Accept and place the order"**: an order is placed at the quoted prices. You then pay for it as for any order.
- **The other outcome**: no order is placed yet, nothing is held and nothing is charged; the store's team gets in touch. This happens when, for example, an item was described in words, has no stock record, or delivery is "To be arranged".

To accept: choose "Deliver to" (an address of yours in the quotation's PIN code), "Send the bill to", optionally "Your purchase-order reference", tick "I have read this quotation and its terms, and I accept them", and press the button.

If the store has sent a newer revision, the date has passed, goods are no longer available or your business account has changed, the page refuses and says why. If you cancel an unpaid order made from a quotation, or it lapses, the quotation opens again while its date has not passed.

## Purchase lists

A list of sizes and quantities you buy often. Every signed-in account can keep them (at most 20 lists of 50 lines).

1. Open `/account/purchase-lists`. Give a "Name of the list" and press "Create the list".
2. Add lines from a product page ("Add to a purchase list": "List", "Quantity for the list", "Add to the list"), or on the list's page by "Product code" and "Quantity".
3. Change a quantity with "Update", or "Remove" a line.
4. Press "Add the whole list to the cart". The page lists what happened to each line.
5. "Save the name" renames a list. To delete one, use "Delete the list" and then "Yes, delete the list".

A list keeps **no price**. It shows today's price and whether each line can be ordered now. A list belongs to one account; it is not shared within a business.

## Policies and help

- Help: `/help`. Contact: `/contact` (the store has no support address or number to give yet).
- Delivery: `/policy/delivery`. Returns: `/policy/returns`. Privacy: `/policy/privacy`. Terms: `/policy/terms`. All four are drafts.
