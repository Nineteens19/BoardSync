import 'dotenv/config';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { loadEnv } from './config/env.js';
import { createDbPool } from './db/pool.js';
import { auditLogs, userSessions, users } from './db/schema.js';
import { hashPassword } from './modules/auth/crypto.js';
import { validatePasswordStrength } from './modules/auth/password-policy.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const resetMfa = args.includes('--reset-mfa');
  const positional = args.filter((a) => !a.startsWith('--'));
  const [emailArg, newPassword] = positional;

  if (!emailArg || !newPassword) {
    console.error(
      'Usage: node apps/api/dist/reset-admin-password.js <email> <newPassword> [--reset-mfa]',
    );
    process.exit(1);
  }

  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    console.error(`Invalid password: ${strength.reason}`);
    process.exit(1);
  }

  const env = loadEnv();
  const { db, pool } = createDbPool(env);

  try {
    const normalizedEmail = emailArg.trim().toLowerCase();
    const [user] = await db
      .select({ id: users.id, email: users.email, displayName: users.displayName })
      .from(users)
      .where(and(sql`LOWER(${users.email}) = ${normalizedEmail}`, isNull(users.deletedAt)))
      .limit(1);

    if (!user) {
      console.error(`User not found: ${normalizedEmail}`);
      process.exit(1);
    }

    const passwordHash = await hashPassword(newPassword);
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          passwordHash,
          isActive: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
          ...(resetMfa
            ? {
                mfaEnabled: false,
                mfaSecretEncrypted: null,
                mfaRecoveryHashes: null,
              }
            : {}),
          updatedAt: now,
        })
        .where(eq(users.id, user.id));

      await tx
        .update(userSessions)
        .set({ revokedAt: now })
        .where(and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt)));

      await tx.insert(auditLogs).values({
        actorId: user.id,
        eventCategory: 'SECURITY',
        action: 'CLI_EMERGENCY_PASSWORD_RESET',
        resourceType: 'user',
        resourceId: user.id,
        correlationId: `cli-${Date.now()}`,
        ipAddress: '127.0.0.1',
        afterState: { email: user.email, resetMfa },
        severity: 'ALERT',
      });
    });

    console.log(
      `[BoardSync Recovery] Password reset successfully for ${user.displayName} (${user.email})${
        resetMfa ? ' — MFA has been reset for re-enrollment on next login.' : '.'
      }`,
    );
  } finally {
    await pool.end();
  }
}

void main().catch((err) => {
  console.error('[BoardSync Recovery] Error:', err);
  process.exit(1);
});
