import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  CreateRoomDto,
  HistoryQuery,
  ListRoomsQuery,
  RoomHistoryEntry,
  RoomResponse,
  UpdateRoomStatusDto,
} from './dto/room.dto';
import { RoomsService } from './rooms.service';

const uuid = new ParseUUIDPipe();

@ApiTags('rooms')
@ApiBadRequestResponse({ description: 'Validation failed' })
@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Post()
  @ApiCreatedResponse({ type: RoomResponse })
  @ApiConflictResponse({ description: 'Room number already exists' })
  @ApiUnprocessableEntityResponse({ description: 'Room type does not exist' })
  create(@Body() dto: CreateRoomDto): Promise<RoomResponse> {
    return this.rooms.create(dto);
  }

  @Get()
  @ApiOkResponse({ type: [RoomResponse], description: 'Ordered by floor, then room number' })
  list(@Query() query: ListRoomsQuery): Promise<RoomResponse[]> {
    return this.rooms.list(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: RoomResponse })
  @ApiNotFoundResponse({ description: 'Room not found' })
  findOne(@Param('id', uuid) id: string): Promise<RoomResponse> {
    return this.rooms.findOne(id);
  }

  @Patch(':id/status')
  @ApiOkResponse({ type: RoomResponse })
  @ApiNotFoundResponse({ description: 'Room not found' })
  @ApiConflictResponse({ description: 'Transition not allowed by the state machine' })
  changeStatus(@Param('id', uuid) id: string, @Body() dto: UpdateRoomStatusDto): Promise<RoomResponse> {
    return this.rooms.changeStatus(id, dto);
  }

  @Get(':id/history')
  @ApiOkResponse({ type: [RoomHistoryEntry], description: 'Newest first' })
  @ApiNotFoundResponse({ description: 'Room not found' })
  history(@Param('id', uuid) id: string, @Query() query: HistoryQuery): Promise<RoomHistoryEntry[]> {
    return this.rooms.history(id, query.limit);
  }
}
