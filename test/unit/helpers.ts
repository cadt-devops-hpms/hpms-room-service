import { Prisma } from '@prisma/client';
import type { PinoLogger } from 'nestjs-pino';

export function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(`mock ${code}`, { code, clientVersion: 'test' });
}

export function fakeLogger(): PinoLogger {
  return { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } as unknown as PinoLogger;
}
