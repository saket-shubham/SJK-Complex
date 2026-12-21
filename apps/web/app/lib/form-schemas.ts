import {
  IMPORT_MAX_CHARACTERS,
  MAX_DELIVERY_CHARGE_MINOR,
  MAX_LINE_QUANTITY,
  MAX_LEAD_TIME_DAYS,
  MAX_PARCEL_LENGTH_MM,
  MAX_PARCEL_WEIGHT_G,
  MAX_PINCODES_PER_REQUEST,
  MAX_PRICE_MINOR,
  MAX_SHIPPING_LENGTH_MM,
  MAX_SHIPPING_WEIGHT_G,
  MAX_STOCK_QUANTITY,
  MEDIA_MAX_BYTES,
  acceptReturnRequestSchema,
  cancelOrderRequestSchema,
  refundPaymentRequestSchema,
  rejectReturnRequestSchema,
  shipOrderRequestSchema,
  addressInputSchema,
  attributeCodeSchema,
  attributeDataTypeSchema,
  brandCreateSchema,
  brandStatusSchema,
  categoryCreateSchema,
  categoryStatusSchema,
  changeReasonSchema,
  deliveryMethodCodeSchema,
  deliveryMethodStatusSchema,
  deliveryZoneSchema,
  emailSchema,
  idParamSchema,
  idempotencyKeySchema,
  orderCreateSchema,
  mediaLicenceSchema,
  packUnitSchema,
  parseRupees,
  pincodeSchema,
  readPincodes,
  priceAudienceSchema,
  productCreateSchema,
  saleModeSchema,
  skuSchema,
  stockAdjustmentKindSchema,
  stockAdjustmentReasonSchema,
  supplierDecisionSchema,
  variantStatusSchema,
  warehouseCodeSchema,
  warehouseStatusSchema,
  businessApplicationSchema,
  businessDecisionSchema,
  businessReviewRequestSchema,
  changePasswordRequestSchema,
  emailOnlyRequestSchema,
  fullNameSchema,
  mfaCodeRequestSchema,
  newPasswordSchema,
  passwordConfirmationRequestSchema,
  phoneSchema,
  reasonSchema,
  registerRequestSchema,
  RETURN_REASONS,
  returnRequestSchema,
  simulatorOutcomeRequestSchema,
  signInRequestSchema,
  staffRoleSchema,
} from '@app/contracts';
import { z } from 'zod';

// The schema of each form on the site. Most are the API's own request schemas from
// `@app/contracts`, so the browser, the page server and the API apply one set of rules and
// show one set of messages. A form gets a schema of its own here only where what a form can
// send differs from what the API takes: an empty text box where the API wants `null`, a tick
// box that is simply absent when it is not ticked.

/**
 * A tick box. A posted form sends "on" for a ticked box and nothing at all for an empty one;
 * the browser's own check sees true or false.
 */
const tickBox = z
  .union([z.boolean(), z.literal('on'), z.literal('')])
  .optional()
  .transform((value) => value === true || value === 'on');

export const signInFormSchema = signInRequestSchema;
export const registerFormSchema = registerRequestSchema;
export const emailFormSchema = emailOnlyRequestSchema;
export const codeFormSchema = mfaCodeRequestSchema;
export const newPasswordFormSchema = z.object({ password: newPasswordSchema });
export const changePasswordFormSchema = changePasswordRequestSchema;
export const passwordConfirmationFormSchema = passwordConfirmationRequestSchema;

/** Name and phone number. An empty phone box removes the number. */
export const profileFormSchema = z.object({
  fullName: fullNameSchema,
  // Not a union of "empty" and "a phone number": a union that fails says only "Invalid
  // input", and the visitor needs to be told what a phone number looks like.
  phone: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    phoneSchema.nullable(),
  ),
});

export const addressFormSchema = addressInputSchema.extend({
  isDefaultShipping: tickBox,
  isDefaultBilling: tickBox,
});

export const businessFormSchema = businessApplicationSchema;

/** The decision is the button that was pressed; the form itself holds only the note. */
export const reviewNoteFormSchema = businessReviewRequestSchema.pick({ note: true });
export const reviewFormSchema = z.object({
  decision: businessDecisionSchema,
  note: businessReviewRequestSchema.shape.note,
});

/**
 * The reason for a change of roles. The roles themselves are tick boxes that share the name
 * `roles`; the action reads them as a list and checks it with `rolesListSchema`.
 */
export const rolesFormSchema = z.object({ reason: reasonSchema });
export const rolesListSchema = z.array(staffRoleSchema);

export const reasonFormSchema = z.object({ reason: reasonSchema });

/** The example form on /design-system. It saves nothing. */
export const exampleFormSchema = z.object({
  packs: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,2}$/, 'Enter a whole number of packs from 1 to 999'),
  note: z.string().trim().max(200, 'Use at most 200 characters'),
  gift: tickBox,
});

// --- The catalogue, as staff edit it --------------------------------------------------------
//
// A form sends text. These schemas read that text into what the API takes: a price typed in
// rupees into paise, a whole number into a number, a box left empty into "none", a list
// typed one to a line into a list.

/** An empty box or an unchosen list means "none". */
const orNone = <S extends z.ZodType>(schema: S) =>
  z.preprocess(
    // A box that the form does not show at all counts as one left empty.
    (value) =>
      value === undefined || (typeof value === 'string' && value.trim() === '') ? null : value,
    schema.nullable(),
  );

/** A whole number typed into a box. */
const wholeNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,9}$/, `Enter a whole number from ${min} to ${max}`)
    .transform(Number)
    .pipe(
      z
        .number()
        .min(min, `Enter a whole number from ${min} to ${max}`)
        .max(max, `Enter a whole number from ${min} to ${max}`),
    );

/** An amount typed in rupees, read into paise. */
const rupees = z
  .string()
  .trim()
  .transform((text, context) => {
    const minor = parseRupees(text);
    if (minor === null || minor > MAX_PRICE_MINOR) {
      context.addIssue({
        code: 'custom',
        message: 'Enter an amount in rupees, such as 240 or 240.50, with no symbol',
      });
      return z.NEVER;
    }
    return minor;
  });

/** A list typed one item to a line. Empty lines are dropped. */
const lines = z
  .string()
  .optional()
  .transform((text) =>
    (text ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== ''),
  );

const sortOrder = wholeNumber(0, 999);

/**
 * A file chosen in a file field. The browser's check sees the field's list of files, the
 * server's sees the file itself; either way the same rules apply: one file, of a kind the
 * field accepts by its name, and not over the size limit.
 */
function chosenFile(options: { endings: readonly string[]; maxBytes: number; tooLarge: string }) {
  return z.unknown().transform((value, context) => {
    const candidate =
      typeof FileList !== 'undefined' && value instanceof FileList ? value.item(0) : value;
    const file = candidate instanceof File ? candidate : undefined;
    const problem = (message: string) => {
      context.addIssue({ code: 'custom', message });
      return z.NEVER;
    };
    if (file === undefined || (file.size === 0 && file.name === ''))
      return problem('Choose a file');
    if (file.size === 0) return problem('The file is empty');
    if (!options.endings.some((ending) => file.name.toLowerCase().endsWith(ending))) {
      return problem(`Choose a file whose name ends in ${options.endings.join(', ')}`);
    }
    if (file.size > options.maxBytes) return problem(options.tooLarge);
    return file;
  });
}

/** A tick box that must be ticked before something that cannot be undone. */
export const confirmFormSchema = z.object({
  confirm: tickBox.refine((ticked) => ticked, 'Tick the box to confirm'),
});

export const productNewFormSchema = z.object({
  title: productCreateSchema.shape.title,
  categoryId: productCreateSchema.shape.categoryId,
  brandId: orNone(z.uuid()),
  demo: tickBox,
});

/**
 * A product's details. Its specifications are fields of their own, one for each the
 * category asks for (`attr_material`); the action collects them and the API checks them.
 */
export const productFormSchema = productNewFormSchema.extend({
  description: z.string().trim().max(2000, 'Use at most 2000 characters'),
  featured: tickBox,
});

/** The step is the button that was pressed; the form holds only the reason. */
export const transitionNoteFormSchema = z.object({
  note: z.string().trim().min(5, 'Say why, in at least 5 characters').max(500),
});

const variantFields = {
  sku: z.string().trim().toUpperCase().pipe(skuSchema),
  name: orNone(z.string().trim().max(80, 'Use at most 80 characters')),
  packQuantity: wholeNumber(1, 100_000),
  packUnit: packUnitSchema,
  price: rupees,
  minQuantity: wholeNumber(1, 100_000),
  quantityStep: wholeNumber(1, 100_000),
  saleMode: saleModeSchema,
  sortOrder,
  shippingWeightG: orNone(wholeNumber(1, MAX_SHIPPING_WEIGHT_G)),
  shippingLengthMm: orNone(wholeNumber(1, MAX_SHIPPING_LENGTH_MM)),
};

const buyNeedsPrice = (
  variant: { saleMode: string; price: number },
  context: z.RefinementCtx,
): void => {
  if (variant.saleMode === 'buy' && variant.price === 0) {
    context.addIssue({
      code: 'custom',
      path: ['price'],
      message: 'An item sold at its price needs a price above zero',
    });
  }
};

export const variantNewFormSchema = z.object(variantFields).superRefine(buyNeedsPrice);
export const variantFormSchema = z
  .object({ ...variantFields, status: variantStatusSchema })
  .superRefine(buyNeedsPrice);

export const priceTierFormSchema = z
  .object({
    audience: priceAudienceSchema,
    minQuantity: wholeNumber(2, 100_000),
    maxQuantity: orNone(wholeNumber(2, 100_000)),
    price: rupees.refine((minor) => minor > 0, 'Enter a price above zero'),
  })
  .refine((tier) => (tier.maxQuantity ?? tier.minQuantity) >= tier.minQuantity, {
    path: ['maxQuantity'],
    message: 'The last quantity cannot be below the first',
  });

export const PICTURE_ENDINGS = ['.png', '.jpg', '.jpeg', '.webp'] as const;

export const pictureFormSchema = z.object({
  file: chosenFile({
    endings: PICTURE_ENDINGS,
    maxBytes: MEDIA_MAX_BYTES,
    tooLarge: 'The file is larger than 2 MB',
  }),
  altText: z
    .string()
    .trim()
    .min(5, 'Describe the picture in at least 5 characters')
    .max(160, 'Use at most 160 characters'),
  source: z
    .string()
    .trim()
    .min(3, 'Say who took or supplied the picture')
    .max(160, 'Use at most 160 characters'),
  licence: mediaLicenceSchema,
});

export const importFormSchema = z.object({
  file: chosenFile({
    endings: ['.csv'],
    // A character can take up to four bytes; the count of characters is checked once read.
    maxBytes: IMPORT_MAX_CHARACTERS,
    tooLarge: 'The file is larger than 1 MB',
  }),
});

const categoryWordingFields = {
  name: categoryCreateSchema.shape.name,
  navLabel: categoryCreateSchema.shape.navLabel,
  description: categoryCreateSchema.shape.description,
  includes: lines.pipe(categoryCreateSchema.shape.includes),
  sortOrder,
};

/** A category's wording. The buyer groups are tick boxes that share the name `segments`. */
export const categoryFormSchema = z.object(categoryWordingFields);
export const categoryNewFormSchema = z.object({
  ...categoryWordingFields,
  parentId: orNone(z.uuid()),
  reason: changeReasonSchema,
});
export const segmentsListSchema = categoryCreateSchema.shape.segments;

export const availabilityFormSchema = z.object({
  status: categoryStatusSchema,
  restricted: tickBox,
  reason: changeReasonSchema,
});

const attributeEditFields = {
  label: z.string().trim().min(1, 'Give the specification a name').max(60),
  unit: orNone(z.string().trim().max(12, 'Use at most 12 characters')),
  required: tickBox,
  filterable: tickBox,
  allowedValues: lines.pipe(
    z.array(z.string().max(60, 'A value may have at most 60 characters')).max(40),
  ),
  sortOrder,
};

export const attributeFormSchema = z.object(attributeEditFields);
export const attributeNewFormSchema = z.object({
  code: attributeCodeSchema,
  dataType: attributeDataTypeSchema,
  ...attributeEditFields,
});

export const brandNewFormSchema = brandCreateSchema.pick({ name: true });
export const brandFormSchema = z.object({
  name: brandCreateSchema.shape.name,
  status: brandStatusSchema,
});

// --- Stock, suppliers and delivery, as staff edit them --------------------------------------

/** A number of packs typed into a box. */
const packs = wholeNumber(0, MAX_STOCK_QUANTITY);

export const warehouseNewFormSchema = z.object({
  code: z.string().trim().toUpperCase().pipe(warehouseCodeSchema),
  name: z.string().trim().min(2, 'Give the warehouse a name').max(100),
  pincode: z.string().trim().pipe(pincodeSchema),
});
export const warehouseFormSchema = z.object({
  name: warehouseNewFormSchema.shape.name,
  pincode: warehouseNewFormSchema.shape.pincode,
  status: warehouseStatusSchema,
});

export const stockTrackFormSchema = z.object({
  sku: z.string().trim().toUpperCase().pipe(skuSchema),
  warehouseId: z.uuid('Choose a warehouse'),
  openingQuantity: packs,
  lowStockThreshold: packs,
});

export const stockThresholdFormSchema = z.object({ lowStockThreshold: packs });

export const stockAdjustFormSchema = z
  .object({
    kind: stockAdjustmentKindSchema,
    quantity: packs,
    reason: stockAdjustmentReasonSchema,
    note: z
      .string()
      .trim()
      .min(5, 'Say what happened, in at least 5 characters')
      .max(300, 'Use at most 300 characters'),
  })
  .superRefine((value, context) => {
    if (value.kind !== 'set' && value.quantity === 0) {
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'Enter how many packs, at least 1',
      });
    }
  });

export const supplierFormSchema = z.object({
  name: z.string().trim().min(2, 'Give the supplier a name').max(120),
  contactName: orNone(z.string().trim().min(2, 'Use at least 2 characters').max(100)),
  contactEmail: orNone(emailSchema),
  contactPhone: orNone(phoneSchema),
  notes: orNone(z.string().trim().max(1000, 'Use at most 1000 characters')),
});

/** The decision is fixed by where the supplier stands; the form holds it and the reason. */
export const supplierDecisionFormSchema = z.object({
  decision: supplierDecisionSchema,
  reason: reasonSchema,
});

export const supplierItemFormSchema = z.object({
  sku: z.string().trim().toUpperCase().pipe(skuSchema),
  supplierSku: orNone(z.string().trim().max(60, 'Use at most 60 characters')),
  leadTimeDays: orNone(wholeNumber(0, MAX_LEAD_TIME_DAYS)),
  cost: orNone(rupees),
});

/**
 * The same form when it changes the terms of a size that is on the record already: the
 * code is not a field then, it travels with the form. The action checks the whole of it.
 */
export const supplierItemTermsFormSchema = supplierItemFormSchema.omit({ sku: true });

const placeName = z.string().trim().min(2, 'Use at least 2 characters').max(80);
const zone = z.string().trim().toLowerCase().pipe(deliveryZoneSchema);

/** PIN codes typed or pasted into one box, separated by spaces, commas or new lines. */
const pincodeList = z.string().transform((text, context) => {
  const { pincodes, invalid } = readPincodes(text);
  const problem = (message: string) => {
    context.addIssue({ code: 'custom', message });
    return z.NEVER;
  };
  if (invalid.length > 0) {
    return problem(
      `Not a six-digit PIN code: ${invalid.slice(0, 5).join(', ')}${invalid.length > 5 ? ' and more' : ''}`,
    );
  }
  if (pincodes.length === 0) return problem('Enter at least one PIN code');
  if (pincodes.length > MAX_PINCODES_PER_REQUEST) {
    return problem(`Add at most ${MAX_PINCODES_PER_REQUEST} PIN codes at a time`);
  }
  return pincodes;
});

export const pincodesAddFormSchema = z.object({
  pincodes: pincodeList,
  city: placeName,
  state: placeName,
  zone,
});

export const pincodeFormSchema = z.object({
  city: placeName,
  state: placeName,
  zone,
  active: tickBox,
});

/** A weight typed in kilograms, with up to three decimal places, read into grams. */
const kilograms = z
  .string()
  .trim()
  .transform((text, context) => {
    const match = /^(\d{1,5})(?:\.(\d{1,3}))?$/.exec(text);
    const grams =
      match === null ? null : Number(match[1]) * 1000 + Number((match[2] ?? '').padEnd(3, '0'));
    if (grams === null || grams < 1 || grams > MAX_PARCEL_WEIGHT_G) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a weight in kilograms, such as 20 or 2.5',
      });
      return z.NEVER;
    }
    return grams;
  });

const methodFields = {
  name: z.string().trim().min(2, 'Give the method a name').max(80),
  maxWeightG: orNone(kilograms),
  maxLengthMm: orNone(wholeNumber(1, MAX_PARCEL_LENGTH_MM)),
  sortOrder,
};

export const deliveryMethodNewFormSchema = z.object({
  code: z.string().trim().toUpperCase().pipe(deliveryMethodCodeSchema),
  ...methodFields,
});
export const deliveryMethodFormSchema = z.object({
  ...methodFields,
  status: deliveryMethodStatusSchema,
});

export const deliveryRateFormSchema = z.object({
  zone,
  minOrder: rupees,
  charge: rupees.refine(
    (minor) => minor <= MAX_DELIVERY_CHARGE_MINOR,
    'This is more than the store accepts as a delivery charge',
  ),
});

// --- Orders and returns, as staff move them on ----------------------------------------------
//
// None of these forms has a field for an amount. A refund is what remains of a payment, or
// the value of the goods that came back, and the server works it out.

/** "Hand to the carrier": who carries the order and, if there is one, the carrier's reference. */
export const shipOrderFormSchema = shipOrderRequestSchema;
/** "Cancel the order": why. */
export const cancelOrderFormSchema = cancelOrderRequestSchema;
/** "Refund this payment": why. The browser checks this much. */
export const refundPaymentFormSchema = refundPaymentRequestSchema;
/** With the hidden reference of the payment, which the order's page sends beside the reason. */
export const refundPaymentSentFormSchema = refundPaymentRequestSchema.extend({
  paymentId: idParamSchema,
});
/** "Accept" a return, with a note for the buyer if there is something to say. */
export const acceptReturnFormSchema = acceptReturnRequestSchema;
/** "Refuse" a return: the reason, which the buyer is shown. */
export const rejectReturnFormSchema = rejectReturnRequestSchema;

// --- Cart and checkout ----------------------------------------------------------------------
//
// These forms send a product code, a quantity and choices. None has a field for a price or
// an amount: the server works those out.

const cartQuantity = wholeNumber(1, MAX_LINE_QUANTITY);

/**
 * The quantity box of "Add to cart" and of a cart line. The size's own minimum and step are
 * the API's to check, because they can change while the page is open.
 */
export const cartQuantityFormSchema = z.object({ quantity: cartQuantity });
/** With the hidden product code the product page sends beside the quantity. */
export const cartAddFormSchema = z.object({ sku: skuSchema, quantity: cartQuantity });
/** With the hidden line reference the cart page sends beside the quantity. */
export const cartLineFormSchema = z.object({ id: idParamSchema, quantity: cartQuantity });
/** "Remove": the line and nothing else. */
export const cartLineRefFormSchema = z.object({ id: idParamSchema });

/** An address chosen from a list. A list with nothing chosen sends nothing at all. */
const chosenAddress = (message: string) =>
  z.preprocess((value) => (value === undefined ? '' : value), z.string().pipe(z.uuid(message)));

/**
 * The choices of the checkout: where to deliver, whom to bill and how to send it. The bill
 * goes to the delivery address unless another is chosen, and a method need not be chosen
 * while there is none to choose.
 */
export const checkoutChoicesFormSchema = z.object({
  shipTo: chosenAddress('Choose the address to deliver to'),
  billTo: orNone(z.uuid('Choose an address from the list')),
  method: orNone(z.string().trim().min(1).max(30)),
});

/** The one field of the checkout's choices that the browser checks: the list for the bill. */
export const checkoutBillToFormSchema = checkoutChoicesFormSchema.pick({ billTo: true });

/**
 * "Place order". The hash names the order the page showed and the key names this attempt;
 * both are hidden fields the page was given, so the browser checks only the tick box.
 */
export const placeOrderTermsFormSchema = z.object({
  terms: tickBox.refine((ticked) => ticked, 'Tick the box to accept the terms'),
});
export const placeOrderFormSchema = placeOrderTermsFormSchema.extend({
  pricingHash: orderCreateSchema.shape.pricingHash,
  attempt: idempotencyKeySchema,
});

// --- Paying and returning, as a buyer does them ---------------------------------------------
//
// Like the cart's, these forms carry no amount. "Pay now" and "Cancel order" are buttons
// with nothing to check. A return names lines and packs; what they are worth is the server's
// to say.

/** A button of the payment simulator's page: the outcome it stands for, as a hidden field. */
export const simulatorOutcomeFormSchema = simulatorOutcomeRequestSchema;

/** The name of the box that holds how many packs of an order's line are to go back. */
export function returnQuantityField(lineNo: number): string {
  return `qty_${lineNo}`;
}

/** What the form of a return needs to know about a line of the order. */
export interface ReturnableLine {
  lineNo: number;
  /** The most packs of the line a return may still be asked for. */
  returnableQuantity: number;
}

/** The part of a return's form that every order has: why, and a note in the buyer's words. */
const returnDetailsFormSchema = z.object({
  reason: z.enum(RETURN_REASONS, 'Choose a reason'),
  note: returnRequestSchema.shape.note,
});

/**
 * The form of a return, for the lines of one order that can still go back.
 *
 * Which boxes the form has depends on the order, so the schema is built for its lines: a
 * box for each (`qty_1`, `qty_2`), from 0 to what may still be returned of that line, with
 * a reason and a note. A box left empty counts as 0. At least one line must have a number
 * above 0; when none has, the first box says so, because that is where the buyer begins.
 *
 * What comes out is what the API takes (`returnRequestSchema`): the lines with a number
 * above 0, by their line number.
 */
export function returnFormSchema(lines: readonly ReturnableLine[]) {
  const boxes: Record<string, z.ZodType<number>> = {};
  for (const line of lines) {
    boxes[returnQuantityField(line.lineNo)] = z.preprocess(
      (value) =>
        value === undefined || (typeof value === 'string' && value.trim() === '') ? '0' : value,
      wholeNumber(0, line.returnableQuantity),
    );
  }
  const first = lines[0];
  // The boxes are read by name: which names there are is known only here, not to the types.
  const packsIn = (form: unknown, line: ReturnableLine): number => {
    const value = (form as Record<string, unknown>)[returnQuantityField(line.lineNo)];
    return typeof value === 'number' ? value : 0;
  };

  return returnDetailsFormSchema
    .and(z.object(boxes))
    .superRefine((form, context) => {
      if (first !== undefined && !lines.some((line) => packsIn(form, line) > 0)) {
        context.addIssue({
          code: 'custom',
          path: [returnQuantityField(first.lineNo)],
          message: 'Enter how many packs to return, for at least one line',
        });
      }
    })
    .transform((form) => {
      const { reason, note } = form as z.output<typeof returnDetailsFormSchema>;
      return {
        lines: lines
          .map((line) => ({ lineNo: line.lineNo, quantity: packsIn(form, line) }))
          .filter((line) => line.quantity > 0),
        reason,
        note,
      };
    });
}
