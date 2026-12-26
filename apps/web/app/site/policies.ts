import type { IconName } from '~/components/ui/icon';

// The policy pages, as drafts.
//
// The owner has not approved any policy yet (decisions D7, D8 and D12 in docs/PROJECT_PLAN.md), so
// nothing here states a term: no return period, no delivery time, no charge. Each section says
// what the finished policy will cover and what is already true of this demonstration build.
// When a policy is approved, its text replaces the draft and `approved` becomes true, which
// removes the "Draft" notice and lets search engines index the page.

export interface PolicySection {
  heading: string;
  paragraphs: readonly string[];
}

export interface Policy {
  slug: string;
  title: string;
  /** One line for link cards and search engines. */
  summary: string;
  icon: IconName;
  approved: boolean;
  sections: readonly PolicySection[];
}

export const POLICIES: readonly Policy[] = [
  {
    slug: 'delivery',
    title: 'Delivery information',
    summary: 'Where the store will deliver, what it will cost and how you will be told.',
    icon: 'truck',
    approved: false,
    sections: [
      {
        heading: 'Where the store delivers',
        paragraphs: [
          'Delivery is limited to the PIN codes on the store’s list. On this build that list is sample data: the real one has not been set.',
          'You can check a PIN code on any product page and in the cart. The checkout checks the PIN code of the address you choose: an order cannot be placed to a place the store does not deliver to.',
        ],
      },
      {
        heading: 'Delivery charges',
        paragraphs: [
          'A charge depends on the delivery method, on your area and on the value of the order. A product page shows the charges for your PIN code; the checkout shows the charge for your whole order before you place it.',
          'On this build the methods and charges are sample data and are labelled as such: the real rates have not been set. Where no charge is set for an area, none is shown.',
        ],
      },
      {
        heading: 'Delivery times',
        paragraphs: [
          'This site makes no promise about delivery times. Estimates will be shown only once the store has agreed them with its carriers.',
        ],
      },
      {
        heading: 'Large and bulk orders',
        paragraphs: [
          'An order placed from a quotation may have delivery terms of its own. They will be stated in the quotation.',
        ],
      },
    ],
  },
  {
    slug: 'returns',
    title: 'Returns and refunds',
    summary: 'How returning an item and getting a refund will work.',
    icon: 'return',
    approved: false,
    sections: [
      {
        heading: 'What can be returned',
        paragraphs: [
          'The conditions for a return, and how long you have to ask for one, have not been approved yet. They will be listed here before the store opens.',
        ],
      },
      {
        heading: 'How a return works',
        paragraphs: [
          'You ask for a return from the page of a delivered order in your account, until the date shown there. A member of staff reviews each request, and you see the decision under Returns in your account.',
        ],
      },
      {
        heading: 'Refunds',
        paragraphs: [
          'A refund goes back the way the order was paid for. A refund is never more than the amount that was paid.',
          'On this build payments and refunds go through a payment simulator: no money moves.',
        ],
      },
      {
        heading: 'Damaged or wrong items',
        paragraphs: [
          'How to report a damaged or wrong item, and what the store will do about it, will be set out here before the store opens.',
        ],
      },
    ],
  },
  {
    slug: 'privacy',
    title: 'Privacy',
    summary: 'What this demonstration records, and what the finished store will collect.',
    icon: 'lock',
    approved: false,
    sections: [
      {
        heading: 'What this demonstration records',
        paragraphs: [
          'This build keeps what you give it: the name, email address and password of an account (the password only as a hash), the addresses you save, a business application if you make one, and what you put in a cart or an order. It takes no payment details: paying goes through a payment simulator, which asks for none.',
          'It sets only the cookies it needs to work: one that keeps you signed in, one that protects its forms, and one that remembers a cart you fill before signing in. It sets none for advertising or for following you between sites.',
          'Its servers keep technical logs of requests: the time, the page asked for and the result. The logs leave out search text, cookies and anything typed into a form.',
        ],
      },
      {
        heading: 'What the finished store will collect',
        paragraphs: [
          'Account details, delivery addresses and orders, and for business customers the company and tax details needed for invoices.',
          'The full list, the reason for each item and how long it is kept will be published here before the store opens.',
        ],
      },
      {
        heading: 'Payments',
        paragraphs: [
          'Card and UPI details will be entered with the payment provider. The store itself will not hold them.',
          'On this build the payment provider is a simulator: it asks for no card or bank details and moves no money.',
        ],
      },
      {
        heading: 'Your choices',
        paragraphs: [
          'How to see, correct or delete the data held about you will be described here before the store opens.',
        ],
      },
    ],
  },
  {
    slug: 'terms',
    title: 'Terms of use',
    summary: 'The status of this site, and the terms that will apply when the store opens.',
    icon: 'document',
    approved: false,
    sections: [
      {
        heading: 'Status of this site',
        paragraphs: [
          'This is a demonstration. Products and prices marked “Demo” are samples, and nothing on the site is an offer to sell.',
        ],
      },
      {
        heading: 'Prices and packs',
        paragraphs: [
          'Every price is for one pack, and the size of the pack is printed next to the price. How tax is shown will be set out here before the store opens.',
        ],
      },
      {
        heading: 'Orders',
        paragraphs: [
          'The terms that apply to an order, including the point at which an order is accepted, will be published here before the store opens.',
        ],
      },
    ],
  },
];

/** The policy with this slug, if there is one. */
export function findPolicy(slug: string | undefined): Policy | undefined {
  return POLICIES.find((policy) => policy.slug === slug);
}
