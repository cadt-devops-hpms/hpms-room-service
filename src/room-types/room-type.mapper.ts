import type { Prisma, RoomType } from '@prisma/client';
import type { RoomTypeResponse } from './dto/room-type.dto';

export function amenitiesOf(value: Prisma.JsonValue): string[] {
  return Array.isArray(value) ? value.filter((a): a is string => typeof a === 'string') : [];
}

export function toRoomTypeResponse(rt: RoomType): RoomTypeResponse {
  return {
    id: rt.id,
    code: rt.code,
    name: rt.name,
    baseRatePerNight: rt.baseRatePerNight.toFixed(2),
    maxOccupancy: rt.maxOccupancy,
    amenities: amenitiesOf(rt.amenities),
  };
}
