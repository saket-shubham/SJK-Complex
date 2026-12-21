import { Body, Controller, Get, Header, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  checkoutChoicesSchema,
  checkoutSchema,
  type Checkout,
  type CheckoutChoices,
} from '@app/contracts';
import { CurrentUser, RequireUser, type Principal } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { CheckoutService } from './checkout.service.js';

/**
 * The signed-in buyer's checkout: their cart as an order, with the address and delivery
 * method they chose. Every amount is worked out by the server; the requests carry choices
 * and never an amount.
 */
@ApiTags('Checkout')
@ApiProblemResponse()
@RequireUser()
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Your order as it would be placed now',
    description:
      'The cart’s lines at their prices now, the delivery and billing addresses, what ' +
      'delivering the whole order to that address costs by each method, and the total. ' +
      '`issues` lists what still stands in the way; when it is empty, `pricingHash` names ' +
      'this exact order and is what `POST /orders` must be sent. Tax is not worked out: ' +
      'no tax treatment is configured, and the summary is not a tax invoice. Reading ' +
      'changes nothing.',
  })
  @ApiOkResponse({ description: 'The checkout.', standardSchema: checkoutSchema })
  view(@CurrentUser() principal: Principal): Promise<Checkout> {
    return this.checkout.view(principal.userId);
  }

  @Put()
  @ApiOperation({
    summary: 'Choose the addresses and the delivery method',
    description:
      'The choices are kept with your cart, so a checkout that was left can be picked up ' +
      'again. An address must be one of your own (404 otherwise). The answer is the order ' +
      'as it would now be placed.',
  })
  @ApiOkResponse({ description: 'The checkout as it now is.', standardSchema: checkoutSchema })
  choose(
    @CurrentUser() principal: Principal,
    @Body({ schema: checkoutChoicesSchema }) body: CheckoutChoices,
  ): Promise<Checkout> {
    return this.checkout.choose(principal.userId, body);
  }
}
