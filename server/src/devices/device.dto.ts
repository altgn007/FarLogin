import { ApiProperty } from '@nestjs/swagger';

/** Status fields are null until the first heartbeat after enrollment. */
export class DeviceDto {
  @ApiProperty({ example: 'edge-gateway-01' })
  id: string;

  @ApiProperty({ nullable: true, type: Date })
  enrolledAt: Date | null;

  @ApiProperty({ example: 'edge-gateway-01', nullable: true, type: String })
  hostname: string | null;

  @ApiProperty({ example: 'linux', nullable: true, type: String })
  os: string | null;

  @ApiProperty({ example: 'Debian GNU/Linux 13 (trixie)', nullable: true, type: String })
  osVersion: string | null;

  @ApiProperty({ example: 'x86_64', nullable: true, type: String })
  arch: string | null;

  @ApiProperty({ example: '0.1.0', nullable: true, type: String })
  agentVersion: string | null;

  @ApiProperty({ example: 821, nullable: true, type: Number })
  uptimeSecs: number | null;

  @ApiProperty({ nullable: true, type: Date })
  lastSeenAt: Date | null;

  @ApiProperty({ description: 'A heartbeat arrived recently' })
  online: boolean;
}
