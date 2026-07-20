import pino from 'pino';

export type Logger = pino.Logger;

export const logger: Logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: process.env.SERVICE_NAME ?? 'fundos' },
});

/**
 * Child logger scoped to a service/module name.
 */
export function createLogger(name: string): Logger {
  return logger.child({ name });
}
