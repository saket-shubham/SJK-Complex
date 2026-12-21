import { Injectable } from '@nestjs/common';
import {
  chargeFor,
  parcelFit,
  type BasketDelivery,
  type BasketDeliveryOption,
  type DeliveryCheckQuery,
  type DeliveryCheckResponse,
  type DeliveryOption,
  type ParcelFit,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { PUBLIC_PRODUCT } from '../catalogue/index.js';
import { basketFit, basketParcel, type BasketItem } from './basket.js';

/** A basket to be delivered: its lines, and what they come to before delivery, in paise. */
export interface BasketToDeliver {
  items: readonly BasketItem[];
  orderValueMinor: number;
}

type Reader = PrismaService | Prisma.TransactionClient;

/**
 * Whether the store delivers to a PIN code, by which methods and at what charge.
 *
 * Every part of the answer is something staff configured: the PIN code is on the list and
 * switched on, a method is offered and has a charge set for the PIN code's area, a parcel
 * is compared with the limits staff gave the method. Nothing is worked out from the digits
 * of a PIN code, and no delivery time is given, because none is configured.
 */
@Injectable()
export class DeliveryService {
  constructor(private readonly prisma: PrismaService) {}

  async check(query: DeliveryCheckQuery): Promise<DeliveryCheckResponse> {
    const { pincode } = query;
    const row = await this.prisma.serviceablePincode.findUnique({ where: { pincode } });
    if (row === null || !row.isActive) {
      return { pincode, serviceable: false, area: null, demo: false, methods: [] };
    }
    return {
      pincode,
      serviceable: true,
      area: { city: row.city, state: row.state },
      demo: row.isDemo,
      methods: row.zone === null ? [] : await this.methodsFor(row.zone, query),
    };
  }

  /**
   * What delivering a whole basket to a PIN code costs, method by method.
   *
   * A method can be chosen (`selectable`) only when the basket fits its limits and one of
   * its charges applies to an order of this value. A method that is too small, or whose fit
   * cannot be told because a packed weight or length is missing, is listed with the reason
   * and cannot be chosen: an order is never taken on a method the store cannot say it fits.
   *
   * `reader` lets an order be priced inside the transaction that places it.
   */
  async quoteBasket(
    pincode: string,
    basket: BasketToDeliver,
    reader: Reader = this.prisma,
  ): Promise<BasketDelivery> {
    const row = await reader.serviceablePincode.findUnique({ where: { pincode } });
    if (row === null || !row.isActive) {
      return { pincode, serviceable: false, area: null, demo: false, methods: [] };
    }
    const parcel = basketParcel(basket.items);
    const methods =
      row.zone === null
        ? []
        : await this.optionsFor(row.zone, (limits) => basketFit(parcel, limits), reader);
    return {
      pincode,
      serviceable: true,
      area: { city: row.city, state: row.state },
      demo: row.isDemo,
      methods: methods.map((method): BasketDeliveryOption => {
        const step = chargeFor(
          method.charges.map((charge) => ({
            fromOrderValueMinor: charge.fromOrderValue.amountMinor,
            chargeMinor: charge.charge.amountMinor,
          })),
          basket.orderValueMinor,
        );
        const charge =
          step === null ? null : { amountMinor: step.chargeMinor, currency: 'INR' as const };
        return { ...method, charge, selectable: method.fits === 'yes' && charge !== null };
      }),
    };
  }

  /** The methods on offer that have a charge set for `zone`, in the order staff gave them. */
  private async methodsFor(zone: string, query: DeliveryCheckQuery): Promise<DeliveryOption[]> {
    const parcel = await this.parcelOf(query);
    return this.optionsFor(zone, (limits) => (parcel === null ? null : parcelFit(parcel, limits)));
  }

  private async optionsFor<Fit extends ParcelFit | null>(
    zone: string,
    fitOf: (limits: { maxWeightG: number | null; maxLengthMm: number | null }) => Fit,
    reader: Reader = this.prisma,
  ): Promise<(DeliveryOption & { fits: Fit })[]> {
    const methods = await reader.deliveryMethod.findMany({
      where: { status: 'active', rates: { some: { zone } } },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      include: { rates: { where: { zone }, orderBy: { minOrderMinor: 'asc' } } },
    });
    return methods.map((method) => ({
      code: method.code,
      name: method.name,
      demo: method.isDemo,
      fits: fitOf(method),
      charges: method.rates.map((rate) => ({
        fromOrderValue: { amountMinor: Number(rate.minOrderMinor), currency: 'INR' as const },
        charge: { amountMinor: Number(rate.chargeMinor), currency: 'INR' as const },
      })),
    }));
  }

  /**
   * The parcel the question is about: so many packs of one size. `null` when the question
   * names no size, or one the public cannot see, which is answered as if none were named.
   */
  private async parcelOf(
    query: DeliveryCheckQuery,
  ): Promise<{ weightG: number | null; lengthMm: number | null } | null> {
    if (query.sku === undefined) return null;
    const variant = await this.prisma.variant.findFirst({
      where: { canonicalSku: query.sku, status: 'active', product: PUBLIC_PRODUCT },
      select: { shippingWeightG: true, shippingLengthMm: true },
    });
    if (variant === null) return null;
    const packs = query.quantity ?? 1;
    return {
      weightG: variant.shippingWeightG === null ? null : variant.shippingWeightG * packs,
      lengthMm: variant.shippingLengthMm,
    };
  }
}
