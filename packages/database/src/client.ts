import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  mnaleshPrisma: PrismaClient | undefined;
};

/**
 * Shared Prisma client. A single instance is reused across hot reloads in development
 * so that the connection pool is not exhausted.
 */
export const db =
  globalForPrisma.mnaleshPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.mnaleshPrisma = db;
}
