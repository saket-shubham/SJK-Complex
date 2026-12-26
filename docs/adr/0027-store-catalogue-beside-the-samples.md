# 0027. The store's own products, beside the sample catalogue

Date: 25 December 2026. Status: Implemented on the owner's request; review of this record pending. Amends [0017](0017-catalogue-as-built.md) and [0026](0026-landing-page-cabinet-story-as-built.md).

## Context

The owner asked for real products in place of the samples: all common plywood, hardware and fittings, with the price left empty and "ask for a quote" until the store's prices are known. Two shops were named as references. Both forbid copying their text and pictures, one shows no prices, and the other's prices are its own.

The automated tests stand on the sample catalogue, by address and by code.

## Decision

1. **The store's products are a list of their own**, `store-catalogue.ts`: 117 products in nine categories, not marked as samples. `npm run db:store-catalogue` puts them into the database and takes the sample products and collections out of the store. It adds what is missing, changes nothing that staff edited, deletes nothing, writes the audit log and can be run again.
2. **The command is separate from `npm run db:seed`**, which stays as it was. Tests keep the sample catalogue; the command is never run on the test database.
3. **Every size is on quotation only.** No price is written or invented. Staff enter a price in the back office, and the size can be ordered once it also has a stock record.
4. **Plywood and boards is a ninth category**, made by the command and shown at once, because the owner asked for it.
5. **The words and pictures are the store's own** (for pictures amended by [0028](0028-stand-in-pictures.md): marked stand-ins on a development computer). Products are described by what they are. A brand is named only for CenturyPly's own products, with the thicknesses its website stated on 25 December 2026. No standard, warranty, stock or delivery time is claimed.
6. **Each place in the cabinet story names two products**, the store's own and the sample that stands there in a store of samples. The page shows whichever the store sends. It asks the API four times for them instead of twice.
7. **Sentences that were true only of a store full of samples were reworded.** The site still says that it is a trial and that payments are simulated.

## Consequences

- The owner must check the list: a product on the site says that the store sells it. Materials, packs and sizes are common ones, not taken from the store's stock.
- One sheet, one roll and one length are sold as "1 piece"; there is no unit called sheet.
- Sample stock, suppliers, PIN codes and accounts stay in a development database, and are labelled.
- The command itself has no automated test, because it would empty the shared test database of samples. The list has one (`store-catalogue.spec.ts`), and the command was run twice on a separate database.
