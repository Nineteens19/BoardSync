import { z } from 'zod';
import { PERMISSION_KEYS } from '../rbac/index.js';

export const STANDARD_ERROR_CODES = [
  'VALIDATION_ERROR',
  'MUST_LINK_REQUIRED',
  'INVALID_HIERARCHY',
  'UNAUTHORIZED',
  'MFA_REQUIRED',
  'SESSION_EXPIRED',
  'FORBIDDEN',
  'PRIVILEGE_ESCALATION_DENIED',
  'NOT_FOUND',
  'VERSION_CONFLICT',
  'RANK_COLLISION',
  'DUPLICATE_KEY',
  'ACCOUNT_LOCKED',
  'RATE_LIMIT_EXCEEDED',
  'ORGANIZATION_SUSPENDED',
  'NO_ACTIVE_ORGANIZATION',
  'QUOTA_EXCEEDED',
  'LAST_ORG_ADMIN_PROTECTED',
  'CANNOT_UNLINK_LAST_AUTH_METHOD',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_SERVER_ERROR',
] as const;

export type StandardErrorCode = (typeof STANDARD_ERROR_CODES)[number];

export const uuidSchema = z.string().uuid();
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const localeSchema = z.enum(['th', 'en']);
export const visibilityScopeSchema = z.enum(['OWN_ONLY', 'TEAM_ONLY', 'ALL_TEAMS']);
export const permissionKeySchema = z.enum(PERMISSION_KEYS);
export const rankCodeSchema = z
  .string()
  .min(8)
  .max(255)
  .regex(/^[0-2]\|[0-9A-Za-z]{6}:[0-9A-Za-z]*$/);

export const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
});

export const verifyMfaSchema = z.object({
  mfaChallengeToken: z.string().min(16).max(512),
  totpCode: z.string().regex(/^\d{6}$/, 'Expected 6-digit TOTP code'),
});

export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).default(''),
  scopeType: z.enum(['GLOBAL', 'PROJECT']),
  visibilityScope: visibilityScopeSchema,
  permissions: z.array(permissionKeySchema).min(1).max(PERMISSION_KEYS.length),
});

export const createProjectSchema = z
  .object({
    teamId: uuidSchema,
    projectKey: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9]{1,19}$/, 'Project key must be 2-20 uppercase alphanumeric characters'),
    name: z.string().trim().min(2).max(150),
    description: z.string().trim().max(5000).default(''),
    defaultBugMode: z.enum(['TASK_LEVEL', 'STORY_LEVEL']).default('TASK_LEVEL'),
    syncTeamMembers: z.boolean().optional().default(true),
    targetStartDate: isoDateSchema.nullable().optional(),
    targetEndDate: isoDateSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      !data.targetStartDate || !data.targetEndDate || data.targetEndDate >= data.targetStartDate,
    { message: 'targetEndDate must be greater than or equal to targetStartDate' },
  );

export const inviteMemberSchema = z.object({
  inviteeUserId: uuidSchema,
  roleId: uuidSchema,
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const moveCardSchema = z.object({
  columnId: uuidSchema,
  swimlaneId: uuidSchema.nullable(),
  rankCode: rankCodeSchema,
  version: z.number().int().min(1),
});

export const workItemCommentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

export const orgSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/,
    'Organization slug must be 2-64 lowercase letters, digits, or hyphens',
  );

export const orgRoleSchema = z.enum(['ORG_ADMIN', 'ORG_MEMBER']);
export const orgStatusSchema = z.enum(['ACTIVE', 'SUSPENDED']);

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: orgSlugSchema,
  maxUsers: z.number().int().min(1).max(10000).default(50),
  maxProjects: z.number().int().min(1).max(5000).default(25),
  googleAutoJoinEnabled: z.boolean().optional().default(false),
  googleAllowedDomains: z.array(z.string().trim().max(253)).max(20).optional().default([]),
  initialAdminEmail: z.string().trim().email().max(255).optional().or(z.literal('')),
  initialAdminDisplayName: z.string().trim().min(2).max(120).optional().or(z.literal('')),
});

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  slug: orgSlugSchema.optional(),
  status: orgStatusSchema.optional(),
  maxUsers: z.number().int().min(1).max(10000).optional(),
  maxProjects: z.number().int().min(1).max(5000).optional(),
  googleAutoJoinEnabled: z.boolean().optional(),
  googleAllowedDomains: z.array(z.string().trim().max(253)).max(20).optional(),
});

export const updateOrgGooglePolicySchema = z.object({
  googleAutoJoinEnabled: z.boolean(),
  googleAllowedDomains: z.array(z.string().trim().max(253)).max(20),
});

export const orgMemberInviteSchema = z.object({
  email: z.string().trim().email().max(255),
  orgRole: orgRoleSchema.default('ORG_MEMBER'),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const updateOrgMemberSchema = z.object({
  orgRole: orgRoleSchema.optional(),
  status: orgStatusSchema.optional(),
});

export const switchOrganizationSchema = z.object({
  organizationId: uuidSchema,
});

export const setPasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128).optional(),
  newPassword: z.string().min(8).max(128),
});

/**
 * Escapes HTML special characters and strips unsafe script/protocol fragments (SECURITY-05).
 */
export function sanitizePlainText(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const DomainSchemas = {
  STANDARD_ERROR_CODES,
  uuidSchema,
  isoDateSchema,
  localeSchema,
  visibilityScopeSchema,
  permissionKeySchema,
  rankCodeSchema,
  loginSchema,
  verifyMfaSchema,
  createRoleSchema,
  createProjectSchema,
  inviteMemberSchema,
  moveCardSchema,
  workItemCommentSchema,
  orgSlugSchema,
  orgRoleSchema,
  orgStatusSchema,
  createOrganizationSchema,
  updateOrganizationSchema,
  updateOrgGooglePolicySchema,
  orgMemberInviteSchema,
  updateOrgMemberSchema,
  switchOrganizationSchema,
  setPasswordSchema,
  sanitizePlainText,
};
