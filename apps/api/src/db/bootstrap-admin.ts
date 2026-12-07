import { DEFAULT_ORGANIZATION_ID } from '@boardsync/shared';
import crypto from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { loadEnv } from '../config/env.js';
import { createDbPool } from '../db/pool.js';
import {
  auditLogs,
  organizationMembers,
  organizations,
  roles,
  userGlobalRoles,
  users,
} from '../db/schema.js';
import { hashPassword } from '../modules/auth/crypto.js';
import { validatePasswordStrength } from '../modules/auth/password-policy.js';

/**
 * Idempotent CLI Admin Bootstrap (SECURITY-09 & SECURITY-12).
 * Reads temporary BOOTSTRAP_ADMIN_EMAIL & BOOTSTRAP_ADMIN_PASSWORD env vars once;
 * enforces MFA enrollment on first Admin login.
 */
async function bootstrapAdmin(): Promise<void> {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const displayName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'System Admin';

  if (!email || !password) {
    throw new Error(
      'BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD environment variables are required.',
    );
  }

  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    throw new Error(`Invalid bootstrap admin password: ${strength.reason}`);
  }

  const env = loadEnv();
  const { pool, db } = createDbPool(env);

  try {
    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'Admin')).limit(1);
    if (!adminRole) {
      throw new Error('System role "Admin" not found. Run pnpm db:migrate first.');
    }

    const existingAdmins = await db
      .select({ userId: userGlobalRoles.userId })
      .from(userGlobalRoles)
      .innerJoin(users, eq(userGlobalRoles.userId, users.id))
      .where(
        and(
          eq(userGlobalRoles.roleId, adminRole.id),
          eq(users.isActive, true),
          isNull(users.deletedAt),
        ),
      )
      .limit(1);

    if (existingAdmins.length > 0) {
      console.info('An active Admin account already exists. Skipping bootstrap (idempotent).');
      return;
    }

    const passwordHash = await hashPassword(password);

    await db.transaction(async (tx) => {
      await tx
        .insert(organizations)
        .values({
          id: DEFAULT_ORGANIZATION_ID,
          name: 'Default Organization',
          slug: 'default',
          status: 'ACTIVE',
          maxUsers: 100,
          maxProjects: 100,
        })
        .onConflictDoNothing();

      const [created] = await tx
        .insert(users)
        .values({
          email,
          passwordHash,
          displayName,
          locale: 'th',
          defaultDailyHours: '8.00',
          isActive: true,
          isPlatformAdmin: true,
          mfaEnabled: false, // Mandatory MFA enrollment enforced on first login
        })
        .returning();

      await tx.insert(userGlobalRoles).values({
        userId: created!.id,
        roleId: adminRole.id,
        assignedBy: created!.id,
      });

      await tx
        .insert(organizationMembers)
        .values({
          organizationId: DEFAULT_ORGANIZATION_ID,
          userId: created!.id,
          orgRole: 'ORG_ADMIN',
          status: 'ACTIVE',
        })
        .onConflictDoNothing();

      await tx.insert(auditLogs).values({
        organizationId: DEFAULT_ORGANIZATION_ID,
        actorId: created!.id,
        eventCategory: 'SECURITY',
        action: 'BOOTSTRAP_ADMIN_CREATED',
        resourceType: 'user',
        resourceId: created!.id,
        correlationId: crypto.randomUUID(),
        ipAddress: 'cli',
        afterState: { email, isPlatformAdmin: true },
        severity: 'ALERT',
      });
    });

    console.info(`Bootstrap Admin created for ${email}. Clear BOOTSTRAP_ADMIN_* env vars now.`);
  } finally {
    await pool.end();
  }
}

bootstrapAdmin().catch((err) => {
  console.error('Bootstrap Admin failed:', err);
  process.exit(1);
});
