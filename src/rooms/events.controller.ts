import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { DomainEvent } from '../common/events/contracts';
import { RoomEventsConsumer, type RoomEventPayload } from './room-events.consumer';
import { ROOM_EVENT_KEYS } from './room-state';
import { receiveEvent, type EventHandler, type ReceiveResult } from '../common/events/event-receiver';

/**
 * Other services POST their domain events here (reservation-service and cleaning-service).
 * Not public under Docker Compose (Caddy has no /events route); on Render it needs X-Api-Key.
 */
@ApiExcludeController()
@Controller('events')
export class EventsController {
  private readonly handlers: Record<string, EventHandler>;

  constructor(rooms: RoomEventsConsumer) {
    const handle: EventHandler = (evt) => rooms.onEvent(evt as DomainEvent<RoomEventPayload>);
    this.handlers = Object.fromEntries(ROOM_EVENT_KEYS.map((key) => [key, handle]));
  }

  @Post()
  @HttpCode(200)
  receive(@Body() body: unknown): Promise<ReceiveResult> {
    return receiveEvent(body, this.handlers);
  }
}
