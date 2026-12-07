import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ListSessionsQuery, SessionDto } from './session.dto.js';
import { SessionsService } from './sessions.service.js';

@ApiTags('sessions')
@ApiBearerAuth()
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  /** Session history (audit log), newest first. */
  @Get()
  @ApiOkResponse({ type: [SessionDto] })
  list(@Query() query: ListSessionsQuery): Promise<SessionDto[]> {
    return this.sessions.list(query);
  }
}
