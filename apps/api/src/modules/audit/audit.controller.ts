import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  auditListQuerySchema,
  auditPageSchema,
  type AuditListQuery,
  type AuditPage,
} from '@app/contracts';
import { RequireStaff } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { AuditService } from './audit.service.js';

@ApiTags('Staff: audit log')
@ApiProblemResponse()
@Controller('admin/audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequireStaff('admin')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List privileged changes',
    description: 'Newest first. Administrators only. Entries cannot be changed or removed.',
  })
  @ApiOkResponse({ description: 'One page of the log.', standardSchema: auditPageSchema })
  list(@Query({ schema: auditListQuerySchema }) query: AuditListQuery): Promise<AuditPage> {
    return this.audit.list(query);
  }
}
