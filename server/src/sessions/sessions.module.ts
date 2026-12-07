import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { SessionsController } from './sessions.controller.js';
import { SessionsService } from './sessions.service.js';
import { TerminalGateway } from './terminal.gateway.js';
import { TerminalService } from './terminal.service.js';

@Module({
  imports: [AuthModule, DevicesModule],
  controllers: [SessionsController],
  providers: [SessionsService, TerminalService, TerminalGateway],
})
export class SessionsModule {}
