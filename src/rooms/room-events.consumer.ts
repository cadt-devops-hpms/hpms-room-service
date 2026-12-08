import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { DomainEvent } from '../common/events/contracts';
import { targetStatusFor } from './room-state';
import { RoomsService } from './rooms.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RoomEventPayload = { roomId?: unknown; blocksOccupancy?: unknown };

/** One handler for every room-related event (POST /events), dispatching on eventType. */
@Injectable()
export class RoomEventsConsumer {
  constructor(
    private readonly rooms: RoomsService,
    @InjectPinoLogger(RoomEventsConsumer.name) private readonly logger: PinoLogger,
  ) {}

  async onEvent(evt: DomainEvent<RoomEventPayload>): Promise<void> {
    const ctx = { correlationId: evt?.correlationId, eventId: evt?.eventId, eventType: evt?.eventType };

    const to = targetStatusFor(evt);
    if (!to) {
      this.logger.info(ctx, 'Room event needs no status change');
      return;
    }
    const roomId = evt.payload?.roomId;
    if (typeof evt.eventId !== 'string' || !UUID.test(evt.eventId) || typeof roomId !== 'string' || !UUID.test(roomId)) {
      // A retry can't fix a malformed event: answer 200 and leave a trace.
      this.logger.warn(ctx, 'Malformed room event ignored');
      return;
    }
    const occurredAt = evt.occurredAt ? new Date(evt.occurredAt) : undefined;

    try {
      const result = await this.rooms.applyTransition(roomId, to, {
        by: evt.producer ?? 'unknown',
        reason: evt.eventType,
        eventId: evt.eventId,
        occurredAt: occurredAt && !Number.isNaN(occurredAt.getTime()) ? occurredAt : undefined,
      });
      const log = { ...ctx, roomId, to, result: result.outcome, from: result.from };
      if (result.outcome === 'rejected') this.logger.warn(log, 'Transition rejected');
      else this.logger.info(log, 'Room event handled');
    } catch (err) {
      if (err instanceof NotFoundException) {
        this.logger.warn({ ...ctx, roomId }, 'Room event for unknown room ignored');
        return;
      }
      throw err; // DB trouble: POST /events answers 500 and the sender retries
    }
  }
}
