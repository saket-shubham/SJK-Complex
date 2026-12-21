import { Body, Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  simulatorOutcomeRequestSchema,
  simulatorOutcomeResultSchema,
  simulatorSessionRefSchema,
  simulatorSessionSchema,
  type SimulatorOutcomeRequest,
  type SimulatorOutcomeResult,
  type SimulatorSession,
} from '@app/contracts';
import { Public } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { SimulatorService } from './simulator.service.js';

/**
 * The payment simulator's own page, which stands in for a provider's hosted payment page.
 * It is open to whoever holds a payment's reference, as a provider's page is, and shows
 * an order reference and an amount and nothing about a person. It answers 404 wherever
 * the simulator is not the provider in use.
 *
 * Nothing here marks an order as paid. Choosing an outcome makes the simulated provider
 * send its signed message, and that message is processed like any other.
 */
@ApiTags('Payment simulator')
@ApiProblemResponse()
@Public()
@Controller('payments/simulator/sessions')
export class SimulatorController {
  constructor(private readonly simulator: SimulatorService) {}

  @Get(':ref')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A simulated payment, for its page' })
  @ApiParam({ name: 'ref', description: 'The payment’s reference.' })
  @ApiOkResponse({ description: 'The payment.', standardSchema: simulatorSessionSchema })
  session(
    @Param('ref', { schema: simulatorSessionRefSchema }) ref: string,
  ): Promise<SimulatorSession> {
    return this.simulator.session(ref);
  }

  @Post(':ref/outcome')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Choose what the simulated provider reports',
    description:
      'Works once for a payment (409 afterwards, and once its time is up). The provider’s ' +
      'message is sent by the worker; the order changes only when that message has been ' +
      'processed. No money moves.',
  })
  @ApiParam({ name: 'ref', description: 'The payment’s reference.' })
  @ApiOkResponse({
    description: 'The outcome was accepted.',
    standardSchema: simulatorOutcomeResultSchema,
  })
  choose(
    @Param('ref', { schema: simulatorSessionRefSchema }) ref: string,
    @Body({ schema: simulatorOutcomeRequestSchema }) body: SimulatorOutcomeRequest,
  ): Promise<SimulatorOutcomeResult> {
    return this.simulator.choose(ref, body.outcome);
  }
}
