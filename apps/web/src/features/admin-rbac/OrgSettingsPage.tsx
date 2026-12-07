import { PolicyEvaluator, type OrgRole } from '@boardsync/shared';
import {
  Building2,
  FolderKanban,
  Globe,
  Mail,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { toast } from '../../stores/toast.store.js';

interface OrgDetails {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED';
  maxUsers: number;
  maxProjects: number;
  activeUsersCount: number;
  activeProjectsCount: number;
  googleAutoJoinEnabled: boolean;
  googleAllowedDomains: string[];
  createdAt: string;
}

interface OrgMember {
  userId: string;
  displayName: string;
  email: string;
  orgRole: OrgRole;
  status: 'ACTIVE' | 'SUSPENDED';
  isPlatformAdmin: boolean;
  joinedAt: string;
}

interface OrgInvitation {
  id: string;
  organizationId: string;
  inviteeEmail: string;
  orgRole: OrgRole;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export function OrgSettingsPage() {
  const { t, i18n } = useTranslation();
  const { user, policy } = useAuthStore();
  const isTh = i18n.language === 'th';

  const canManageSettings = PolicyEvaluator.hasPermission(policy, 'org.manage_settings');
  const canManageMembers = PolicyEvaluator.hasPermission(policy, 'org.manage_members');

  const [org, setOrg] = useState<OrgDetails | null>(null);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [invitations, setInvitations] = useState<OrgInvitation[]>([]);
  const [loading, setLoading] = useState(true);

  // Google policy form state
  const [autoJoinEnabled, setAutoJoinEnabled] = useState(false);
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [newDomain, setNewDomain] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>('ORG_MEMBER');
  const [inviting, setInviting] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [orgRes, memRes] = await Promise.all([
        canManageSettings
          ? apiRequest<{ organization: OrgDetails }>('/api/v1/organizations/current')
          : Promise.resolve(null),
        canManageMembers
          ? apiRequest<{ members: OrgMember[]; invitations: OrgInvitation[] }>(
              '/api/v1/organizations/current/members',
            )
          : Promise.resolve(null),
      ]);
      if (orgRes?.organization) {
        setOrg(orgRes.organization);
        setAutoJoinEnabled(orgRes.organization.googleAutoJoinEnabled);
        setAllowedDomains(orgRes.organization.googleAllowedDomains);
      }
      if (memRes) {
        setMembers(memRes.members);
        setInvitations(memRes.invitations);
      }
    } catch (err) {
      toast.error(
        isTh ? 'ไม่สามารถโหลดข้อมูลองค์กรได้' : 'Failed to load organization settings',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setLoading(false);
    }
  }, [canManageSettings, canManageMembers, isTh]);

  useEffect(() => {
    if (canManageSettings || canManageMembers) {
      void loadData();
    } else {
      setLoading(false);
    }
  }, [canManageSettings, canManageMembers, user?.activeOrganizationId, loadData]);

  if (!canManageSettings && !canManageMembers) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center dark:border-rose-900/60 dark:bg-rose-950/30">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-400" />
        <h2 className="mt-3 text-base font-bold text-rose-900 dark:text-rose-200">
          {isTh ? 'จำกัดสิทธิ์เฉพาะผู้ดูแลองค์กร (Org Admin)' : 'Organization Admin Access Required'}
        </h2>
      </div>
    );
  }

  function handleAddDomain() {
    const clean = newDomain.trim().toLowerCase().replace(/^@/, '');
    if (!clean) return;
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(clean)) {
      toast.error(
        isTh ? 'รูปแบบโดเมนไม่ถูกต้อง' : 'Invalid domain format',
        isTh ? 'กรุณากรอกเช่น company.com' : 'Please enter a valid domain like company.com',
      );
      return;
    }
    if (!allowedDomains.includes(clean)) {
      setAllowedDomains((prev) => [...prev, clean]);
    }
    setNewDomain('');
  }

  async function handleSaveGooglePolicy() {
    setSavingPolicy(true);
    try {
      const res = await apiRequest<{ organization: OrgDetails }>(
        '/api/v1/organizations/current/google-policy',
        {
          method: 'PATCH',
          body: JSON.stringify({
            googleAutoJoinEnabled: autoJoinEnabled,
            googleAllowedDomains: allowedDomains,
          }),
        },
      );
      setOrg(res.organization);
      setAllowedDomains(res.organization.googleAllowedDomains);
      toast.success(
        isTh ? 'บันทึกนโยบาย Google Login เรียบร้อยแล้ว' : 'Google sign-in policy saved',
      );
    } catch (err) {
      toast.error(
        isTh ? 'บันทึกนโยบายไม่สำเร็จ' : 'Failed to save Google policy',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleInviteMember(e: FormEvent) {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await apiRequest<{ outcome: 'ADDED' | 'INVITED'; email: string }>(
        '/api/v1/organizations/current/members',
        {
          method: 'POST',
          body: JSON.stringify({
            email: inviteEmail.trim().toLowerCase(),
            orgRole: inviteRole,
          }),
        },
      );
      toast.success(
        res.outcome === 'ADDED'
          ? isTh
            ? 'เพิ่มสมาชิกเข้าองค์กรแล้ว'
            : 'Member added to organization'
          : isTh
            ? 'ส่งคำเชิญเข้าองค์กรเรียบร้อยแล้ว'
            : 'Organization invitation created',
        res.email,
      );
      setInviteEmail('');
      await loadData();
    } catch (err) {
      toast.error(
        isTh ? 'เชิญสมาชิกไม่สำเร็จ' : 'Failed to invite member',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setInviting(false);
    }
  }

  async function handleUpdateMember(
    member: OrgMember,
    patch: { orgRole?: OrgRole; status?: 'ACTIVE' | 'SUSPENDED' },
  ) {
    setBusyUserId(member.userId);
    try {
      await apiRequest(`/api/v1/organizations/current/members/${member.userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      toast.success(isTh ? 'อัปเดตสิทธิ์สมาชิกแล้ว' : 'Member updated', member.displayName);
      await loadData();
    } catch (err) {
      toast.error(
        isTh ? 'ไม่สามารถอัปเดตสมาชิกได้' : 'Failed to update member',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleRemoveMember(member: OrgMember) {
    setBusyUserId(member.userId);
    try {
      await apiRequest(`/api/v1/organizations/current/members/${member.userId}`, {
        method: 'DELETE',
      });
      toast.success(isTh ? 'นำสมาชิกออกจากองค์กรแล้ว' : 'Member removed', member.displayName);
      await loadData();
    } catch (err) {
      toast.error(
        isTh ? 'ไม่สามารถนำสมาชิกออกได้' : 'Failed to remove member',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleRevokeInvitation(invitationId: string) {
    try {
      await apiRequest(`/api/v1/organizations/current/invitations/${invitationId}`, {
        method: 'DELETE',
      });
      toast.info(isTh ? 'ยกเลิกคำเชิญเรียบร้อยแล้ว' : 'Invitation revoked');
      await loadData();
    } catch (err) {
      toast.error(
        isTh ? 'ยกเลิกคำเชิญไม่สำเร็จ' : 'Failed to revoke invitation',
        err instanceof Error ? err.message : undefined,
      );
    }
  }

  const userPct = org
    ? Math.min(100, Math.round((org.activeUsersCount / Math.max(1, org.maxUsers)) * 100))
    : 0;
  const projPct = org
    ? Math.min(100, Math.round((org.activeProjectsCount / Math.max(1, org.maxProjects)) * 100))
    : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-cerulean-200 bg-cerulean-50 px-3 py-1 text-xs font-semibold text-cerulean-700 dark:border-cerulean-500/30 dark:bg-cerulean-500/10 dark:text-cerulean-300">
            <Building2 className="h-3.5 w-3.5" />
            <span>{org ? `${org.name} (${org.slug})` : t('org.defaultOrg')}</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            {t('org.settingsTitle')}
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {t('org.settingsSubtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isTh ? 'รีเฟรช' : 'Refresh'}</span>
        </button>
      </div>

      {/* Quotas + Google Policy Grid */}
      {org && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Resource Quotas */}
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
              {t('org.quotasTitle')}
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-700 dark:text-zinc-200">
                    <Users className="h-3.5 w-3.5 text-cerulean-600 dark:text-cerulean-400" />
                    {t('org.usersQuota')}
                  </span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-white">
                    {org.activeUsersCount} / {org.maxUsers} ({userPct}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      userPct >= 100
                        ? 'bg-rose-500'
                        : userPct >= 85
                          ? 'bg-amber-500'
                          : 'bg-cerulean-600'
                    }`}
                    style={{ width: `${userPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-700 dark:text-zinc-200">
                    <FolderKanban className="h-3.5 w-3.5 text-cerulean-600 dark:text-cerulean-400" />
                    {t('org.projectsQuota')}
                  </span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-white">
                    {org.activeProjectsCount} / {org.maxProjects} ({projPct}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      projPct >= 100
                        ? 'bg-rose-500'
                        : projPct >= 85
                          ? 'bg-amber-500'
                          : 'bg-cerulean-600'
                    }`}
                    style={{ width: `${projPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Google Allowed Domains Policy */}
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
                <Globe className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
                <span>{t('org.googlePolicyTitle')}</span>
              </h2>
            </div>

            <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-800/40">
              <input
                data-testid="org-google-autojoin-toggle"
                type="checkbox"
                checked={autoJoinEnabled}
                onChange={(e) => setAutoJoinEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-zinc-300 text-cerulean-600 focus:ring-cerulean-500"
              />
              <div>
                <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                  {t('org.googleAutoJoinLabel')}
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t('org.googleAutoJoinHint')}
                </div>
              </div>
            </label>

            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                {t('org.allowedDomainsLabel')}
              </label>
              <div className="flex gap-2">
                <input
                  data-testid="org-domain-input"
                  type="text"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddDomain();
                    }
                  }}
                  placeholder={t('org.domainPlaceholder')}
                  className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
                <button
                  data-testid="org-add-domain-btn"
                  type="button"
                  onClick={handleAddDomain}
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('org.addDomain')}</span>
                </button>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {allowedDomains.length === 0 ? (
                  <span className="text-[11px] text-zinc-400">{t('org.noDomains')}</span>
                ) : (
                  allowedDomains.map((dom) => (
                    <span
                      key={dom}
                      className="inline-flex items-center gap-1 rounded-full border border-cerulean-200 bg-cerulean-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-cerulean-700 dark:border-cerulean-500/30 dark:bg-cerulean-500/15 dark:text-cerulean-300"
                    >
                      @{dom}
                      <button
                        type="button"
                        onClick={() =>
                          setAllowedDomains((prev) => prev.filter((item) => item !== dom))
                        }
                        className="rounded-full p-0.5 hover:bg-cerulean-200/60 dark:hover:bg-cerulean-500/30"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  data-testid="org-save-google-policy-btn"
                  type="button"
                  disabled={savingPolicy}
                  onClick={() => void handleSaveGooglePolicy()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cerulean-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cerulean-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingPolicy ? t('app.loading') : t('org.savePolicy')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invite / Add Member Card */}
      {canManageMembers && (
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="inline-flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
            <UserPlus className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
            <span>{t('org.inviteMemberTitle')}</span>
          </h2>
          <form
            onSubmit={(e) => void handleInviteMember(e)}
            className="mt-3 flex flex-col gap-3 sm:flex-row"
          >
            <input
              data-testid="org-invite-email-input"
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder={t('org.inviteEmailPlaceholder')}
              className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as OrgRole)}
              className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            >
              <option value="ORG_MEMBER">{t('org.roleOrgMember')}</option>
              <option value="ORG_ADMIN">{t('org.roleOrgAdmin')}</option>
            </select>
            <button
              data-testid="org-invite-submit-btn"
              type="submit"
              disabled={inviting}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cerulean-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cerulean-700 disabled:opacity-50"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>{inviting ? t('app.loading') : t('org.inviteBtn')}</span>
            </button>
          </form>
        </div>
      )}

      {/* Organization Members Table */}
      {canManageMembers && (
        <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="border-b border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
              {t('org.membersTitle')} ({members.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50/70 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/40 dark:text-zinc-400">
                  <th className="px-5 py-2.5">{isTh ? 'ชื่อ / อีเมล' : 'Member'}</th>
                  <th className="px-4 py-2.5">{t('org.inviteRoleLabel')}</th>
                  <th className="px-4 py-2.5">{isTh ? 'สถานะ' : 'Status'}</th>
                  <th className="px-5 py-2.5 text-right">{isTh ? 'การจัดการ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {members.map((m) => (
                  <tr key={m.userId} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-zinc-950 dark:text-white">
                        {m.displayName}
                        {m.isPlatformAdmin && (
                          <span className="ml-2 rounded-full bg-cerulean-100 px-2 py-0.5 text-[10px] font-semibold text-cerulean-700 dark:bg-cerulean-500/20 dark:text-cerulean-300">
                            Super Admin
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500">{m.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        disabled={busyUserId === m.userId}
                        value={m.orgRole}
                        onChange={(e) =>
                          void handleUpdateMember(m, { orgRole: e.target.value as OrgRole })
                        }
                        className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-900 outline-none focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                      >
                        <option value="ORG_MEMBER">{t('org.roleOrgMember')}</option>
                        <option value="ORG_ADMIN">{t('org.roleOrgAdmin')}</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          m.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                        }`}
                      >
                        {m.status === 'ACTIVE' ? t('org.statusActive') : t('org.statusSuspended')}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyUserId === m.userId}
                          onClick={() =>
                            void handleUpdateMember(m, {
                              status: m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                            })
                          }
                          className="rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          {m.status === 'ACTIVE' ? t('platform.suspend') : t('platform.activate')}
                        </button>
                        <button
                          type="button"
                          disabled={busyUserId === m.userId}
                          onClick={() => void handleRemoveMember(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>{t('org.removeMember')}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pending Org Invitations */}
      {canManageMembers && (
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
            {t('org.pendingInvitesTitle')} ({invitations.length})
          </h2>
          {invitations.length === 0 ? (
            <p className="mt-2 text-xs text-zinc-500">{t('org.noPendingInvites')}</p>
          ) : (
            <div className="mt-3 space-y-2">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-800/40"
                >
                  <div>
                    <div className="font-semibold text-zinc-900 dark:text-white">
                      {inv.inviteeEmail}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {inv.orgRole === 'ORG_ADMIN'
                        ? t('org.roleOrgAdmin')
                        : t('org.roleOrgMember')}{' '}
                      • {isTh ? 'หมดอายุ' : 'Expires'}:{' '}
                      {new Date(inv.expiresAt).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeInvitation(inv.id)}
                    className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    {t('projects.revoke')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
