// Copied from hpms-infra/contracts (guide §8.1, §8.2). Keep identical in every service.

export interface DomainEvent<T> {
  eventId: string; // UUID v4, the consumer dedupe key
  eventType: string; // = routing key, e.g. 'reservation.checked_out'
  correlationId: string; // x-request-id of the HTTP request that caused it
  occurredAt: string; // ISO 8601 UTC; room-service uses it to drop stale events
  producer: string; // e.g. 'reservation-service'
  version: 1; // bump on a breaking payload change
  payload: T;
}

export const RoutingKeys = {
  RESERVATION_CONFIRMED: 'reservation.confirmed',
  RESERVATION_CHECKED_IN: 'reservation.checked_in',
  RESERVATION_CHECKED_OUT: 'reservation.checked_out',
  RESERVATION_CANCELLED: 'reservation.cancelled',
  CLEANING_TASK_COMPLETED: 'cleaning.task.completed',
  MAINTENANCE_TASK_CREATED: 'maintenance.task.created',
  MAINTENANCE_TASK_RESOLVED: 'maintenance.task.resolved',
} as const;
export type RoutingKey = (typeof RoutingKeys)[keyof typeof RoutingKeys];

export interface ReservationConfirmed {
  reservationId: string;
  roomId: string;
  guestId: string;
}

export interface ReservationCheckedIn {
  reservationId: string;
  roomId: string;
  guestId: string;
  checkedInAt: string;
}

export interface ReservationCheckedOut {
  reservationId: string;
  roomId: string;
  roomNumber: string;
  guestId: string;
  nightsCount: number;
  totalAmount: number;
  checkedOutAt: string;
}

export interface ReservationCancelled {
  reservationId: string;
  roomId: string;
  cancelledAt: string;
}

export interface CleaningTaskCompleted {
  taskId: string;
  roomId: string;
  reservationId: string | null;
  completedBy: string | null;
  completedAt: string;
}

export interface MaintenanceTaskCreated {
  taskId: string;
  roomId: string;
  blocksOccupancy: boolean;
}

export interface MaintenanceTaskResolved {
  taskId: string;
  roomId: string;
  resolvedAt: string;
}
