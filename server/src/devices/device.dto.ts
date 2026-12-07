import { ApiProperty } from '@nestjs/swagger';

export class DeviceDto {
  @ApiProperty({ example: 'edge-gateway-01' })
  id: string;

  @ApiProperty({ example: 'edge-gateway-01' })
  hostname: string;

  @ApiProperty({ example: 'linux' })
  os: string;

  @ApiProperty({ example: 'Debian GNU/Linux 13 (trixie)', nullable: true, type: String })
  osVersion: string | null;

  @ApiProperty({ example: 'x86_64' })
  arch: string;

  @ApiProperty({ example: '0.1.0' })
  agentVersion: string;

  @ApiProperty({ example: 821, nullable: true, type: Number })
  uptimeSecs: number | null;

  @ApiProperty()
  lastSeenAt: Date;

  @ApiProperty({ description: 'A heartbeat arrived recently' })
  online: boolean;
}
