import { localeSchema, loginSchema, setPasswordSchema } from '@boardsync/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { createAuthGuard } from '../rbac/rbac.guard.js';
import { SESSION_COOKIE_NAME, type AuthService } from './auth.service.js';

const mfaCodeBodySchema = z.object({
  code: z.string().trim().min(6).max(32),
});

const preferencesSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  locale: localeSchema.optional(),
  defaultDailyHours: z.number().min(0.5).max(24).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(8).max(128),
  newPassword: z.string().min(8).max(128),
});

const recoverPasswordSchema = z.object({
  email: z.string().trim().email().max(255),
  mfaCode: z.string().trim().min(6).max(32),
  newPassword: z.string().min(8).max(128),
});

export async function registerAuthRoutes(
  app: FastifyInstance,
  authService: AuthService,
  env: AppEnv,
): Promise<void> {
  const requirePreMfaAuth = createAuthGuard(authService, {
    allowUnverifiedMfa: true,
    allowSuspendedOrg: true,
  });
  const requireFullAuth = createAuthGuard(authService);

  app.post(
    '/api/v1/auth/login',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const body = loginSchema.parse(request.body);
      const result = await authService.login({
        email: body.email,
        password: body.password,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'] ?? 'unknown',
        correlationId: request.id,
      });

      reply.setCookie(SESSION_COOKIE_NAME, result.sessionToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/',
        expires: result.expiresAt,
      });

      return reply.status(200).send({
        status: result.status,
        user: result.user,
      });
    },
  );

  app.post(
    '/api/v1/auth/mfa/enroll',
    { preHandler: [requirePreMfaAuth] },
    async (request, reply) => {
      const data = await authService.enrollMfa(request.auth!.userId);
      return reply.status(200).send(data);
    },
  );

  app.post(
    '/api/v1/auth/mfa/confirm',
    {
      preHandler: [requirePreMfaAuth],
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const body = mfaCodeBodySchema.parse(request.body);
      await authService.confirmOrVerifyMfa({
        userId: request.auth!.userId,
        sessionId: request.auth!.sessionId,
        code: body.code,
        isEnrollmentConfirm: true,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(200).send({ status: 'MFA_ENABLED' });
    },
  );

  app.post(
    '/api/v1/auth/mfa/verify',
    {
      preHandler: [requirePreMfaAuth],
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const body = mfaCodeBodySchema.parse(request.body);
      await authService.confirmOrVerifyMfa({
        userId: request.auth!.userId,
        sessionId: request.auth!.sessionId,
        code: body.code,
        isEnrollmentConfirm: false,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(200).send({ status: 'AUTHENTICATED' });
    },
  );

  app.post(
    '/api/v1/auth/logout',
    { preHandler: [requirePreMfaAuth] },
    async (request, reply) => {
      await authService.logout(
        request.auth!.sessionId,
        request.auth!.userId,
        request.id,
        request.ip,
      );
      reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      return reply.status(200).send({ status: 'LOGGED_OUT' });
    },
  );

  app.get('/api/v1/auth/me', { preHandler: [requirePreMfaAuth] }, async (request, reply) => {
    return reply.status(200).send({
      mfaVerified: request.auth!.mfaVerified,
      user: request.auth!.user,
    });
  });

  app.patch(
    '/api/v1/auth/me/preferences',
    { preHandler: [requireFullAuth] },
    async (request, reply) => {
      const body = preferencesSchema.parse(request.body);
      const prefPatch: {
        displayName?: string;
        locale?: 'th' | 'en';
        defaultDailyHours?: number;
      } = {};
      if (body.displayName !== undefined) prefPatch.displayName = body.displayName;
      if (body.locale !== undefined) prefPatch.locale = body.locale;
      if (body.defaultDailyHours !== undefined) prefPatch.defaultDailyHours = body.defaultDailyHours;
      await authService.updatePreferences(request.auth!.userId, prefPatch);
      return reply.status(200).send({ status: 'UPDATED' });
    },
  );

  app.post(
    '/api/v1/auth/recover-password',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const body = recoverPasswordSchema.parse(request.body);
      const result = await authService.recoverPasswordWithMfa({
        email: body.email,
        mfaCode: body.mfaCode,
        newPassword: body.newPassword,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      return reply.status(200).send({
        status: 'PASSWORD_RECOVERED',
        usedRecoveryCode: result.usedRecoveryCode,
      });
    },
  );

  app.post(
    '/api/v1/auth/set-password',
    {
      preHandler: [requireFullAuth],
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const body = setPasswordSchema.parse(request.body);
      const result = await authService.setOrChangePassword({
        userId: request.auth!.userId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
        organizationId: request.auth!.activeOrganizationId,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(200).send({ status: 'PASSWORD_UPDATED', mode: result.mode });
    },
  );

  app.post(
    '/api/v1/auth/change-password',
    { preHandler: [requireFullAuth] },
    async (request, reply) => {
      const body = changePasswordSchema.parse(request.body);
      await authService.changePassword({
        userId: request.auth!.userId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
        currentSessionId: request.auth!.sessionId,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      return reply.status(200).send({ status: 'PASSWORD_CHANGED_RELOGIN_REQUIRED' });
    },
  );
}
