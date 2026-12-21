import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  healthResponseSchema,
  readinessResponseSchema,
  type HealthResponse,
  type ReadinessResponse,
} from '@app/contracts';
import { Public } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { HealthService } from './health.service.js';

/**
 * Probes for load balancers, orchestrators and monitoring.
 * They are exempt from rate limiting so that a traffic spike cannot make a healthy instance
 * look unhealthy.
 */
@ApiTags('Platform')
@ApiProblemResponse()
@SkipThrottle()
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Liveness',
    description: 'The process is running. Says nothing about the database.',
  })
  @ApiOkResponse({ description: 'The process is running.', standardSchema: healthResponseSchema })
  live(): HealthResponse {
    return this.health.liveness();
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Readiness',
    description:
      'The database is reachable and every migration shipped with this build is applied. ' +
      'The body has the same shape for 200 and 503.',
  })
  @ApiOkResponse({
    description: 'Ready to serve requests.',
    standardSchema: readinessResponseSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'Not ready. `checks` shows which dependency is the cause.',
    standardSchema: readinessResponseSchema,
  })
  async ready(@Res({ passthrough: true }) response: Response): Promise<ReadinessResponse> {
    const readiness = await this.health.readiness();
    if (readiness.status !== 'ready') {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return readiness;
  }
}
