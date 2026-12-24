import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { dashboardSchema, type Dashboard } from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { DashboardService } from './dashboard.service.js';

/** The first page a member of staff sees: what waits for them. */
@ApiTags('Staff: dashboard')
@ApiProblemResponse()
@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @RequireStaff()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'How many records wait for somebody',
    description:
      'Counted from the database when it is asked. Each figure leads to the list that ' +
      'shows exactly the records it counted, and a caller is sent only the figures whose ' +
      'list their roles may open. No sum of money, no trend.',
  })
  @ApiOkResponse({ description: 'The figures for the caller.', standardSchema: dashboardSchema })
  read(@CurrentUser() principal: Principal): Promise<Dashboard> {
    return this.dashboard.read(principal);
  }
}
