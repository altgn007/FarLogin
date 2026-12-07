import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Device IDs become NATS subject tokens, so only safe characters are allowed. */
export const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export class CreateEnrollmentDto {
  @ApiProperty({ example: 'edge-gateway-03', pattern: DEVICE_ID_PATTERN.source })
  @IsString()
  @Matches(DEVICE_ID_PATTERN, {
    message: 'deviceId may only contain letters, digits, "-" and "_" (max 64)',
  })
  deviceId: string;
}

export class EnrollmentDto {
  @ApiProperty({ example: 'edge-gateway-03' })
  deviceId: string;

  @ApiProperty({ description: 'One-time enrollment token. Shown only once.' })
  token: string;

  @ApiProperty()
  expiresAt: Date;

  @ApiProperty({ example: 'tls://nats.example.com:4222' })
  natsUrl: string;

  @ApiProperty({ example: 'https://farlogin.example.com:8443' })
  enrollUrl: string;
}

export class EnrollDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  token: string;

  @ApiProperty({ example: 'edge-gateway-03' })
  @IsString()
  @Matches(DEVICE_ID_PATTERN)
  deviceId: string;

  @ApiProperty({ description: "The device's NATS user public key (starts with U)" })
  @IsString()
  @MaxLength(128)
  publicKey: string;
}

export class EnrolledDto {
  @ApiProperty({ example: 'edge-gateway-03' })
  deviceId: string;

  @ApiProperty({ description: 'NATS user JWT, valid only with the device private key' })
  jwt: string;

  @ApiProperty({ example: 'tls://nats.example.com:4222' })
  natsUrl: string;
}
