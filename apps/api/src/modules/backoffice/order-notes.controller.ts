import { Body, Controller, Get, Header, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  ORDER_READ_ROLES,
  addSupportNoteRequestSchema,
  idParamSchema,
  supportNoteListQuerySchema,
  supportNotePageSchema,
  supportNoteSchema,
  type AddSupportNoteRequest,
  type SupportNote,
  type SupportNoteListQuery,
  type SupportNotePage,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { SupportNotesService } from './support-notes.service.js';

/** Support notes about an order, for everybody who may read the order in the back office. */
@ApiTags('Staff: orders')
@ApiProblemResponse()
@Controller('admin/orders/:id/notes')
export class OrderNotesController {
  constructor(private readonly notes: SupportNotesService) {}

  @Get()
  @RequireStaff(...ORDER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Support notes about an order, newest first',
    description: 'Written by staff for staff. Never shown or sent to the buyer.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'One page of notes.', standardSchema: supportNotePageSchema })
  list(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: supportNoteListQuerySchema }) query: SupportNoteListQuery,
  ): Promise<SupportNotePage> {
    return this.notes.list({ orderId: id }, query);
  }

  @Post()
  @RequireStaff(...ORDER_READ_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Write a support note about an order',
    description: 'A note cannot be changed or removed afterwards.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The note.', standardSchema: supportNoteSchema })
  add(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: addSupportNoteRequestSchema }) body: AddSupportNoteRequest,
  ): Promise<SupportNote> {
    return this.notes.add({ orderId: id }, body.body, principal);
  }
}
