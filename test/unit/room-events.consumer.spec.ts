import { NotFoundException } from '@nestjs/common';
import type { DomainEvent } from '../../src/common/events/contracts';
import { RoomEventsConsumer } from '../../src/rooms/room-events.consumer';
import type { RoomsService } from '../../src/rooms/rooms.service';
import { fakeLogger } from './helpers';

const ROOM_ID = '20000000-0000-4000-8000-000000000101';
const EVENT_ID = '0b6f1c2e-1111-4a5b-9c3d-000000000001';

function event(eventType: string, payload: Record<string, unknown> = {}): DomainEvent<Record<string, unknown>> {
  return {
    eventId: EVENT_ID,
    eventType,
    correlationId: 'corr-1',
    occurredAt: '2026-12-01T10:00:00.000Z',
    producer: 'reservation-service',
    version: 1,
    payload: { roomId: ROOM_ID, ...payload },
  };
}

function setup() {
  const rooms = { applyTransition: jest.fn().mockResolvedValue({ outcome: 'applied', to: 'DIRTY' }) };
  const logger = fakeLogger();
  const consumer = new RoomEventsConsumer(rooms as unknown as RoomsService, logger);
  return { rooms, logger, consumer };
}

describe('RoomEventsConsumer', () => {
  it.each([
    ['reservation.checked_in', {}, 'OCCUPIED'],
    ['reservation.checked_out', {}, 'DIRTY'],
    ['cleaning.task.completed', {}, 'AVAILABLE_CLEAN'],
    ['maintenance.task.created', { blocksOccupancy: true }, 'OUT_OF_SERVICE'],
    ['maintenance.task.resolved', {}, 'DIRTY'],
  ])('%s -> applyTransition(%s)', async (type, payload, to) => {
    const { rooms, consumer } = setup();
    await consumer.onEvent(event(type, payload));
    expect(rooms.applyTransition).toHaveBeenCalledWith(ROOM_ID, to, {
      by: 'reservation-service',
      reason: type,
      eventId: EVENT_ID,
      occurredAt: new Date('2026-12-01T10:00:00.000Z'),
    });
  });

  it('non-blocking maintenance changes nothing', async () => {
    const { rooms, consumer } = setup();
    await consumer.onEvent(event('maintenance.task.created', { blocksOccupancy: false }));
    expect(rooms.applyTransition).not.toHaveBeenCalled();
  });

  it('acks malformed events (bad roomId) without touching the DB', async () => {
    const { rooms, logger, consumer } = setup();
    await expect(consumer.onEvent(event('reservation.checked_out', { roomId: 'nope' }))).resolves.toBeUndefined();
    expect(rooms.applyTransition).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });

  it('logs a rejected transition as a warning and acks', async () => {
    const { rooms, logger, consumer } = setup();
    rooms.applyTransition.mockResolvedValue({ outcome: 'rejected', to: 'OUT_OF_SERVICE', from: 'OCCUPIED' });
    await expect(
      consumer.onEvent(event('maintenance.task.created', { blocksOccupancy: true })),
    ).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ result: 'rejected', correlationId: 'corr-1' }),
      'Transition rejected',
    );
  });

  it('acks an event for an unknown room', async () => {
    const { rooms, consumer } = setup();
    rooms.applyTransition.mockRejectedValue(new NotFoundException());
    await expect(consumer.onEvent(event('reservation.checked_out'))).resolves.toBeUndefined();
  });

  it('rethrows errors a retry could fix', async () => {
    const { rooms, consumer } = setup();
    rooms.applyTransition.mockRejectedValue(new Error('db down'));
    await expect(consumer.onEvent(event('reservation.checked_out'))).rejects.toThrow('db down');
  });
});
