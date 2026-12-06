import pino from 'pino';
import type { AppEnv } from '../config/env.js';

export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.totpCode',
  '*.mfaSecret',
  '*.mfaSecretEncrypted',
  '*.token',
  '*.tokenHash',
  '*.recoveryCodes',
];

export function createLoggerOptions(env: AppEnv): pino.LoggerOptions {
  return {
    level: env.LOG_LEVEL,
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
    base: {
      service: 'boardsync-api',
      version: env.APP_VERSION,
      env: env.NODE_ENV,
    },
  };
}
