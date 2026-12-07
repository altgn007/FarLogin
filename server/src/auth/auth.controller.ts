import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { LoginDto, MeDto, TokenDto } from './auth.dto.js';
import type { AuthenticatedRequest } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { Public } from './public.decorator.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  // Slows down password guessing: 10 attempts per minute per client IP.
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOkResponse({ type: TokenDto })
  @ApiUnauthorizedResponse({ description: 'Invalid username or password' })
  @ApiTooManyRequestsResponse()
  async login(@Body() body: LoginDto, @Req() request: Request): Promise<TokenDto> {
    const accessToken = await this.auth.login(body.username, body.password);
    const ip = request.ip ?? null;
    if (!accessToken) {
      await this.audit.record({ action: 'auth.login_failed', username: body.username, ip });
      // Same answer for an unknown user and a wrong password.
      throw new UnauthorizedException('Invalid username or password');
    }
    await this.audit.record({ action: 'auth.login', username: body.username, ip });
    return { accessToken };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ type: MeDto })
  me(@Req() request: AuthenticatedRequest): MeDto {
    return request.user;
  }
}
