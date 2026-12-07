import { RoomStatus } from '@prisma/client';
import { RoutingKeys, type DomainEvent } from '../common/events/contracts';

/** Guide §5.2. The only transitions a room may make, whoever asks for them. */
export const ALLOWED: Readonly<Record<RoomStatus, readonly RoomStatus[]>> = {
  AVAILABLE_CLEAN: [RoomStatus.OCCUPIED, RoomStatus.OUT_OF_SERVICE],
  OCCUPIED: [RoomStatus.DIRTY],
  DIRTY: [RoomStatus.AVAILABLE_CLEAN, RoomStatus.OUT_OF_SERVICE],
  OUT_OF_SERVICE: [RoomStatus.DIRTY],
};

export function canTransition(from: RoomStatus, to: RoomStatus): boolean {
  return ALLOWED[from].includes(to);
}

/** The 5 routing keys bound to room-service.q (guide §5.4). */
export const ROOM_EVENT_KEYS = [
  RoutingKeys.RESERVATION_CHECKED_IN,
  RoutingKeys.RESERVATION_CHECKED_OUT,
  RoutingKeys.CLEANING_TASK_COMPLETED,
  RoutingKeys.MAINTENANCE_TASK_CREATED,
  RoutingKeys.MAINTENANCE_TASK_RESOLVED,
];

/** Which status an event asks for, or undefined if it asks for nothing. */
export function targetStatusFor(
  evt: Pick<DomainEvent<{ blocksOccupancy?: unknown }>, 'eventType' | 'payload'>,
): RoomStatus | undefined {
  switch (evt.eventType) {
    case RoutingKeys.RESERVATION_CHECKED_IN:
      return RoomStatus.OCCUPIED;
    case RoutingKeys.RESERVATION_CHECKED_OUT:
      return RoomStatus.DIRTY;
    case RoutingKeys.CLEANING_TASK_COMPLETED:
      return RoomStatus.AVAILABLE_CLEAN;
    case RoutingKeys.MAINTENANCE_TASK_CREATED:
      return evt.payload?.blocksOccupancy === true ? RoomStatus.OUT_OF_SERVICE : undefined;
    case RoutingKeys.MAINTENANCE_TASK_RESOLVED:
      return RoomStatus.DIRTY; // a repaired room still needs cleaning
    default:
      return undefined;
  }
}
