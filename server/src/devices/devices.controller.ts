import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { DeviceDto } from './device.dto.js';
import { DevicesService } from './devices.service.js';

@ApiTags('devices')
@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  @ApiOkResponse({ type: [DeviceDto] })
  list(): Promise<DeviceDto[]> {
    return this.devices.list();
  }

  @Get(':id')
  @ApiOkResponse({ type: DeviceDto })
  @ApiNotFoundResponse()
  async find(@Param('id') id: string): Promise<DeviceDto> {
    const device = await this.devices.find(id);
    if (!device) throw new NotFoundException(`Device ${id} not found`);
    return device;
  }
}
