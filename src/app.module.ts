import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { EventsModule } from './common/events/events.module';
import { HealthModule } from './common/health/health.module';
import { loggerConfig } from './common/logging/logger.config';
import { MetricsModule } from './common/metrics/metrics';
import { PrismaModule } from './common/prisma/prisma.module';
import { RoomTypesModule } from './room-types/room-types.module';
import { SERVICE } from './rooms/room-events.consumer';
import { RoomsModule } from './rooms/rooms.module';

@Module({
  imports: [
    LoggerModule.forRoot(loggerConfig()),
    PrismaModule,
    HealthModule,
    MetricsModule,
    EventsModule.forRoot(SERVICE),
    RoomTypesModule,
    RoomsModule,
  ],
})
export class AppModule {}
