import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_VERSION: z.string().min(1).default('0.1.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  DATABASE_MIGRATOR_URL: z.string().optional(),
  PG_SSL_MODE: z.enum(['disable', 'require', 'verify-full']).default('disable'),
  PG_SSL_CA_PATH: z.string().optional(),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(100).default(20),
  PG_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
  PG_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(3000),
  SESSION_SECRET: z.string().min(32),
  MFA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'Expected 64-char hex AES-256 key'),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((s) =>
      s
        .split(',')
        .map((v) => v.trim())
        .filter((v) => v.length > 0 && v !== '*'),
    ),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  ALERT_WEBHOOK_URL: z.string().url().optional().or(z.literal('')),
  GOOGLE_OAUTH_CLIENT_ID: z.string().trim().optional().default(''),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().trim().optional().default(''),
  GOOGLE_OAUTH_REDIRECT_URI: z.string().trim().url().optional().or(z.literal('')).default(''),
  APP_PUBLIC_BASE_URL: z.string().trim().url().default('http://localhost:8080'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function isGoogleOAuthConfigured(env: AppEnv): boolean {
  return Boolean(
    env.GOOGLE_OAUTH_CLIENT_ID &&
      env.GOOGLE_OAUTH_CLIENT_SECRET &&
      env.GOOGLE_OAUTH_REDIRECT_URI,
  );
}

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.PG_SSL_MODE === 'disable') {
    throw new Error('SECURITY-01 violation: PG_SSL_MODE cannot be "disable" in production.');
  }
  return parsed.data;
}
