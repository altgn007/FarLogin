import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class SessionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'edge-gateway-01' })
  deviceId: string;

  @ApiProperty({ example: 'admin' })
  username: string;

  @ApiProperty({ example: '172.18.0.1', nullable: true, type: String })
  clientIp: string | null;

  @ApiProperty()
  startedAt: Date;

  @ApiProperty({ nullable: true, type: Date })
  endedAt: Date | null;

  @ApiProperty({ nullable: true, type: Number, description: 'Shell exit code' })
  exitCode: number | null;
}

export class ListSessionsQuery {
  @ApiPropertyOptional({ description: 'Only sessions on this device' })
  @IsOptional()
  @IsString()
  deviceId?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
