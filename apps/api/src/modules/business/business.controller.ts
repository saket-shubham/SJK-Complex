import { Body, Controller, Get, Header, Post, Put, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  businessApplicationSchema,
  businessSchema,
  myBusinessResponseSchema,
  type Business,
  type BusinessApplication,
  type MyBusinessResponse,
} from '@app/contracts';
import { CurrentUser, RequireUser, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { BusinessService } from './business.service.js';

/** The signed-in person's own business account. */
@ApiTags('Business accounts')
@ApiProblemResponse()
@RequireUser()
@Controller()
export class BusinessController {
  constructor(private readonly businesses: BusinessService) {}

  @Post('business-applications')
  @ApiOperation({
    summary: 'Apply for a business account',
    description:
      'Creates the business as "submitted". It changes nothing about what the applicant can ' +
      'see or buy until a member of staff approves it.',
  })
  @ApiCreatedResponse({ description: 'The application.', standardSchema: businessSchema })
  apply(
    @CurrentUser() principal: Principal,
    @Body({ schema: businessApplicationSchema }) body: BusinessApplication,
    @Req() request: Request,
  ): Promise<Business> {
    return this.businesses.apply(principal, body, requestIdOf(request));
  }

  @Get('me/business')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Your business and what it entitles you to',
    description:
      '`pricingAudience` is `business` only for an active member of an approved business.',
  })
  @ApiOkResponse({ description: 'Your business.', standardSchema: myBusinessResponseSchema })
  mine(@CurrentUser() principal: Principal): Promise<MyBusinessResponse> {
    return this.businesses.mine(principal.userId);
  }

  @Put('me/business')
  @ApiOperation({
    summary: 'Correct your application',
    description:
      'Only the owner, and only while the application is waiting or was rejected. A rejected ' +
      'application goes back into the queue.',
  })
  @ApiOkResponse({ description: 'The application as it now is.', standardSchema: businessSchema })
  update(
    @CurrentUser() principal: Principal,
    @Body({ schema: businessApplicationSchema }) body: BusinessApplication,
    @Req() request: Request,
  ): Promise<Business> {
    return this.businesses.update(principal, body, requestIdOf(request));
  }
}
