import { PrismaClient } from '@prisma/client';
import { auditLogExtension, extractTraceId, traceStorage } from './middleware/audit-log.js';
import { softDeleteExtension } from './middleware/soft-delete.js';

// DATABASE_URL is read from the schema's env() by default.
const basePrisma = new PrismaClient();

const replicaUrl = process.env.DATABASE_REPLICA_URL ?? process.env.DATABASE_URL;
const basePrismaReadonly = replicaUrl
  ? new PrismaClient({ datasources: { db: { url: replicaUrl } } })
  : new PrismaClient();

// Important: Extensions should be applied to the client instance
export const prisma = basePrisma.$extends(softDeleteExtension).$extends(auditLogExtension);

export const prismaReadonly = basePrismaReadonly
  .$extends(softDeleteExtension)
  .$extends(auditLogExtension);

export { traceStorage, extractTraceId };
export * from './helpers/paginate.js';
export * from './helpers/with-transaction.js';
// We export the types from @prisma/client
export * from '@prisma/client';
