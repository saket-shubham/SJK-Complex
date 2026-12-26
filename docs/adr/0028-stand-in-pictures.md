# 0028. Stand-in pictures until the owner's own photographs

Date: 26 December 2026. Status: Implemented on the owner's request; review of this record pending. Amends [0017](0017-catalogue-as-built.md) and [0027](0027-store-catalogue-beside-the-samples.md).

## Context

With the store's own products in place, every card still showed the category's drawing, and the owner read the page as a demo. The owner has no photographs yet and decided: use pictures from centuryply.com and moglix.com for now; the owner's own photographs come later.

Those pictures belong to the makers and the shops. Nobody has given permission to use them. The rule of ADR 0027 was that no picture is taken from another shop.

## Decision

1. **A stand-in picture is a kind of its own.** `stand_in` is a new value of the picture's licence ("Sample from another site, without permission"). A picture from another site is never filed under one of the kinds that state a right.
2. **Stand-ins exist only where demo data is allowed**, that is with `APP_ENV` local or test. Elsewhere the API refuses to take one, leaves it out of every answer and does not serve its file, even when the row and the file are in a copied database.
3. **They are marked for the visitor.** Wherever one is shown the page says "Sample picture", and its product page says that it is not the product sold.
4. **They give way by themselves.** A product with one approved picture of its own shows no stand-in any more. Nothing has to be deleted first.
5. **They are not in this repository.** The files are in the media folder of the development computer, which Git ignores, with the page each came from in the picture's source. No script that fetches them is kept here.
6. **They are never edited**, apart from making the file smaller. A mark or a name in a picture is not removed.
7. **Search engines are told nothing of them.** Structured data leaves them out.
8. **Cards show a product's first picture.** The public product summary has an optional `image`. A product without one keeps the category's drawing.

9. **A third source, for what the two sites lack.** The owner asked on 26 December 2026 for pictures of the eleven products that had none. Eight come from Wikimedia Commons, under open licences (public domain, CC0, CC BY, CC BY-SA). They are filed as stand-ins like the others, because they do not show the product sold. The author and the licence are in the picture's source.

## Consequences

- The store cannot be opened to the public with these pictures. That is a condition in [PRODUCTION_APPROVAL.md](../PRODUCTION_APPROVAL.md).
- A stand-in may show another maker, finish or size than the one the store sells.
- A product for which no source had a fitting picture keeps its drawing.
- The page does not name the author of a picture from Wikimedia Commons. CC BY and CC BY-SA ask for that where a picture is published, so such a picture is credited or replaced before the store opens.
- The better way for the plywood pictures is to ask CenturyPly, whose products the store lists, for pictures it may use.
