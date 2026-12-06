import {
  PolicyEvaluator,
  type EffectivePolicy,
  type PermissionKey,
} from '@boardsync/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { forbidden, unauthorized } from '../../lib/errors.js';
import type { AuditService } from '../audit/audit.service.js';
import { SESSION_COOKIE_NAME, type AuthService, type UserProfileDTO } from '../auth/auth.service.js';

export interface AuthRequestContext {
  sessionId: string;
  userId: string;
  mfaVerified: boolean;
  user: UserProfileDTO;
  policy: EffectivePolicy;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthRequestContext;
  }
}

export function createAuthGuard(
  authService: AuthService,
  options: { allowUnverifiedMfa?: boolean } = {},
) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const token = request.cookies?.[SESSION_COOKIE_NAME];
    if (!token) {
      throw unauthorized('UNAUTHORIZED', 'Authentication required.');
    }

    const session = await authService.resolveSession(token);
    if (!session) {
      throw unauthorized('SESSION_EXPIRED', 'Session is invalid or expired.');
    }

    if (!options.allowUnverifiedMfa && !session.mfaVerified) {
      throw unauthorized('MFA_REQUIRED', 'Multi-factor authentication verification required.');
    }

    request.auth = {
      sessionId: session.sessionId,
      userId: session.userId,
      mfaVerified: session.mfaVerified,
      user: session.user,
      policy: PolicyEvaluator.resolveEffectivePolicy(session.user.assignments),
    };
  };
}

export function createPermissionGuard(
  auditService: AuditService,
  permission: PermissionKey,
  projectIdResolver?: (request: FastifyRequest) => string | undefined,
) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (!request.auth) {
      throw unauthorized('UNAUTHORIZED', 'Authentication required.');
    }
    const projectId = projectIdResolver ? projectIdResolver(request) : undefined;
    const allowed = PolicyEvaluator.hasPermission(request.auth.policy, permission, projectId);
    if (!allowed) {
      await auditService.record({
        actorId: request.auth.userId,
        eventCategory: 'SECURITY',
        action: 'AUTHZ_DENIED',
        resourceType: projectId ? 'project' : 'system',
        resourceId: projectId ?? null,
        correlationId: request.id,
        ipAddress: request.ip,
        afterState: { permission, route: request.url },
        severity: 'WARN',
      });
      throw forbidden('FORBIDDEN', 'You do not have permission to perform this action.');
    }
  };
}
