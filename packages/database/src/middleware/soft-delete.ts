import { Prisma } from '@prisma/client';

/**
 * Prisma Extension for Soft Delete.
 * - Reads (findMany/findFirst/count/aggregate/groupBy) exclude soft-deleted rows.
 * - findUnique(OrThrow) is post-filtered (can't add non-unique `where`).
 * - delete/deleteMany are rewritten to set `deletedAt` via the root client.
 */
const SOFT_DELETE_MODELS = ['User', 'Campaign', 'Document'];

// biome-ignore lint/suspicious/noExplicitAny: prisma extension args are dynamic
type AnyArgs = any;

export const softDeleteExtension = Prisma.defineExtension((client) =>
  client.$extends({
    name: 'softDelete',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!SOFT_DELETE_MODELS.includes(model)) {
            return query(args);
          }

          // --- Reads that accept a free-form `where`: filter soft-deleted ---
          if (
            operation === 'findMany' ||
            operation === 'findFirst' ||
            operation === 'findFirstOrThrow' ||
            operation === 'count' ||
            operation === 'aggregate' ||
            operation === 'groupBy'
          ) {
            const a = args as AnyArgs;
            a.where = { ...a.where, deletedAt: null };
            return query(args);
          }

          // --- findUnique(OrThrow): post-filter (unique where can't take deletedAt) ---
          if (operation === 'findUnique' || operation === 'findUniqueOrThrow') {
            const result = (await query(args)) as { deletedAt?: Date | null } | null;
            if (result?.deletedAt) {
              if (operation === 'findUniqueOrThrow') {
                throw new Prisma.PrismaClientKnownRequestError(`No ${model} found`, {
                  code: 'P2025',
                  clientVersion: Prisma.prismaVersion.client,
                });
              }
              return null;
            }
            return result;
          }

          // --- Soft delete: rewrite to an update that sets deletedAt ---
          if (operation === 'delete') {
            const a = args as AnyArgs;
            // biome-ignore lint/suspicious/noExplicitAny: dynamic model accessor
            return (client as any)[model].update({ where: a.where, data: { deletedAt: new Date() } });
          }
          if (operation === 'deleteMany') {
            const a = args as AnyArgs;
            // biome-ignore lint/suspicious/noExplicitAny: dynamic model accessor
            return (client as any)[model].updateMany({
              where: a.where,
              data: { deletedAt: new Date() },
            });
          }

          return query(args);
        },
      },
    },
  }),
);
