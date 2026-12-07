import { Prisma } from '@prisma/client';

export function isPrismaError(err: unknown, code: string): err is Prisma.PrismaClientKnownRequestError {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === code;
}

export const UNIQUE_VIOLATION = 'P2002';
export const RECORD_NOT_FOUND = 'P2025';
