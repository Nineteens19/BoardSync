import {
  PolicyEvaluator,
  type EffectivePolicy,
  type OrgRole,
  type OrganizationSummaryDTO,
  type RoleAssignment,
} from '@boardsync/shared';
import { create } from 'zustand';
import i18n from '../i18n/index.js';
import { apiRequest } from '../lib/api-client.js';
import { useProjectStore } from './project.store.js';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  locale: 'th' | 'en';
  defaultDailyHours: number;
  isActive: boolean;
  mfaEnabled: boolean;
  isGlobalAdmin: boolean;
  isPlatformAdmin: boolean;
  activeOrganizationId: string | null;
  activeOrgRole: OrgRole | null;
  organizations: OrganizationSummaryDTO[];
  hasPassword: boolean;
  googleLinked?: boolean;
  googleEmail?: string | null;
  assignments: RoleAssignment[];
}

export interface PendingInvitation {
  id: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  roleId: string;
  roleName: string;
  inviterName: string;
  status: string;
  expiresAt: string;
}

interface AuthStoreState {
  user: AuthUser | null;
  policy: EffectivePolicy;
  mfaVerified: boolean;
  mfaStep: 'NONE' | 'ENROLL_REQUIRED' | 'VERIFY_REQUIRED';
  isInitialized: boolean;
  pendingInvitations: PendingInvitation[];
  fetchMe: () => Promise<void>;
  login: (email: string, password: string) => Promise<'AUTHENTICATED' | 'MFA_ENROLLMENT_REQUIRED' | 'MFA_VERIFICATION_REQUIRED'>;
  logout: () => Promise<void>;
  fetchPendingInvitations: () => Promise<void>;
  respondInvitation: (invitationId: string, decision: 'ACCEPTED' | 'DECLINED') => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  setLocale: (locale: 'th' | 'en') => Promise<void>;
}

const emptyPolicy = PolicyEvaluator.resolveEffectivePolicy([]);

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  user: null,
  policy: emptyPolicy,
  mfaVerified: false,
  mfaStep: 'NONE',
  isInitialized: false,
  pendingInvitations: [],

  fetchMe: async () => {
    try {
      const res = await apiRequest<{ mfaVerified: boolean; user: AuthUser }>('/api/v1/auth/me');
      const policy = PolicyEvaluator.resolveEffectivePolicy(res.user.assignments, {
        isPlatformAdmin: Boolean(res.user.isPlatformAdmin),
        activeOrgRole: res.user.activeOrgRole ?? null,
      });
      const mfaStep = res.mfaVerified
        ? 'NONE'
        : (res.user.isGlobalAdmin ||
              res.user.isPlatformAdmin ||
              res.user.activeOrgRole === 'ORG_ADMIN') &&
            !res.user.mfaEnabled
          ? 'ENROLL_REQUIRED'
          : 'VERIFY_REQUIRED';

      await i18n.changeLanguage(res.user.locale);
      window.localStorage.setItem('boardsync_locale', res.user.locale);

      set({
        user: res.user,
        policy,
        mfaVerified: res.mfaVerified,
        mfaStep,
        isInitialized: true,
      });

      if (res.mfaVerified) {
        await get().fetchPendingInvitations();
      }
    } catch {
      set({
        user: null,
        policy: emptyPolicy,
        mfaVerified: false,
        mfaStep: 'NONE',
        isInitialized: true,
        pendingInvitations: [],
      });
    }
  },

  login: async (email, password) => {
    const res = await apiRequest<{
      status: 'AUTHENTICATED' | 'MFA_ENROLLMENT_REQUIRED' | 'MFA_VERIFICATION_REQUIRED';
      user: AuthUser;
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    const policy = PolicyEvaluator.resolveEffectivePolicy(res.user.assignments, {
      isPlatformAdmin: Boolean(res.user.isPlatformAdmin),
      activeOrgRole: res.user.activeOrgRole ?? null,
    });
    const mfaVerified = res.status === 'AUTHENTICATED';
    const mfaStep =
      res.status === 'MFA_ENROLLMENT_REQUIRED'
        ? 'ENROLL_REQUIRED'
        : res.status === 'MFA_VERIFICATION_REQUIRED'
          ? 'VERIFY_REQUIRED'
          : 'NONE';

    await i18n.changeLanguage(res.user.locale);
    window.localStorage.setItem('boardsync_locale', res.user.locale);

    set({
      user: res.user,
      policy,
      mfaVerified,
      mfaStep,
      isInitialized: true,
    });

    if (mfaVerified) {
      await get().fetchPendingInvitations();
    }

    return res.status;
  },

  logout: async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      useProjectStore.getState().resetProjects();
      set({
        user: null,
        policy: emptyPolicy,
        mfaVerified: false,
        mfaStep: 'NONE',
        pendingInvitations: [],
      });
    }
  },

  switchOrganization: async (organizationId) => {
    await apiRequest('/api/v1/organizations/switch', {
      method: 'POST',
      body: JSON.stringify({ organizationId }),
    });
    useProjectStore.getState().resetProjects();
    await get().fetchMe();
    await useProjectStore.getState().fetchProjects();
  },

  fetchPendingInvitations: async () => {
    try {
      const res = await apiRequest<{ invitations: PendingInvitation[] }>('/api/v1/invitations/me');
      set({ pendingInvitations: res.invitations });
    } catch {
      // Ignore if unauthenticated
    }
  },

  respondInvitation: async (invitationId, decision) => {
    await apiRequest(`/api/v1/invitations/${invitationId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    await get().fetchMe();
  },

  setLocale: async (locale) => {
    await i18n.changeLanguage(locale);
    window.localStorage.setItem('boardsync_locale', locale);
    const { user, mfaVerified } = get();
    if (user && mfaVerified) {
      await apiRequest('/api/v1/auth/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ locale }),
      });
      set({ user: { ...user, locale } });
    }
  },
}));
