import { Module } from '@nestjs/common';
import { EventsController } from './events.controller';
import { RoomEventsConsumer } from './room-events.consumer';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  controllers: [RoomsController, EventsController],
  providers: [RoomsService, RoomEventsConsumer],
  exports: [RoomsService],
})
export class RoomsModule {}
