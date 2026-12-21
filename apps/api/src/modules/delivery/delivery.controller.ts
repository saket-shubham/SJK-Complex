import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  deliveryCheckQuerySchema,
  deliveryCheckResponseSchema,
  type DeliveryCheckQuery,
  type DeliveryCheckResponse,
} from '@app/contracts';
import { Public } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { DeliveryService } from './delivery.service.js';

/**
 * Delivery, as anyone may ask about it: whether a PIN code is served, by which methods and
 * at what charge. Delivery times are not configured, and nothing here states or implies one.
 */
@ApiTags('Delivery')
@ApiProblemResponse()
@Public()
@Controller('delivery')
export class DeliveryController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get('check')
  @ApiOperation({
    summary: 'Whether the store delivers to a PIN code, how and at what charge',
    description:
      'True only for a PIN code that is on the store’s list and switched on. A PIN code ' +
      'that is not on the list is answered with `serviceable: false`, not with an error. ' +
      'An entry that is sample data says so with `demo: true`. `methods` lists the delivery ' +
      'methods that have a charge set for the PIN code’s area; it is empty where none is ' +
      'set, which means "not known", never "free". With `sku`, each method also says ' +
      'whether that many packs of the size fit its parcel limits. No delivery time is given.',
  })
  @ApiQuery({
    name: 'pincode',
    required: true,
    description: 'A six-digit Indian PIN code.',
    schema: { type: 'string', pattern: '^[1-9][0-9]{5}$' },
  })
  @ApiQuery({
    name: 'sku',
    required: false,
    description: 'The product code of the size being looked at.',
    schema: { type: 'string' },
  })
  @ApiQuery({
    name: 'quantity',
    required: false,
    description: 'How many packs of it. One when left out.',
    schema: { type: 'integer', minimum: 1 },
  })
  @ApiOkResponse({ description: 'The answer.', standardSchema: deliveryCheckResponseSchema })
  check(
    @Query({ schema: deliveryCheckQuerySchema }) query: DeliveryCheckQuery,
  ): Promise<DeliveryCheckResponse> {
    return this.delivery.check(query);
  }
}
