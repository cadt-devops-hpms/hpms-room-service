import { RoomStatus } from '@prisma/client';
import { ALLOWED, canTransition, targetStatusFor } from '../../src/rooms/room-state';

const ALL = Object.values(RoomStatus);
const allowedPairs: [RoomStatus, RoomStatus][] = [
  ['AVAILABLE_CLEAN', 'OCCUPIED'],
  ['AVAILABLE_CLEAN', 'OUT_OF_SERVICE'],
  ['OCCUPIED', 'DIRTY'],
  ['DIRTY', 'AVAILABLE_CLEAN'],
  ['DIRTY', 'OUT_OF_SERVICE'],
  ['OUT_OF_SERVICE', 'DIRTY'],
];
const isAllowed = (from: RoomStatus, to: RoomStatus) =>
  allowedPairs.some(([f, t]) => f === from && t === to);

describe('room state machine', () => {
  const everyPair = ALL.flatMap((from) => ALL.map((to) => [from, to, isAllowed(from, to)] as const));

  it.each(everyPair)('%s -> %s allowed: %s', (from, to, ok) => {
    expect(canTransition(from, to)).toBe(ok);
  });

  it('has an entry for every status and no self-transitions', () => {
    for (const s of ALL) {
      expect(ALLOWED[s]).toBeDefined();
      expect(ALLOWED[s]).not.toContain(s);
    }
  });
});

describe('targetStatusFor', () => {
  it.each([
    ['reservation.checked_in', {}, 'OCCUPIED'],
    ['reservation.checked_out', {}, 'DIRTY'],
    ['cleaning.task.completed', {}, 'AVAILABLE_CLEAN'],
    ['maintenance.task.created', { blocksOccupancy: true }, 'OUT_OF_SERVICE'],
    ['maintenance.task.created', { blocksOccupancy: false }, undefined],
    ['maintenance.task.created', {}, undefined],
    ['maintenance.task.resolved', {}, 'DIRTY'],
    ['reservation.cancelled', {}, undefined],
    ['something.else', {}, undefined],
  ])('%s %j -> %s', (eventType, payload, expected) => {
    expect(targetStatusFor({ eventType, payload })).toBe(expected);
  });
});
