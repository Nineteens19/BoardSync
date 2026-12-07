import {
  DEFAULT_ORGANIZATION_ID,
  type OrgRole,
  type OrganizationStatus,
  type OrganizationSummaryDTO,
  type RoleAssignment,
} from '@boardsync/shared';
import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import * as OTPAuth from 'otpauth';
import type { AppEnv } from '../../config/env.js';
import type { Database } from '../../db/pool.js';
import {
  organizationMembers,
  organizations,
  userOauthIdentities,
  userSessions,
  users,
} from '../../db/schema.js';
import { AppError, badRequest, forbidden, unauthorized } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';
import type { RbacService } from '../rbac/rbac.service.js';
import {
  decryptSecret,
  dummyPasswordVerify,
  encryptSecret,
  generateRecoveryCodes,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './crypto.js';
import { validatePasswordStrength } from './password-policy.js';

export const SESSION_COOKIE_NAME = 'boardsync_session';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export interface UserProfileDTO {
  id: string;
  email: string;
  displayName: string;
  locale: 'th' | 'en';
  defaultDailyHours: number;
  isActive: boolean;
  mfaEnabled: boolean;
  isGlobalAdmin: boolean;
  isPlatformAdmin?: boolean;
  activeOrganizationId?: string;
  activeOrgRole?: OrgRole | null;
  organizations?: OrganizationSummaryDTO[];
  hasPassword?: boolean;
  googleLinked?: boolean;
  googleEmail?: string | null;
  assignments: RoleAssignment[];
}

export interface LoginResult {
  status: 'AUTHENTICATED' | 'MFA_ENROLLMENT_REQUIRED' | 'MFA_VERIFICATION_REQUIRED';
  sessionToken: string;
  expiresAt: Date;
  user: UserProfileDTO;
}

export interface SessionLookupResult {
  sessionId: string;
  userId: string;
  mfaVerified: boolean;
  activeOrganizationId?: string;
  activeOrganizationStatus?: OrganizationStatus;
  user: UserProfileDTO;
}

export class AuthService {
  constructor(
    private readonly db: Database,
    private readonly env: AppEnv,
    private readonly rbacService: RbacService,
    private readonly auditService: AuditService,
  ) {}

  async login(input: {
    email: string;
    password: string;
    ipAddress: string;
    userAgent: string;
    correlationId: string;
  }): Promise<LoginResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const [user] = await this.db
      .select()
      .from(users)
      .where(and(sql`LOWER(${users.email}) = ${normalizedEmail}`, isNull(users.deletedAt)))
      .limit(1);

    if (!user) {
      await dummyPasswordVerify(input.password);
      await this.auditService.record({
        eventCategory: 'SECURITY',
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'user',
        correlationId: input.correlationId,
        ipAddress: input.ipAddress,
        afterState: { reason: 'unknown_user' },
        severity: 'WARN',
      });
      throw unauthorized('UNAUTHORIZED', 'Invalid email or password.');
    }

    if (!user.isActive) {
      await dummyPasswordVerify(input.password);
      throw unauthorized('UNAUTHORIZED', 'Invalid email or password.');
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new AppError(
        423,
        'ACCOUNT_LOCKED',
        'Account is temporarily locked due to repeated failed attempts. Please retry later.',
      );
    }

    if (!user.passwordHash) {
      await dummyPasswordVerify(input.password);
      throw unauthorized('UNAUTHORIZED', 'Invalid email or password.');
    }

    const passwordValid = await verifyPassword(user.passwordHash, input.password);
    if (!passwordValid) {
      await this.recordFailedAttempt(user.id, user.failedLoginAttempts, input.ipAddress, input.correlationId);
      throw unauthorized('UNAUTHORIZED', 'Invalid email or password.');
    }

    // Reset failed login counter on valid password
    await this.db
      .update(users)
      .set({ failedLoginAttempts: 0, lockedUntil: null, updatedAt: now })
      .where(eq(users.id, user.id));

    return this.issueSessionForUser(user, {
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      correlationId: input.correlationId,
      auditAction: 'AUTH_LOGIN_SUCCESS',
    });
  }

  async getGoogleIdentityStatus(
    userId: string,
  ): Promise<{ googleLinked: boolean; googleEmail: string | null }> {
    const [row] = await this.db
      .select({ providerEmail: userOauthIdentities.providerEmail })
      .from(userOauthIdentities)
      .where(
        and(
          eq(userOauthIdentities.userId, userId),
          eq(userOauthIdentities.provider, 'GOOGLE'),
        ),
      )
      .limit(1);

    return {
      googleLinked: Boolean(row),
      googleEmail: row?.providerEmail ?? null,
    };
  }

  async issueSessionForUser(
    user: typeof users.$inferSelect,
    meta: {
      ipAddress: string;
      userAgent: string;
      correlationId: string;
      preferredOrgId?: string | null;
      auditAction?: string;
    },
  ): Promise<LoginResult & { activeOrganizationStatus: OrganizationStatus }> {
    const now = new Date();
    const orgContext = await this.resolveUserOrganizationContext(
      user.id,
      user.isPlatformAdmin,
      meta.preferredOrgId ?? null,
    );

    const { policy, assignments } = await this.rbacService.getUserEffectivePolicy(user.id, {
      organizationId: orgContext.activeOrganizationId,
      isPlatformAdmin: user.isPlatformAdmin,
      activeOrgRole: orgContext.activeOrgRole,
    });
    const googleStatus = await this.getGoogleIdentityStatus(user.id);

    const requiresMfaVerify = user.mfaEnabled;
    const isAdminAccount =
      user.isPlatformAdmin || policy.isGlobalAdmin || orgContext.activeOrgRole === 'ORG_ADMIN';
    const requiresMfaEnroll = isAdminAccount && !user.mfaEnabled;
    const mfaVerified = !requiresMfaVerify && !requiresMfaEnroll;

    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const expiresAt = new Date(now.getTime() + this.env.SESSION_TTL_HOURS * 3_600_000);

    await this.db.insert(userSessions).values({
      userId: user.id,
      activeOrganizationId: orgContext.activeOrganizationId,
      tokenHash,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent.slice(0, 512),
      mfaVerified,
      expiresAt,
    });

    await this.auditService.record({
      organizationId: orgContext.activeOrganizationId,
      actorId: user.id,
      eventCategory: 'SECURITY',
      action: meta.auditAction ?? 'AUTH_LOGIN_SUCCESS',
      resourceType: 'user',
      resourceId: user.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      afterState: {
        mfaVerified,
        requiresMfaEnroll,
        requiresMfaVerify,
        activeOrganizationId: orgContext.activeOrganizationId,
      },
      severity: 'INFO',
    });

    const profile: UserProfileDTO = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      locale: user.locale as 'th' | 'en',
      defaultDailyHours: Number(user.defaultDailyHours),
      isActive: user.isActive,
      mfaEnabled: user.mfaEnabled,
      isGlobalAdmin: policy.isGlobalAdmin,
      isPlatformAdmin: user.isPlatformAdmin,
      activeOrganizationId: orgContext.activeOrganizationId,
      activeOrgRole: orgContext.activeOrgRole,
      organizations: orgContext.organizations,
      hasPassword: Boolean(user.passwordHash),
      googleLinked: googleStatus.googleLinked,
      googleEmail: googleStatus.googleEmail,
      assignments,
    };

    return {
      status: requiresMfaEnroll
        ? 'MFA_ENROLLMENT_REQUIRED'
        : requiresMfaVerify
          ? 'MFA_VERIFICATION_REQUIRED'
          : 'AUTHENTICATED',
      sessionToken,
      expiresAt,
      activeOrganizationStatus: orgContext.activeOrganizationStatus,
      user: profile,
    };
  }

  private async recordFailedAttempt(
    userId: string,
    currentFailures: number,
    ipAddress: string,
    correlationId: string,
  ): Promise<void> {
    const nextFailures = currentFailures + 1;
    const shouldLock = nextFailures >= MAX_FAILED_ATTEMPTS;
    const lockedUntil = shouldLock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null;

    await this.db
      .update(users)
      .set({
        failedLoginAttempts: nextFailures,
        lockedUntil,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    await this.auditService.record({
      actorId: userId,
      eventCategory: 'SECURITY',
      action: shouldLock ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
      resourceType: 'user',
      resourceId: userId,
      correlationId,
      ipAddress,
      afterState: { failedAttempts: nextFailures, lockedUntil: lockedUntil?.toISOString() ?? null },
      severity: shouldLock ? 'ALERT' : 'WARN',
    });
  }

  async resolveUserOrganizationContext(
    userId: string,
    isPlatformAdmin: boolean,
    preferredOrgId: string | null,
  ): Promise<{
    activeOrganizationId: string;
    activeOrganizationStatus: OrganizationStatus;
    activeOrgRole: OrgRole | null;
    organizations: OrganizationSummaryDTO[];
  }> {
    const memberRows = await this.db
      .select({
        organizationId: organizationMembers.organizationId,
        orgRole: organizationMembers.orgRole,
        status: organizationMembers.status,
      })
      .from(organizationMembers)
      .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.status, 'ACTIVE')));

    const roleByOrg = new Map(memberRows.map((m) => [m.organizationId, m.orgRole as OrgRole]));

    let accessibleOrgs: OrganizationSummaryDTO[] = [];
    if (isPlatformAdmin) {
      const allOrgs = await this.db
        .select()
        .from(organizations)
        .where(isNull(organizations.deletedAt))
        .orderBy(asc(organizations.createdAt));

      accessibleOrgs = allOrgs.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        status: o.status as OrganizationStatus,
        orgRole: roleByOrg.get(o.id) ?? 'ORG_ADMIN',
      }));
    } else if (memberRows.length > 0) {
      const orgRows = await this.db
        .select()
        .from(organizations)
        .where(
          and(
            inArray(
              organizations.id,
              memberRows.map((m) => m.organizationId),
            ),
            isNull(organizations.deletedAt),
          ),
        )
        .orderBy(asc(organizations.createdAt));

      accessibleOrgs = orgRows.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        status: o.status as OrganizationStatus,
        orgRole: roleByOrg.get(o.id) ?? 'ORG_MEMBER',
      }));
    }

    if (accessibleOrgs.length === 0) {
      if (isPlatformAdmin) {
        return {
          activeOrganizationId: DEFAULT_ORGANIZATION_ID,
          activeOrganizationStatus: 'ACTIVE',
          activeOrgRole: 'ORG_ADMIN',
          organizations: [],
        };
      }
      throw forbidden('NO_ACTIVE_ORGANIZATION', 'Your account is not a member of any organization.');
    }

    const chosen =
      (preferredOrgId ? accessibleOrgs.find((o) => o.id === preferredOrgId) : undefined) ??
      accessibleOrgs.find((o) => o.status === 'ACTIVE') ??
      accessibleOrgs[0]!;

    return {
      activeOrganizationId: chosen.id,
      activeOrganizationStatus: chosen.status,
      activeOrgRole: chosen.orgRole,
      organizations: accessibleOrgs,
    };
  }

  async resolveSession(rawToken: string): Promise<SessionLookupResult | null> {
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();

    const [row] = await this.db
      .select({
        sessionId: userSessions.id,
        userId: userSessions.userId,
        activeOrganizationId: userSessions.activeOrganizationId,
        mfaVerified: userSessions.mfaVerified,
        user: users,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.tokenHash, tokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now),
          eq(users.isActive, true),
          isNull(users.deletedAt),
        ),
      )
      .limit(1);

    if (!row) return null;

    const orgContext = await this.resolveUserOrganizationContext(
      row.userId,
      row.user.isPlatformAdmin,
      row.activeOrganizationId,
    );

    if (row.activeOrganizationId !== orgContext.activeOrganizationId) {
      await this.db
        .update(userSessions)
        .set({ activeOrganizationId: orgContext.activeOrganizationId })
        .where(eq(userSessions.id, row.sessionId));
    }

    const { policy, assignments } = await this.rbacService.getUserEffectivePolicy(row.userId, {
      organizationId: orgContext.activeOrganizationId,
      isPlatformAdmin: row.user.isPlatformAdmin,
      activeOrgRole: orgContext.activeOrgRole,
    });
    const googleStatus = await this.getGoogleIdentityStatus(row.userId);
    return {
      sessionId: row.sessionId,
      userId: row.userId,
      mfaVerified: row.mfaVerified,
      activeOrganizationId: orgContext.activeOrganizationId,
      activeOrganizationStatus: orgContext.activeOrganizationStatus,
      user: {
        id: row.user.id,
        email: row.user.email,
        displayName: row.user.displayName,
        locale: row.user.locale as 'th' | 'en',
        defaultDailyHours: Number(row.user.defaultDailyHours),
        isActive: row.user.isActive,
        mfaEnabled: row.user.mfaEnabled,
        isGlobalAdmin: policy.isGlobalAdmin,
        isPlatformAdmin: row.user.isPlatformAdmin,
        activeOrganizationId: orgContext.activeOrganizationId,
        activeOrgRole: orgContext.activeOrgRole,
        organizations: orgContext.organizations,
        hasPassword: Boolean(row.user.passwordHash),
        googleLinked: googleStatus.googleLinked,
        googleEmail: googleStatus.googleEmail,
        assignments,
      },
    };
  }

  async enrollMfa(userId: string): Promise<{
    secretBase32: string;
    otpauthUrl: string;
    recoveryCodes: string[];
  }> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    if (!user) throw unauthorized('UNAUTHORIZED', 'User not found.');

    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = new OTPAuth.TOTP({
      issuer: 'BoardSync',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret,
    });

    const encrypted = encryptSecret(secret.base32, this.env.MFA_ENCRYPTION_KEY);
    const { plain: recoveryCodes, hashes } = generateRecoveryCodes(8);

    await this.db
      .update(users)
      .set({
        mfaSecretEncrypted: encrypted,
        mfaRecoveryHashes: hashes,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    return {
      secretBase32: secret.base32,
      otpauthUrl: totp.toString(),
      recoveryCodes,
    };
  }

  async confirmOrVerifyMfa(input: {
    userId: string;
    sessionId: string;
    code: string;
    isEnrollmentConfirm: boolean;
    ipAddress: string;
    correlationId: string;
  }): Promise<void> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, input.userId), isNull(users.deletedAt)))
      .limit(1);
    if (!user || !user.mfaSecretEncrypted) {
      throw badRequest('VALIDATION_ERROR', 'MFA has not been initialized for this account.');
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new AppError(423, 'ACCOUNT_LOCKED', 'Account is temporarily locked.');
    }

    const secretBase32 = decryptSecret(user.mfaSecretEncrypted, this.env.MFA_ENCRYPTION_KEY);
    const totp = new OTPAuth.TOTP({
      issuer: 'BoardSync',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });

    const trimmed = input.code.trim().toUpperCase();
    let verified = false;
    let remainingRecoveryHashes = user.mfaRecoveryHashes ?? null;

    if (/^\d{6}$/.test(trimmed)) {
      const delta = totp.validate({ token: trimmed, window: 1 });
      verified = delta !== null;
    } else if (!input.isEnrollmentConfirm && Array.isArray(user.mfaRecoveryHashes)) {
      const hashedCandidate = hashSessionToken(trimmed);
      const idx = user.mfaRecoveryHashes.indexOf(hashedCandidate);
      if (idx >= 0) {
        verified = true;
        remainingRecoveryHashes = user.mfaRecoveryHashes.filter((_, i) => i !== idx);
      }
    }

    if (!verified) {
      await this.recordFailedAttempt(
        user.id,
        user.failedLoginAttempts,
        input.ipAddress,
        input.correlationId,
      );
      throw unauthorized('MFA_REQUIRED', 'Invalid MFA verification code.');
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          mfaEnabled: true,
          mfaRecoveryHashes: remainingRecoveryHashes,
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: now,
        })
        .where(eq(users.id, user.id));

      await tx
        .update(userSessions)
        .set({ mfaVerified: true })
        .where(eq(userSessions.id, input.sessionId));
    });

    await this.auditService.record({
      actorId: user.id,
      eventCategory: 'SECURITY',
      action: input.isEnrollmentConfirm ? 'MFA_ENROLLED' : 'MFA_VERIFIED',
      resourceType: 'user',
      resourceId: user.id,
      correlationId: input.correlationId,
      ipAddress: input.ipAddress,
      severity: 'INFO',
    });
  }

  async logout(sessionId: string, userId: string, correlationId: string, ipAddress: string): Promise<void> {
    await this.db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.id, sessionId));

    await this.auditService.record({
      actorId: userId,
      eventCategory: 'SECURITY',
      action: 'AUTH_LOGOUT',
      resourceType: 'session',
      resourceId: sessionId,
      correlationId,
      ipAddress,
      severity: 'INFO',
    });
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
  }

  async updatePreferences(
    userId: string,
    input: { displayName?: string; locale?: 'th' | 'en'; defaultDailyHours?: number },
  ): Promise<void> {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.displayName !== undefined) patch.displayName = input.displayName;
    if (input.locale !== undefined) patch.locale = input.locale;
    if (input.defaultDailyHours !== undefined) {
      patch.defaultDailyHours = input.defaultDailyHours.toFixed(2);
    }
    await this.db.update(users).set(patch).where(eq(users.id, userId));
  }

  async changePassword(input: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    currentSessionId: string;
    ipAddress: string;
    correlationId: string;
  }): Promise<void> {
    const strength = validatePasswordStrength(input.newPassword);
    if (!strength.valid) {
      throw badRequest('VALIDATION_ERROR', strength.reason);
    }

    const [user] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, input.userId), isNull(users.deletedAt)))
      .limit(1);
    if (!user) throw unauthorized('UNAUTHORIZED', 'User not found.');

    if (!user.passwordHash) {
      throw badRequest(
        'VALIDATION_ERROR',
        'No password is set on this account yet. Use set-password instead.',
      );
    }

    const ok = await verifyPassword(user.passwordHash, input.currentPassword);
    if (!ok) {
      throw unauthorized('UNAUTHORIZED', 'Current password is incorrect.');
    }

    const newHash = await hashPassword(input.newPassword);
    await this.db
      .update(users)
      .set({ passwordHash: newHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await this.revokeAllUserSessions(user.id);

    await this.auditService.record({
      actorId: user.id,
      eventCategory: 'SECURITY',
      action: 'AUTH_PASSWORD_CHANGED',
      resourceType: 'user',
      resourceId: user.id,
      correlationId: input.correlationId,
      ipAddress: input.ipAddress,
      severity: 'INFO',
    });
  }

  /**
   * Sets a backup password for a Google-provisioned account (hasPassword === false)
   * or changes an existing password when verified currentPassword is supplied (US-36, Q2 = A).
   */
  async setOrChangePassword(input: {
    userId: string;
    currentPassword?: string | undefined;
    newPassword: string;
    organizationId?: string | undefined;
    ipAddress: string;
    correlationId: string;
  }): Promise<{ mode: 'SET_BACKUP' | 'CHANGED' }> {
    const strength = validatePasswordStrength(input.newPassword);
    if (!strength.valid) {
      throw badRequest('VALIDATION_ERROR', strength.reason);
    }

    const [user] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, input.userId), isNull(users.deletedAt)))
      .limit(1);
    if (!user) throw unauthorized('UNAUTHORIZED', 'User not found.');

    const hadPassword = Boolean(user.passwordHash);
    if (hadPassword) {
      if (!input.currentPassword) {
        throw unauthorized(
          'UNAUTHORIZED',
          'Current password is required to change an existing password.',
        );
      }
      const ok = await verifyPassword(user.passwordHash!, input.currentPassword);
      if (!ok) {
        throw unauthorized('UNAUTHORIZED', 'Current password is incorrect.');
      }
    }

    const newHash = await hashPassword(input.newPassword);
    await this.db
      .update(users)
      .set({ passwordHash: newHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await this.auditService.record({
      organizationId: input.organizationId ?? null,
      actorId: user.id,
      eventCategory: 'SECURITY',
      action: hadPassword ? 'AUTH_PASSWORD_CHANGED' : 'AUTH_BACKUP_PASSWORD_SET',
      resourceType: 'user',
      resourceId: user.id,
      correlationId: input.correlationId,
      ipAddress: input.ipAddress,
      severity: 'INFO',
    });

    return { mode: hadPassword ? 'CHANGED' : 'SET_BACKUP' };
  }

  async recoverPasswordWithMfa(input: {
    email: string;
    mfaCode: string;
    newPassword: string;
    ipAddress: string;
    correlationId: string;
  }): Promise<{ usedRecoveryCode: boolean }> {
    const strength = validatePasswordStrength(input.newPassword);
    if (!strength.valid) {
      throw badRequest('VALIDATION_ERROR', strength.reason);
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const [user] = await this.db
      .select()
      .from(users)
      .where(
        and(
          sql`LOWER(${users.email}) = ${normalizedEmail}`,
          eq(users.isActive, true),
          isNull(users.deletedAt),
        ),
      )
      .limit(1);

    const genericMsg =
      'ไม่สามารถกู้คืนรหัสผ่านได้ กรุณาตรวจสอบอีเมลและรหัส MFA หรือ Recovery Code ให้ถูกต้อง';

    if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
      throw unauthorized('UNAUTHORIZED', genericMsg);
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new AppError(423, 'ACCOUNT_LOCKED', 'Account is temporarily locked.');
    }

    const secretBase32 = decryptSecret(user.mfaSecretEncrypted, this.env.MFA_ENCRYPTION_KEY);
    const totp = new OTPAuth.TOTP({
      issuer: 'BoardSync',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });

    const trimmed = input.mfaCode.trim().toUpperCase();
    let verified = false;
    let usedRecoveryCode = false;
    let remainingRecoveryHashes = user.mfaRecoveryHashes ?? null;

    if (/^\d{6}$/.test(trimmed)) {
      const delta = totp.validate({ token: trimmed, window: 1 });
      verified = delta !== null;
    } else if (Array.isArray(user.mfaRecoveryHashes)) {
      const hashedCandidate = hashSessionToken(trimmed);
      const idx = user.mfaRecoveryHashes.indexOf(hashedCandidate);
      if (idx >= 0) {
        verified = true;
        usedRecoveryCode = true;
        remainingRecoveryHashes = user.mfaRecoveryHashes.filter((_, i) => i !== idx);
      }
    }

    if (!verified) {
      await this.recordFailedAttempt(
        user.id,
        user.failedLoginAttempts,
        input.ipAddress,
        input.correlationId,
      );
      throw unauthorized('UNAUTHORIZED', genericMsg);
    }

    const newHash = await hashPassword(input.newPassword);
    await this.db
      .update(users)
      .set({
        passwordHash: newHash,
        mfaRecoveryHashes: remainingRecoveryHashes,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await this.revokeAllUserSessions(user.id);

    await this.auditService.record({
      actorId: user.id,
      eventCategory: 'SECURITY',
      action: 'AUTH_PASSWORD_RECOVERED_VIA_MFA',
      resourceType: 'user',
      resourceId: user.id,
      correlationId: input.correlationId,
      ipAddress: input.ipAddress,
      afterState: { usedRecoveryCode },
      severity: 'ALERT',
    });

    return { usedRecoveryCode };
  }
}
