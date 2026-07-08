import { AsyncLocalStorage } from 'node:async_hooks';
import { Prisma } from '@prisma/client';

export const traceStorage = new AsyncLocalStorage<{ traceId: string }>();

/**
 * Extracts traceId from Cloud Trace header.
 */
export function extractTraceId(header: string | undefined | string[]): string | undefined {
  if (!header) return undefined;
  const h = Array.isArray(header) ? header[0] : header;
  if (!h) return undefined;
  return h.split('/')[0];
}

const IMMUTABLE_MODELS = ['AuditLog', 'EscrowTransaction'];
const FORBIDDEN_OPS = ['update', 'updateMany', 'delete', 'deleteMany', 'upsert'];
const CRITICAL_MODELS = ['Investment', 'Campaign', 'ComplianceRecord', 'EscrowTransaction'];
const WRITE_OPS = ['create', 'update', 'upsert', 'createMany', 'updateMany'];

/**
 * Prisma Extension for Audit Logging + Immutability.
 * Function form so we can use the base `client` to persist audit entries
 * (avoids the broken `getExtensionContext(this).$root` pattern and recursion).
 */
export const auditLogExtension = Prisma.defineExtension((client) =>
  client.$extends({
    name: 'auditLog',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          // --- Immutability guard ---
          if (IMMUTABLE_MODELS.includes(model) && FORBIDDEN_OPS.includes(operation)) {
            throw new Error(
              `COMPLIANCE ERROR: ${model} is immutable. UPDATE and DELETE operations are strictly prohibited.`,
            );
          }

          const result = await query(args);

          // --- Audit logging for critical writes ---
          if (CRITICAL_MODELS.includes(model) && WRITE_OPS.includes(operation)) {
            try {
              const traceId = traceStorage.getStore()?.traceId;
              const writeArgs = args as {
                where?: { id?: unknown };
                data?: unknown;
                update?: unknown;
              };
              let entityId = 'N/A';
              if (result && typeof result === 'object' && 'id' in result) {
                entityId = String((result as { id: unknown }).id);
              } else if (writeArgs.where?.id) {
                entityId = String(writeArgs.where.id);
              }

              // Base client → no recursion into this extension's audit path.
              await client.auditLog.create({
                data: {
                  action: operation.toUpperCase(),
                  entity: model,
                  entityId,
                  traceId: traceId ?? null,
                  changes: (writeArgs.data ?? writeArgs.update ?? null) as Prisma.InputJsonValue,
                },
              });
            } catch (auditError) {
              // Never fail the main operation because audit logging failed.
              console.error('FAILED TO WRITE AUDIT LOG:', auditError);
            }
          }

          return result;
        },
      },
    },
  }),
);
