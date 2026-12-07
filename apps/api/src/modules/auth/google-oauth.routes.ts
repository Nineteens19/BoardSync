import { buildSafeFrontendRedirectUrl } from '@boardsync/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { createAuthGuard } from '../rbac/rbac.guard.js';
import { SESSION_COOKIE_NAME, type AuthService } from './auth.service.js';
import {
  OAUTH_STATE_COOKIE_NAME,
  type GoogleOAuthService,
} from './google-oauth.service.js';

const startQuerySchema = z.object({
  mode: z.enum(['login', 'link']).default('login'),
});

const callbackQuerySchema = z.object({
  code: z.string().max(2048).optional(),
  state: z.string().max(256).optional(),
  error: z.string().max(128).optional(),
});

export async function registerGoogleOAuthRoutes(
  app: FastifyInstance,
  authService: AuthService,
  googleOAuthService: GoogleOAuthService,
  env: AppEnv,
): Promise<void> {
  const requireFullAuth = createAuthGuard(authService);

  // Public provider discovery (US-32: auto-hide Google button when unconfigured)
  app.get(
    '/api/v1/auth/providers',
    {
      config: {
        rateLimit: { max: 60, timeWindow: '1 minute' },
      },
    },
    async (_request, reply) => {
      return reply.status(200).send({
        googleEnabled: googleOAuthService.isEnabled(),
      });
    },
  );

  // Start Google OAuth 2.0 / OIDC + PKCE S256 flow
  app.get(
    '/api/v1/auth/google/start',
    {
      config: {
        rateLimit: { max: 20, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const { mode } = startQuerySchema.parse(request.query);

      if (!googleOAuthService.isEnabled()) {
        return reply.redirect(
          buildSafeFrontendRedirectUrl(env.APP_PUBLIC_BASE_URL, '/login', {
            oauthError: 'provider_not_configured',
          }),
        );
      }

      let linkUserId: string | null = null;
      if (mode === 'link') {
        const rawSession = request.cookies[SESSION_COOKIE_NAME];
        const session = rawSession ? await authService.resolveSession(rawSession) : null;
        if (!session || !session.mfaVerified) {
          return reply.redirect(
            buildSafeFrontendRedirectUrl(env.APP_PUBLIC_BASE_URL, '/login', {
              oauthError: 'auth_required',
            }),
          );
        }
        linkUserId = session.userId;
      }

      const { authorizationUrl, encryptedState } = googleOAuthService.startFlow({
        mode,
        linkUserId,
      });

      reply.setCookie(OAUTH_STATE_COOKIE_NAME, encryptedState, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/api/v1/auth/google',
        maxAge: 300,
      });

      return reply.redirect(authorizationUrl);
    },
  );

  // Google OAuth 2.0 Callback
  app.get(
    '/api/v1/auth/google/callback',
    {
      config: {
        rateLimit: { max: 30, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const query = callbackQuerySchema.parse(request.query);
      const stateCookie = request.cookies[OAUTH_STATE_COOKIE_NAME];

      // Always clear one-time state cookie immediately
      reply.clearCookie(OAUTH_STATE_COOKIE_NAME, { path: '/api/v1/auth/google' });

      const result = await googleOAuthService.handleCallback({
        code: query.code,
        state: query.state,
        oauthError: query.error,
        encryptedStateCookie: stateCookie,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'] ?? 'unknown',
        correlationId: request.id,
      });

      if (result.sessionToken && result.sessionExpiresAt) {
        reply.setCookie(SESSION_COOKIE_NAME, result.sessionToken, {
          httpOnly: true,
          sameSite: 'lax',
          secure: env.COOKIE_SECURE,
          path: '/',
          expires: result.sessionExpiresAt,
        });
      }

      return reply.redirect(result.redirectUrl);
    },
  );

  // Unlink Google Account (US-36, blocked if !hasPassword)
  app.delete(
    '/api/v1/auth/google/link',
    {
      preHandler: [requireFullAuth],
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      await googleOAuthService.unlinkGoogleAccount(request.auth!.userId, {
        organizationId: request.auth!.activeOrganizationId,
        ipAddress: request.ip,
        correlationId: request.id,
      });
      return reply.status(200).send({ status: 'UNLINKED' });
    },
  );
}
