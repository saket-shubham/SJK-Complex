import { parcelFit, type ParcelFit } from '@app/contracts';

/** One line of a basket, as far as a parcel is concerned. */
export interface BasketItem {
  /** Packs. */
  quantity: number;
  /** What one pack weighs when packed, in grams. `null`: the store has not recorded it. */
  weightG: number | null;
  /** The longest side of one packed pack, in millimetres. `null`: not recorded. */
  lengthMm: number | null;
}

/**
 * A whole basket as one parcel: the weight of all its packs together, and its longest pack.
 * What is not recorded is kept apart from what is, so that a basket that is already too
 * heavy by what is known is called too heavy, not unknown.
 */
export interface BasketParcel {
  /** The weight of the lines whose weight is recorded, in grams. */
  knownWeightG: number;
  /** True when every line has a weight. */
  weightComplete: boolean;
  /** The longest pack among the lines whose length is recorded, in millimetres. */
  knownLengthMm: number;
  /** True when every line has a length. */
  lengthComplete: boolean;
}

export function basketParcel(items: readonly BasketItem[]): BasketParcel {
  const parcel: BasketParcel = {
    knownWeightG: 0,
    weightComplete: true,
    knownLengthMm: 0,
    lengthComplete: true,
  };
  for (const item of items) {
    if (item.weightG === null) parcel.weightComplete = false;
    else parcel.knownWeightG += item.weightG * item.quantity;
    if (item.lengthMm === null) parcel.lengthComplete = false;
    else parcel.knownLengthMm = Math.max(parcel.knownLengthMm, item.lengthMm);
  }
  return parcel;
}

/**
 * Whether a basket fits a method. A limit that the known part of the basket already breaks
 * wins; otherwise a limit that cannot be checked, because a weight or length is missing,
 * makes the answer `unknown`. A method without limits takes anything.
 */
export function basketFit(
  parcel: BasketParcel,
  limits: { maxWeightG: number | null; maxLengthMm: number | null },
): ParcelFit {
  const known = parcelFit({ weightG: parcel.knownWeightG, lengthMm: parcel.knownLengthMm }, limits);
  if (known !== 'yes') return known;
  return parcelFit(
    {
      weightG: parcel.weightComplete ? parcel.knownWeightG : null,
      lengthMm: parcel.lengthComplete ? parcel.knownLengthMm : null,
    },
    limits,
  );
}
