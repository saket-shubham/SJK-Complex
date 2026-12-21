import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  adminDeliveryMethodDetailSchema,
  adminDeliveryMethodListSchema,
  adminPincodeListQuerySchema,
  adminPincodePageSchema,
  adminPincodeSchema,
  deliveryMethodCreateSchema,
  deliveryMethodUpdateSchema,
  deliveryRateSetSchema,
  idParamSchema,
  pincodeSchema,
  pincodesAddedSchema,
  pincodesAddSchema,
  pincodeUpdateSchema,
  type AdminDeliveryMethodDetail,
  type AdminDeliveryMethodList,
  type AdminPincode,
  type AdminPincodeListQuery,
  type AdminPincodePage,
  type DeliveryMethodCreate,
  type DeliveryMethodUpdate,
  type DeliveryRateSet,
  type PincodesAdd,
  type PincodesAdded,
  type PincodeUpdate,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { DeliveryAdminService } from './delivery-admin.service.js';

/**
 * Delivery configuration, for inventory staff and administrators: where the store
 * delivers, by which methods, and what each costs. The public check answers from this and
 * from nothing else.
 */
@ApiTags('Staff: delivery')
@ApiProblemResponse()
@RequireStaff('staff_inventory')
@Controller('admin/delivery')
export class AdminDeliveryController {
  constructor(private readonly delivery: DeliveryAdminService) {}

  @Get('pincodes')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'The PIN codes on the delivery list',
    description: '`q` is the first digits of a PIN code, or part of a city’s name.',
  })
  @ApiOkResponse({ description: 'One page of PIN codes.', standardSchema: adminPincodePageSchema })
  pincodes(
    @Query({ schema: adminPincodeListQuerySchema }) query: AdminPincodeListQuery,
  ): Promise<AdminPincodePage> {
    return this.delivery.listPincodes(query);
  }

  @Post('pincodes')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add PIN codes of one place',
    description: 'A PIN code that is already on the list is left as it is and named in the answer.',
  })
  @ApiOkResponse({ description: 'What was added.', standardSchema: pincodesAddedSchema })
  addPincodes(
    @CurrentUser() actor: Principal,
    @Body({ schema: pincodesAddSchema }) body: PincodesAdd,
    @Req() request: Request,
  ): Promise<PincodesAdded> {
    return this.delivery.addPincodes(actor, body, requestIdOf(request));
  }

  @Patch('pincodes/:pincode')
  @ApiOperation({
    summary: 'Change a PIN code’s place or area, or switch it on or off',
    description: 'A PIN code is never deleted. Switched off, the store no longer delivers there.',
  })
  @ApiParam({ name: 'pincode', description: 'The PIN code.' })
  @ApiOkResponse({ description: 'The entry as it now is.', standardSchema: adminPincodeSchema })
  updatePincode(
    @CurrentUser() actor: Principal,
    @Param('pincode', { schema: pincodeSchema }) pincode: string,
    @Body({ schema: pincodeUpdateSchema }) body: PincodeUpdate,
    @Req() request: Request,
  ): Promise<AdminPincode> {
    return this.delivery.updatePincode(actor, pincode, body, requestIdOf(request));
  }

  @Get('methods')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Every delivery method' })
  @ApiOkResponse({ description: 'The methods.', standardSchema: adminDeliveryMethodListSchema })
  async methods(): Promise<AdminDeliveryMethodList> {
    return { items: await this.delivery.listMethods() };
  }

  @Get('methods/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One delivery method, with its charges' })
  @ApiParam({ name: 'id', description: 'The method.' })
  @ApiOkResponse({ description: 'The method.', standardSchema: adminDeliveryMethodDetailSchema })
  method(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminDeliveryMethodDetail> {
    return this.delivery.getMethod(id);
  }

  @Post('methods')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add a delivery method',
    description: 'A method is offered to a PIN code only once a charge is set for its area.',
  })
  @ApiOkResponse({
    description: 'The new method.',
    standardSchema: adminDeliveryMethodDetailSchema,
  })
  createMethod(
    @CurrentUser() actor: Principal,
    @Body({ schema: deliveryMethodCreateSchema }) body: DeliveryMethodCreate,
    @Req() request: Request,
  ): Promise<AdminDeliveryMethodDetail> {
    return this.delivery.createMethod(actor, body, requestIdOf(request));
  }

  @Patch('methods/:id')
  @ApiOperation({ summary: 'Change a delivery method, its parcel limits or whether it is offered' })
  @ApiParam({ name: 'id', description: 'The method.' })
  @ApiOkResponse({
    description: 'The method as it now is.',
    standardSchema: adminDeliveryMethodDetailSchema,
  })
  updateMethod(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: deliveryMethodUpdateSchema }) body: DeliveryMethodUpdate,
    @Req() request: Request,
  ): Promise<AdminDeliveryMethodDetail> {
    return this.delivery.updateMethod(actor, id, body, requestIdOf(request));
  }

  @Put('methods/:id/rates')
  @ApiOperation({
    summary: 'Set the charge of a method for one area, from one order value',
    description: 'Sending the same area and order value again replaces the charge.',
  })
  @ApiParam({ name: 'id', description: 'The method.' })
  @ApiOkResponse({
    description: 'The method as it now is.',
    standardSchema: adminDeliveryMethodDetailSchema,
  })
  setRate(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: deliveryRateSetSchema }) body: DeliveryRateSet,
    @Req() request: Request,
  ): Promise<AdminDeliveryMethodDetail> {
    return this.delivery.setRate(actor, id, body, requestIdOf(request));
  }

  @Delete('rates/:id')
  @ApiOperation({ summary: 'Remove a charge' })
  @ApiParam({ name: 'id', description: 'The charge.' })
  @ApiOkResponse({
    description: 'Its method as it now is.',
    standardSchema: adminDeliveryMethodDetailSchema,
  })
  removeRate(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: Request,
  ): Promise<AdminDeliveryMethodDetail> {
    return this.delivery.removeRate(actor, id, requestIdOf(request));
  }
}
