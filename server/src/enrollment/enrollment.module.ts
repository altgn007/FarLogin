import { Module } from '@nestjs/common';
import { DeviceCredentialsService } from './device-credentials.service.js';
import { EnrollmentController } from './enrollment.controller.js';
import { EnrollmentService } from './enrollment.service.js';

@Module({
  controllers: [EnrollmentController],
  providers: [EnrollmentService, DeviceCredentialsService],
})
export class EnrollmentModule {}
