import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CreateRoomTypeDto, RoomTypeResponse } from './dto/room-type.dto';
import { RoomTypesService } from './room-types.service';

@ApiTags('room-types')
@ApiBadRequestResponse({ description: 'Validation failed' })
@Controller('room-types')
export class RoomTypesController {
  constructor(private readonly roomTypes: RoomTypesService) {}

  @Post()
  @ApiCreatedResponse({ type: RoomTypeResponse })
  @ApiConflictResponse({ description: 'Code already exists' })
  create(@Body() dto: CreateRoomTypeDto): Promise<RoomTypeResponse> {
    return this.roomTypes.create(dto);
  }

  @Get()
  @ApiOkResponse({ type: [RoomTypeResponse] })
  list(): Promise<RoomTypeResponse[]> {
    return this.roomTypes.list();
  }

  @Get(':id')
  @ApiOkResponse({ type: RoomTypeResponse })
  @ApiNotFoundResponse({ description: 'Room type not found' })
  findOne(@Param('id', new ParseUUIDPipe()) id: string): Promise<RoomTypeResponse> {
    return this.roomTypes.findOne(id);
  }
}
