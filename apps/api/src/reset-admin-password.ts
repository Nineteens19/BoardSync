import { and, eq, isNull, sql } from 'drizzle-orm';
import { loadEnv } from './config/env.js';
import { createDbPool } from './db/pool.js';
import { auditLogs, userSessions, users } from './db/schema.js';
import { hashPassword } from './modules/auth/crypto.js';
import { validatePasswordStrength } from './modules/auth/password-policy.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const resetMfa = args.includes('--reset-mfa');
  const unlockOnly = args.includes('--unlock-only');
  const positional = args.filter((a) => !a.startsWith('--'));
  const [emailArg, newPassword] = positional;

  if (!emailArg || (!unlockOnly && !newPassword)) {
    console.error(
      'Usage:\n' +
        '  node apps/api/dist/reset-admin-password.js <email> <newPassword> [--reset-mfa]\n' +
        '  node apps/api/dist/reset-admin-password.js <email> --unlock-only',
    );
    process.exit(1);
  }

  if (!unlockOnly && newPassword) {
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      console.error(`Invalid password: ${strength.reason}`);
      process.exit(1);
    }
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

    const passwordHash = !unlockOnly && newPassword ? await hashPassword(newPassword) : null;
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          ...(passwordHash ? { passwordHash } : {}),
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

      if (!unlockOnly) {
        await tx
          .update(userSessions)
          .set({ revokedAt: now })
          .where(and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt)));
      }

      await tx.insert(auditLogs).values({
        actorId: user.id,
        eventCategory: 'SECURITY',
        action: unlockOnly ? 'CLI_ACCOUNT_UNLOCKED' : 'CLI_EMERGENCY_PASSWORD_RESET',
        resourceType: 'user',
        resourceId: user.id,
        correlationId: `cli-${Date.now()}`,
        ipAddress: '127.0.0.1',
        afterState: { email: user.email, unlockOnly, resetMfa },
        severity: 'ALERT',
      });
    });

    console.log(
      unlockOnly
        ? `[BoardSync Recovery] Account unlocked successfully for ${user.displayName} (${user.email}).`
        : `[BoardSync Recovery] Password reset & unlocked successfully for ${user.displayName} (${user.email})${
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
