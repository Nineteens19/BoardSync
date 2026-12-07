import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

// 0. Multi-Tenant Organizations (Unit 5)
export const organizations = pgTable('organizations', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  slug: varchar('slug', { length: 64 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('ACTIVE'), // 'ACTIVE' | 'SUSPENDED'
  maxUsers: integer('max_users').notNull().default(50),
  maxProjects: integer('max_projects').notNull().default(25),
  googleAutoJoinEnabled: boolean('google_auto_join_enabled').notNull().default(false),
  googleAllowedDomains: jsonb('google_allowed_domains').$type<string[]>().notNull().default([]),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// 1. Identity, Sessions & Custom RBAC
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull(),
  passwordHash: text('password_hash'),
  displayName: varchar('display_name', { length: 120 }).notNull(),
  locale: varchar('locale', { length: 5 }).notNull().default('th'),
  defaultDailyHours: numeric('default_daily_hours', { precision: 4, scale: 2 })
    .notNull()
    .default('8.00'),
  isActive: boolean('is_active').notNull().default(true),
  isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  mfaSecretEncrypted: text('mfa_secret_encrypted'),
  mfaRecoveryHashes: jsonb('mfa_recovery_hashes').$type<string[] | null>(),
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const userOauthIdentities = pgTable('user_oauth_identities', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  provider: varchar('provider', { length: 32 }).notNull(), // 'GOOGLE'
  providerSubject: varchar('provider_subject', { length: 255 }).notNull(),
  providerEmail: varchar('provider_email', { length: 255 }).notNull(),
  emailVerified: boolean('email_verified').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
});

export const organizationMembers = pgTable(
  'organization_members',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orgRole: varchar('org_role', { length: 20 }).notNull().default('ORG_MEMBER'), // 'ORG_ADMIN' | 'ORG_MEMBER'
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'), // 'ACTIVE' | 'SUSPENDED'
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.userId] })],
);

export const organizationInvitations = pgTable('organization_invitations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  inviteeEmail: varchar('invitee_email', { length: 255 }).notNull(),
  inviteeUserId: uuid('invitee_user_id').references(() => users.id, { onDelete: 'cascade' }),
  inviterUserId: uuid('inviter_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  orgRole: varchar('org_role', { length: 20 }).notNull().default('ORG_MEMBER'),
  status: varchar('status', { length: 20 }).notNull().default('PENDING'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const userSessions = pgTable('user_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  activeOrganizationId: uuid('active_organization_id').references(() => organizations.id, {
    onDelete: 'set null',
  }),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  ipAddress: varchar('ip_address', { length: 64 }).notNull(),
  userAgent: varchar('user_agent', { length: 512 }).notNull(),
  mfaVerified: boolean('mfa_verified').notNull().default(false),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').references(() => organizations.id, {
    onDelete: 'cascade',
  }),
  name: varchar('name', { length: 80 }).notNull(),
  description: text('description').notNull().default(''),
  scopeType: varchar('scope_type', { length: 20 }).notNull(), // 'GLOBAL' | 'PROJECT'
  visibilityScope: varchar('visibility_scope', { length: 20 }).notNull(), // 'OWN_ONLY' | 'TEAM_ONLY' | 'ALL_TEAMS'
  isSystem: boolean('is_system').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionKey: varchar('permission_key', { length: 80 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permissionKey] })],
);

export const userGlobalRoles = pgTable(
  'user_global_roles',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    assignedBy: uuid('assigned_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roleId] })],
);

// 2. Teams, Projects & Invitations
export const teams = pgTable('teams', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 120 }).notNull(),
  description: text('description').notNull().default(''),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const teamMembers = pgTable(
  'team_members',
  {
    teamId: uuid('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.teamId, table.userId] })],
);

export const projects = pgTable('projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  teamId: uuid('team_id')
    .notNull()
    .references(() => teams.id, { onDelete: 'restrict' }),
  projectKey: varchar('project_key', { length: 20 }).notNull(),
  name: varchar('name', { length: 150 }).notNull(),
  description: text('description').notNull().default(''),
  defaultBugMode: varchar('default_bug_mode', { length: 20 }).notNull().default('TASK_LEVEL'),
  targetStartDate: date('target_start_date'),
  targetEndDate: date('target_end_date'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const projectMembers = pgTable(
  'project_members',
  {
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.userId] })],
);

export const projectInvitations = pgTable('project_invitations', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  inviteeUserId: uuid('invitee_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  inviterUserId: uuid('inviter_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  roleId: uuid('role_id')
    .notNull()
    .references(() => roles.id, { onDelete: 'restrict' }),
  status: varchar('status', { length: 20 }).notNull().default('PENDING'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 3. Core Blueprint Tables
export const sprintIterations = pgTable('sprint_iterations', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 100 }).notNull(),
  startDate: timestamp('start_date', { withTimezone: true }).notNull(),
  endDate: timestamp('end_date', { withTimezone: true }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('PLANNED'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const boardColumns = pgTable('board_columns', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 50 }).notNull(),
  wipLimit: integer('wip_limit').notNull().default(0),
  sortOrder: integer('sort_order').notNull(),
  mappedState: varchar('mapped_state', { length: 20 }).notNull().default('ACTIVE'),
});

export const swimlanes = pgTable('swimlanes', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 50 }).notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isDefault: boolean('is_default').notNull().default(false),
});

export const workItems = pgTable('work_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  parentId: uuid('parent_id').references((): AnyPgColumn => workItems.id, {
    onDelete: 'set null',
  }),
  iterationId: uuid('iteration_id').references(() => sprintIterations.id, {
    onDelete: 'set null',
  }),
  columnId: uuid('column_id').references(() => boardColumns.id, { onDelete: 'set null' }),
  swimlaneId: uuid('swimlane_id').references(() => swimlanes.id, { onDelete: 'set null' }),
  assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
  type: varchar('type', { length: 20 }).notNull(), // EPIC | FEATURE | STORY | TASK | BUG
  bugLevel: varchar('bug_level', { length: 20 }), // TASK_LEVEL | STORY_LEVEL | NULL
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description').notNull().default(''),
  acceptanceCriteria: text('acceptance_criteria').notNull().default(''),
  valueArea: varchar('value_area', { length: 20 }).notNull().default('BUSINESS'),
  priority: smallint('priority').notNull().default(2),
  state: varchar('state', { length: 20 }).notNull().default('NEW'),
  activity: varchar('activity', { length: 50 }).notNull().default('Development'),
  storyPoints: numeric('story_points', { precision: 5, scale: 2 }).notNull().default('0.00'),
  originalEstimate: numeric('original_estimate', { precision: 5, scale: 2 })
    .notNull()
    .default('0.00'),
  completedWork: numeric('completed_work', { precision: 5, scale: 2 }).notNull().default('0.00'),
  remainingWork: numeric('remaining_work', { precision: 5, scale: 2 }).notNull().default('0.00'),
  plannedStartDate: date('planned_start_date'),
  dueDate: date('due_date'),
  rankCode: varchar('rank_code', { length: 255 }).notNull(), // Enforced COLLATE "C" in SQL migration
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const teamCapacities = pgTable('team_capacities', {
  id: uuid('id').defaultRandom().primaryKey(),
  iterationId: uuid('iteration_id')
    .notNull()
    .references(() => sprintIterations.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  dailyHours: numeric('daily_hours', { precision: 4, scale: 2 }).notNull().default('8.00'),
  activity: varchar('activity', { length: 50 }).notNull().default('Development'),
});

export const memberDaysOff = pgTable('member_days_off', {
  id: uuid('id').defaultRandom().primaryKey(),
  capacityId: uuid('capacity_id')
    .notNull()
    .references(() => teamCapacities.id, { onDelete: 'cascade' }),
  offDate: date('off_date').notNull(),
  description: varchar('description', { length: 255 }),
});

export const teamDaysOff = pgTable('team_days_off', {
  id: uuid('id').defaultRandom().primaryKey(),
  iterationId: uuid('iteration_id')
    .notNull()
    .references(() => sprintIterations.id, { onDelete: 'cascade' }),
  offDate: date('off_date').notNull(),
  description: varchar('description', { length: 255 }),
});

// 4. Discussions, Daily Snapshots & Append-Only Audit Trail
export const workItemComments = pgTable('work_item_comments', {
  id: uuid('id').defaultRandom().primaryKey(),
  workItemId: uuid('work_item_id')
    .notNull()
    .references(() => workItems.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  bodySanitized: text('body_sanitized').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const sprintDailySnapshots = pgTable('sprint_daily_snapshots', {
  id: uuid('id').defaultRandom().primaryKey(),
  iterationId: uuid('iteration_id')
    .notNull()
    .references(() => sprintIterations.id, { onDelete: 'cascade' }),
  snapshotDate: date('snapshot_date').notNull(),
  totalRemainingWork: numeric('total_remaining_work', { precision: 8, scale: 2 }).notNull(),
  totalCompletedWork: numeric('total_completed_work', { precision: 8, scale: 2 }).notNull(),
  totalScopeWork: numeric('total_scope_work', { precision: 8, scale: 2 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const workItemHistory = pgTable('work_item_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  workItemId: uuid('work_item_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  fieldName: varchar('field_name', { length: 64 }).notNull(),
  oldValue: jsonb('old_value'),
  newValue: jsonb('new_value'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').references(() => organizations.id, {
    onDelete: 'set null',
  }),
  actorId: uuid('actor_id'),
  eventCategory: varchar('event_category', { length: 30 }).notNull(),
  action: varchar('action', { length: 80 }).notNull(),
  resourceType: varchar('resource_type', { length: 60 }).notNull(),
  resourceId: uuid('resource_id'),
  correlationId: varchar('correlation_id', { length: 64 }).notNull(),
  ipAddress: varchar('ip_address', { length: 64 }).notNull().default(''),
  beforeState: jsonb('before_state'),
  afterState: jsonb('after_state'),
  severity: varchar('severity', { length: 16 }).notNull().default('INFO'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
