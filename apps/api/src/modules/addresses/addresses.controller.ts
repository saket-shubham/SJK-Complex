import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Put } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  addressInputSchema,
  addressListResponseSchema,
  addressSchema,
  doneResponseSchema,
  idParamSchema,
  type Address,
  type AddressInput,
  type AddressListResponse,
  type DoneResponse,
} from '@app/contracts';
import { CurrentUser, RequireUser, type Principal } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { AddressesService } from './addresses.service.js';

/** The signed-in customer's own addresses. An address of another account is "not found". */
@ApiTags('Your account')
@ApiProblemResponse()
@RequireUser()
@Controller('me/addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List your addresses' })
  @ApiOkResponse({ description: 'Your addresses.', standardSchema: addressListResponseSchema })
  async list(@CurrentUser() principal: Principal): Promise<AddressListResponse> {
    return { items: await this.addresses.list(principal.userId) };
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One of your addresses' })
  @ApiParam({ name: 'id', description: 'The address.' })
  @ApiOkResponse({ description: 'The address.', standardSchema: addressSchema })
  get(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Address> {
    return this.addresses.get(principal.userId, id);
  }

  @Post()
  @ApiOperation({
    summary: 'Add an address',
    description: 'The first address of an account becomes its default for delivery and billing.',
  })
  @ApiCreatedResponse({ description: 'The new address.', standardSchema: addressSchema })
  create(
    @CurrentUser() principal: Principal,
    @Body({ schema: addressInputSchema }) body: AddressInput,
  ): Promise<Address> {
    return this.addresses.create(principal.userId, body);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Replace an address' })
  @ApiParam({ name: 'id', description: 'The address.' })
  @ApiOkResponse({ description: 'The address as it now is.', standardSchema: addressSchema })
  update(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: addressInputSchema }) body: AddressInput,
  ): Promise<Address> {
    return this.addresses.update(principal.userId, id, body);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove an address' })
  @ApiParam({ name: 'id', description: 'The address.' })
  @ApiOkResponse({ description: 'Removed.', standardSchema: doneResponseSchema })
  async remove(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<DoneResponse> {
    await this.addresses.remove(principal.userId, id);
    return { status: 'done' };
  }
}
