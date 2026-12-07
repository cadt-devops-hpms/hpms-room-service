import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PrismaService } from '../../src/common/prisma/prisma.service';
import { RoomsService } from '../../src/rooms/rooms.service';
import { fakeLogger, prismaError } from './helpers';

const ROOM_ID = '20000000-0000-4000-8000-000000000101';
const EVENT_ID = '0b6f1c2e-1111-4a5b-9c3d-000000000001';

function makePrisma(room: Record<string, unknown> | null) {
  const tx = {
    processedEvent: { create: jest.fn().mockResolvedValue({}) },
    $queryRaw: jest.fn().mockResolvedValue(room ? [{ id: ROOM_ID }] : []),
    room: {
      findUniqueOrThrow: jest.fn().mockResolvedValue(room),
      update: jest.fn().mockResolvedValue(room),
    },
    roomStatusHistory: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    roomType: { count: jest.fn() },
    room: { create: jest.fn(), findUnique: jest.fn(), count: jest.fn() },
  };
  return { tx, prisma, service: new RoomsService(prisma as unknown as PrismaService, fakeLogger()) };
}

const room = (status: string, lastEventAt: Date | null = null) => ({
  id: ROOM_ID,
  roomNumber: '101',
  status,
  lastEventAt,
});

describe('RoomsService.applyTransition', () => {
  it('applies an allowed transition and writes history', async () => {
    const { tx, service } = makePrisma(room('AVAILABLE_CLEAN'));
    const at = new Date('2026-12-01T10:00:00Z');
    const res = await service.applyTransition(ROOM_ID, 'OCCUPIED', {
      by: 'reservation-service',
      reason: 'reservation.checked_in',
      eventId: EVENT_ID,
      occurredAt: at,
    });
    expect(res).toEqual({ outcome: 'applied', from: 'AVAILABLE_CLEAN', to: 'OCCUPIED', roomNumber: '101' });
    expect(tx.room.update).toHaveBeenCalledWith({
      where: { id: ROOM_ID },
      data: { status: 'OCCUPIED', lastEventAt: at },
    });
    expect(tx.roomStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        previousStatus: 'AVAILABLE_CLEAN',
        newStatus: 'OCCUPIED',
        changedByService: 'reservation-service',
        eventId: EVENT_ID,
      }),
    });
  });

  it('rejects a forbidden transition without writing anything', async () => {
    const { tx, service } = makePrisma(room('OCCUPIED'));
    const res = await service.applyTransition(ROOM_ID, 'AVAILABLE_CLEAN', { by: 'manual', reason: 'x' });
    expect(res.outcome).toBe('rejected');
    expect(tx.room.update).not.toHaveBeenCalled();
    expect(tx.roomStatusHistory.create).not.toHaveBeenCalled();
  });

  it('ignores an event older than the last one applied', async () => {
    const { tx, service } = makePrisma(room('DIRTY', new Date('2026-12-01T12:00:00Z')));
    const res = await service.applyTransition(ROOM_ID, 'AVAILABLE_CLEAN', {
      by: 'cleaning-service',
      reason: 'cleaning.task.completed',
      eventId: EVENT_ID,
      occurredAt: new Date('2026-12-01T11:59:59Z'),
    });
    expect(res.outcome).toBe('stale');
    expect(tx.room.update).not.toHaveBeenCalled();
  });

  it("returns 'duplicate' when the eventId was already processed", async () => {
    const { tx, service } = makePrisma(room('OCCUPIED'));
    tx.processedEvent.create.mockRejectedValue(prismaError('P2002'));
    const res = await service.applyTransition(ROOM_ID, 'DIRTY', {
      by: 'reservation-service',
      reason: 'reservation.checked_out',
      eventId: EVENT_ID,
    });
    expect(res).toEqual({ outcome: 'duplicate', to: 'DIRTY' });
    expect(tx.room.update).not.toHaveBeenCalled();
  });

  it('manual changes record no eventId and do not touch lastEventAt', async () => {
    const { tx, service } = makePrisma(room('DIRTY'));
    await service.applyTransition(ROOM_ID, 'OUT_OF_SERVICE', { by: 'manual', reason: 'Leak' });
    expect(tx.processedEvent.create).not.toHaveBeenCalled();
    expect(tx.room.update).toHaveBeenCalledWith({ where: { id: ROOM_ID }, data: { status: 'OUT_OF_SERVICE' } });
  });

  it('throws 404 for an unknown room', async () => {
    const { service } = makePrisma(null);
    await expect(
      service.applyTransition(ROOM_ID, 'DIRTY', { by: 'manual', reason: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('RoomsService.changeStatus', () => {
  it('turns a rejected transition into 409 with a readable message', async () => {
    const { service } = makePrisma(room('OCCUPIED'));
    const err = await service
      .changeStatus(ROOM_ID, { status: 'AVAILABLE_CLEAN', reason: 'test' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect((err as Error).message).toBe('Cannot move room 101 from OCCUPIED to AVAILABLE_CLEAN');
  });
});

describe('RoomsService.create', () => {
  it('422 when the room type does not exist', async () => {
    const { prisma, service } = makePrisma(null);
    prisma.roomType.count.mockResolvedValue(0);
    await expect(
      service.create({ roomNumber: '101', floor: 1, roomTypeId: ROOM_ID }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(prisma.room.create).not.toHaveBeenCalled();
  });

  it('409 when the room number is taken', async () => {
    const { prisma, service } = makePrisma(null);
    prisma.roomType.count.mockResolvedValue(1);
    prisma.room.create.mockRejectedValue(prismaError('P2002'));
    await expect(
      service.create({ roomNumber: '101', floor: 1, roomTypeId: ROOM_ID }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
