import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DomainEvent } from '../../src/common/events/contracts';
import { createTestApp, resetDb, type TestContext } from './app';

describe('Room event consumer (integration)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.prisma));
  afterAll(() => ctx.app.close());

  async function makeRoom(status: 'AVAILABLE_CLEAN' | 'OCCUPIED' | 'DIRTY' | 'OUT_OF_SERVICE' = 'AVAILABLE_CLEAN') {
    const type = await ctx.prisma.roomType.create({
      data: { code: `T${Math.floor(Math.random() * 1e6)}`, name: 'Standard', baseRatePerNight: 45, maxOccupancy: 2 },
    });
    return ctx.prisma.room.create({ data: { roomNumber: '102', floor: 1, roomTypeId: type.id, status } });
  }

  let clock = Date.parse('2026-12-01T10:00:00Z');
  function event(
    eventType: string,
    roomId: string,
    extra: Record<string, unknown> = {},
    occurredAt = new Date((clock += 1000)).toISOString(),
  ): DomainEvent<Record<string, unknown>> {
    return {
      eventId: randomUUID(),
      eventType,
      correlationId: randomUUID(),
      occurredAt,
      producer: eventType.startsWith('reservation') ? 'reservation-service' : 'cleaning-service',
      version: 1,
      payload: { roomId, ...extra },
    };
  }

  const statusOf = async (id: string) => (await ctx.prisma.room.findUniqueOrThrow({ where: { id } })).status;
  const historyCount = (roomId: string) => ctx.prisma.roomStatusHistory.count({ where: { roomId } });

  it('a full stay: checked_in -> checked_out -> cleaning completed', async () => {
    const room = await makeRoom();
    await ctx.consumer.onEvent(event('reservation.checked_in', room.id));
    expect(await statusOf(room.id)).toBe('OCCUPIED');
    await ctx.consumer.onEvent(event('reservation.checked_out', room.id));
    expect(await statusOf(room.id)).toBe('DIRTY');
    await ctx.consumer.onEvent(event('cleaning.task.completed', room.id));
    expect(await statusOf(room.id)).toBe('AVAILABLE_CLEAN');

    const history = await ctx.prisma.roomStatusHistory.findMany({
      where: { roomId: room.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(history.map((h) => [h.changedByService, h.reason])).toEqual([
      ['reservation-service', 'reservation.checked_in'],
      ['reservation-service', 'reservation.checked_out'],
      ['cleaning-service', 'cleaning.task.completed'],
    ]);
  });

  it('the same eventId twice gives one history row', async () => {
    const room = await makeRoom('OCCUPIED');
    const evt = event('reservation.checked_out', room.id);
    await ctx.consumer.onEvent(evt);
    await ctx.consumer.onEvent(evt);
    expect(await historyCount(room.id)).toBe(1);
    expect(await ctx.prisma.processedEvent.count()).toBe(1);
  });

  it('concurrent duplicates still give one history row', async () => {
    const room = await makeRoom('OCCUPIED');
    const evt = event('reservation.checked_out', room.id);
    await Promise.all(Array.from({ length: 5 }, () => ctx.consumer.onEvent(evt)));
    expect(await historyCount(room.id)).toBe(1);
    expect(await statusOf(room.id)).toBe('DIRTY');
  });

  it('an event older than the last applied one is ignored (no clean room turned DIRTY)', async () => {
    const room = await makeRoom('OCCUPIED');
    const checkedOut = event('reservation.checked_out', room.id, {}, '2026-12-02T10:00:00.000Z');
    const cleaned = event('cleaning.task.completed', room.id, {}, '2026-12-02T11:00:00.000Z');
    await ctx.consumer.onEvent(checkedOut);
    await ctx.consumer.onEvent(cleaned);
    // A different event that happened before the cleaning, arriving late:
    await ctx.consumer.onEvent(event('maintenance.task.resolved', room.id, {}, '2026-12-02T10:30:00.000Z'));
    expect(await statusOf(room.id)).toBe('AVAILABLE_CLEAN');
    expect(await historyCount(room.id)).toBe(2);
  });

  it('maintenance: blocks a clean room, ignored on an occupied one, resolved -> DIRTY', async () => {
    const clean = await makeRoom('AVAILABLE_CLEAN');
    await ctx.consumer.onEvent(event('maintenance.task.created', clean.id, { blocksOccupancy: true }));
    expect(await statusOf(clean.id)).toBe('OUT_OF_SERVICE');
    await ctx.consumer.onEvent(event('maintenance.task.resolved', clean.id));
    expect(await statusOf(clean.id)).toBe('DIRTY');

    await resetDb(ctx.prisma);
    const occupied = await makeRoom('OCCUPIED');
    await ctx.consumer.onEvent(event('maintenance.task.created', occupied.id, { blocksOccupancy: true }));
    expect(await statusOf(occupied.id)).toBe('OCCUPIED'); // the guest stays
    expect(await historyCount(occupied.id)).toBe(0);

    await ctx.consumer.onEvent(event('maintenance.task.created', occupied.id, { blocksOccupancy: false }));
    expect(await statusOf(occupied.id)).toBe('OCCUPIED');
  });

  it('an event for an unknown room is acked without side effects', async () => {
    await expect(ctx.consumer.onEvent(event('reservation.checked_out', randomUUID()))).resolves.toBeUndefined();
    expect(await ctx.prisma.processedEvent.count()).toBe(0);
  });

  it('POST /events (how other services deliver events) reaches the same handler', async () => {
    const http = ctx.app.getHttpServer() as App;
    const room = await makeRoom();
    const evt = event('reservation.checked_in', room.id);
    const res = await request(http).post('/events').send(evt).expect(200);
    expect(res.body).toEqual({ eventId: evt.eventId, eventType: 'reservation.checked_in', handled: true });
    expect(await statusOf(room.id)).toBe('OCCUPIED');

    const other = await request(http).post('/events').send(event('reservation.confirmed', room.id)).expect(200);
    expect(other.body).toMatchObject({ handled: false });
    await request(http).post('/events').send({ hello: 'world' }).expect(400);
  });
});
