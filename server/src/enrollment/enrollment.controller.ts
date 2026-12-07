import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth/auth.guard.js';
import { Public } from '../auth/public.decorator.js';
import { CreateEnrollmentDto, EnrollDto, EnrolledDto, EnrollmentDto } from './enrollment.dto.js';
import { EnrollmentService } from './enrollment.service.js';

@ApiTags('enrollment')
@Controller()
export class EnrollmentController {
  constructor(private readonly enrollment: EnrollmentService) {}

  /** Creates a one-time enrollment token for a new (or reinstalled) device. */
  @Post('enrollments')
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: EnrollmentDto })
  create(
    @Body() body: CreateEnrollmentDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<EnrollmentDto> {
    return this.enrollment.createToken(body.deviceId, request.user.username, request.ip ?? null);
  }

  /** Called by the agent: trades an enrollment token for NATS credentials. */
  @Public()
  @Post('enroll')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOkResponse({ type: EnrolledDto })
  @ApiUnauthorizedResponse({ description: 'Unknown, used or expired token' })
  @ApiTooManyRequestsResponse()
  async enroll(@Body() body: EnrollDto, @Req() request: Request): Promise<EnrolledDto> {
    const result = await this.enrollment.enroll({
      token: body.token,
      deviceId: body.deviceId,
      publicKey: body.publicKey,
      ip: request.ip ?? null,
    });
    if (!result) throw new UnauthorizedException('Enrollment rejected');
    return result;
  }
}
