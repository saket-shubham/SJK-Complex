import { Controller, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  WEBHOOK_SIGNATURE_HEADER,
  webhookAckSchema,
  webhookProviderParamSchema,
  type WebhookAck,
} from '@app/contracts';
import { Public, SkipCsrf } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { PaymentsService } from './payments.service.js';

/**
 * Where a payment provider tells the store what happened. It is open to the internet and
 * carries no session: a message proves where it comes from with its signature, which is
 * checked against the exact bytes that arrived (`configure-app.ts` keeps them for this
 * route). That is also why the form-token check does not apply here.
 */
@ApiTags('Payments')
@ApiProblemResponse()
@Controller('webhooks/payments')
export class PaymentWebhookController {
  constructor(private readonly payments: PaymentsService) {}

  @Post(':provider')
  @Public()
  @SkipCsrf()
  @HttpCode(200)
  @ApiOperation({
    summary: 'A message from the payment provider',
    description:
      'The body is the provider’s own. It must carry a signature made with the secret the ' +
      'store shares with the provider, not older than a few minutes; otherwise the answer ' +
      'is 401 `WEBHOOK_SIGNATURE_INVALID` and nothing is kept. A message is processed ' +
      'once: sent again, it answers `duplicate: true` and changes nothing. Only such a ' +
      'message marks a payment as received, and it confirms the order only when its ' +
      'amount and currency are the order’s.',
  })
  @ApiParam({ name: 'provider', description: 'The provider’s name, such as `simulator`.' })
  @ApiHeader({
    name: WEBHOOK_SIGNATURE_HEADER,
    required: true,
    description: '`t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`',
  })
  @ApiOkResponse({ description: 'The message was taken in.', standardSchema: webhookAckSchema })
  receive(
    @Param('provider', { schema: webhookProviderParamSchema }) provider: string,
    @Headers(WEBHOOK_SIGNATURE_HEADER.toLowerCase()) signature: string | undefined,
    @Req() request: Request,
  ): Promise<WebhookAck> {
    return this.payments.receive(provider, request.body, signature);
  }
}
