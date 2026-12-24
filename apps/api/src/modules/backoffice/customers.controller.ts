import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CUSTOMER_READ_ROLES,
  addSupportNoteRequestSchema,
  adminCustomerListQuerySchema,
  adminCustomerPageSchema,
  adminCustomerSchema,
  idParamSchema,
  reasonRequestSchema,
  supportNoteListQuerySchema,
  supportNotePageSchema,
  supportNoteSchema,
  type AddSupportNoteRequest,
  type AdminCustomer,
  type AdminCustomerListQuery,
  type AdminCustomerPage,
  type ReasonRequest,
  type SupportNote,
  type SupportNoteListQuery,
  type SupportNotePage,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { CustomersService } from './customers.service.js';
import { SupportNotesService } from './support-notes.service.js';

/**
 * Customers for the staff who help them: who an account is and what leads to its orders.
 * Support, order and sales staff read and write notes; only an administrator suspends an
 * account, with a reason.
 */
@ApiTags('Staff: customers')
@ApiProblemResponse()
@Controller('admin/customers')
export class CustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly notes: SupportNotesService,
  ) {}

  @Get()
  @RequireStaff(...CUSTOMER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Accounts, the newest first',
    description:
      'Search by part of a name or of an email address. A whole order number finds the ' +
      'account that placed the order, for a caller who may read orders.',
  })
  @ApiOkResponse({ description: 'One page of accounts.', standardSchema: adminCustomerPageSchema })
  list(
    @CurrentUser() principal: Principal,
    @Query({ schema: adminCustomerListQuerySchema }) query: AdminCustomerListQuery,
  ): Promise<AdminCustomerPage> {
    return this.customers.list(query, principal);
  }

  @Get(':id')
  @RequireStaff(...CUSTOMER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'One account',
    description:
      'The name, the email address, where the account stands, its business, and its newest ' +
      'orders and returns for a caller who may read orders. No address, no phone number, ' +
      'nothing about sign-in.',
  })
  @ApiParam({ name: 'id', description: 'The account.' })
  @ApiOkResponse({ description: 'The account.', standardSchema: adminCustomerSchema })
  get(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<AdminCustomer> {
    return this.customers.get(id, principal);
  }

  @Post(':id/suspend')
  @RequireStaff('admin')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Suspend a customer’s account',
    description:
      'Takes a reason. The account can no longer sign in and every session it has is ' +
      'ended. 409 for an account that is already suspended, holds a staff role, or is ' +
      'the caller’s own.',
  })
  @ApiParam({ name: 'id', description: 'The account.' })
  @ApiOkResponse({ description: 'The account as it now is.', standardSchema: adminCustomerSchema })
  suspend(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: reasonRequestSchema }) body: ReasonRequest,
  ): Promise<AdminCustomer> {
    return this.customers.setStatus(id, 'suspended', body.reason, principal, requestIdOf(request));
  }

  @Post(':id/reinstate')
  @RequireStaff('admin')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Lift the suspension of an account',
    description: 'Takes a reason. 409 for an account that is not suspended.',
  })
  @ApiParam({ name: 'id', description: 'The account.' })
  @ApiOkResponse({ description: 'The account as it now is.', standardSchema: adminCustomerSchema })
  reinstate(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: reasonRequestSchema }) body: ReasonRequest,
  ): Promise<AdminCustomer> {
    return this.customers.setStatus(id, 'active', body.reason, principal, requestIdOf(request));
  }

  @Get(':id/notes')
  @RequireStaff(...CUSTOMER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Support notes about an account, newest first',
    description: 'Written by staff for staff. Never shown or sent to the customer.',
  })
  @ApiParam({ name: 'id', description: 'The account.' })
  @ApiOkResponse({ description: 'One page of notes.', standardSchema: supportNotePageSchema })
  listNotes(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: supportNoteListQuerySchema }) query: SupportNoteListQuery,
  ): Promise<SupportNotePage> {
    return this.notes.list({ customerId: id }, query);
  }

  @Post(':id/notes')
  @RequireStaff(...CUSTOMER_READ_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Write a support note about an account',
    description: 'A note cannot be changed or removed afterwards.',
  })
  @ApiParam({ name: 'id', description: 'The account.' })
  @ApiOkResponse({ description: 'The note.', standardSchema: supportNoteSchema })
  addNote(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: addSupportNoteRequestSchema }) body: AddSupportNoteRequest,
  ): Promise<SupportNote> {
    return this.notes.add({ customerId: id }, body.body, principal);
  }
}
