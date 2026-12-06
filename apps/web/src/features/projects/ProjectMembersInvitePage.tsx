import { PolicyEvaluator, type PermissionKey, type VisibilityScope } from '@boardsync/shared';
import { Search, Send, Trash2, UserCheck, UsersRound } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { useProjectStore } from '../../stores/project.store.js';
import { toast } from '../../stores/toast.store.js';

interface ProjectMemberRow {
  userId: string;
  displayName: string;
  email: string;
  roleId: string;
  roleName: string;
  visibilityScope: string;
}

interface InvitationRow {
  id: string;
  inviteeName: string;
  inviteeEmail: string;
  roleName: string;
  status: string;
  expiresAt: string;
}

interface DirectoryUser {
  id: string;
  displayName: string;
  email: string;
}

interface RoleItem {
  id: string;
  name: string;
  scopeType: 'GLOBAL' | 'PROJECT';
  visibilityScope: Exclude<VisibilityScope, 'NONE'>;
  permissions: PermissionKey[];
}

function formatVisibilityLabel(scope: string, isTh: boolean): string {
  if (scope === 'OWN_ONLY') return isTh ? 'เฉพาะงานของตนเอง' : 'Own Work Only';
  if (scope === 'TEAM_ONLY') return isTh ? 'ทั้งทีม / โปรเจกต์นี้' : 'Team / Project';
  if (scope === 'ALL_TEAMS') return isTh ? 'ภาพรวมข้ามทุกทีม' : 'All Teams';
  return scope;
}

export function ProjectMembersInvitePage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const { projectId = '' } = useParams();
  const policy = useAuthStore((s) => s.policy);
  const { projects, setActiveProject } = useProjectStore();
  const activeProject = projects.find((p) => p.id === projectId);

  const [members, setMembers] = useState<ProjectMemberRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canInvite = PolicyEvaluator.hasPermission(policy, 'project.invite_member', projectId);

  const loadData = useCallback(async () => {
    if (!projectId) return;
    const [mRes, rRes] = await Promise.all([
      apiRequest<{ members: ProjectMemberRow[] }>(`/api/v1/projects/${projectId}/members`),
      apiRequest<{ roles: RoleItem[] }>('/api/v1/roles'),
    ]);
    setMembers(mRes.members);
    const assignable = rRes.roles.filter(
      (r) =>
        r.scopeType === 'PROJECT' &&
        PolicyEvaluator.canAssignRole(policy, r.permissions, r.visibilityScope, projectId),
    );
    setRoles(assignable);
    if (assignable[0] && !selectedRoleId) setSelectedRoleId(assignable[0].id);

    if (canInvite) {
      const invRes = await apiRequest<{ invitations: InvitationRow[] }>(
        `/api/v1/projects/${projectId}/invitations`,
      );
      setInvitations(invRes.invitations);
    }
  }, [projectId, policy, canInvite, selectedRoleId]);

  useEffect(() => {
    if (projectId) setActiveProject(projectId);
    void loadData();
  }, [projectId, setActiveProject, loadData]);

  useEffect(() => {
    if (!canInvite) return;
    void apiRequest<{ users: DirectoryUser[] }>(
      `/api/v1/users/directory?q=${encodeURIComponent(searchQuery)}`,
    )
      .then((res) => setDirectory(res.users))
      .catch(() => undefined);
  }, [searchQuery, canInvite]);

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest(`/api/v1/projects/${projectId}/invitations`, {
        method: 'POST',
        body: JSON.stringify({
          inviteeUserId: selectedUserId,
          roleId: selectedRoleId,
          expiresInDays: 7,
        }),
      });
      const okMsg = isTh ? 'ส่งคำเชิญเข้าโปรเจกต์เรียบร้อยแล้ว' : 'Invitation sent.';
      setMessage(okMsg);
      toast.success(okMsg);
      setSelectedUserId('');
      await loadData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to send invitation.';
      setError(msg);
      toast.error(isTh ? 'ส่งคำเชิญไม่สำเร็จ' : 'Failed to send invitation', msg);
    }
  };

  const handleRevoke = async (invitationId: string) => {
    try {
      await apiRequest(`/api/v1/projects/${projectId}/invitations/${invitationId}`, {
        method: 'DELETE',
      });
      toast.success(isTh ? 'ยกเลิกคำเชิญเรียบร้อยแล้ว' : 'Invitation revoked.');
      await loadData();
    } catch (err) {
      toast.error(
        isTh ? 'ยกเลิกคำเชิญไม่สำเร็จ' : 'Failed to revoke invitation',
        err instanceof Error ? err.message : undefined,
      );
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div>
        <div className="flex items-center gap-2">
          {activeProject && (
            <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              {activeProject.projectKey}
            </span>
          )}
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('projects.membersTitle')}
          </h1>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          {isTh
            ? 'จัดการรายชื่อสมาชิก บทบาท และส่งคำเชิญพนักงานเข้ามาร่วมงานในโปรเจกต์นี้'
            : 'Manage project members, assigned roles, and pending invitations.'}
        </p>
      </div>

      {canInvite && (
        <form
          onSubmit={handleInvite}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <UsersRound className="h-4 w-4 text-indigo-600" />
            {t('projects.inviteTitle')}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              {message}
            </div>
          )}

          {/* Evenly aligned 2x2 / 4-column grid with matching labels and h-10 controls */}
          <div className="grid grid-cols-1 items-end gap-3.5 md:grid-cols-12">
            <div className="md:col-span-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                {isTh ? 'ค้นหาพนักงาน' : 'Filter Directory'}
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  data-testid="invite-user-search-input"
                  type="text"
                  placeholder={t('projects.searchUser')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="md:col-span-4">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                {isTh ? 'เลือกผู้ใช้งานที่จะเชิญ' : 'Select User'}
              </label>
              <select
                required
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">
                  {isTh ? '— เลือกรายชื่อพนักงาน —' : '— Select User —'}
                </option>
                {directory.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.displayName} ({u.email})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('projects.selectRole')}
              </label>
              <select
                data-testid="invite-role-select"
                required
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({formatVisibilityLabel(r.visibilityScope, isTh)})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                data-testid="invite-send-button"
                type="submit"
                disabled={!selectedUserId || !selectedRoleId}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {t('projects.sendInvite')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Members Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
            <UserCheck className="h-4 w-4 text-emerald-600" />
            {isTh ? `สมาชิกปัจจุบัน (${members.length} คน)` : `Active Members (${members.length})`}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
              <tr>
                <th className="px-5 py-3">{isTh ? 'สมาชิก' : 'Member'}</th>
                <th className="px-5 py-3">{isTh ? 'บทบาท (Role)' : 'Role'}</th>
                <th className="px-5 py-3">{isTh ? 'ขอบเขตการมองเห็น' : 'Visibility Scope'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {members.map((m) => (
                <tr key={m.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="px-5 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {m.displayName}
                    </div>
                    <div className="text-[11px] text-slate-500">{m.email}</div>
                  </td>
                  <td className="px-5 py-3 font-medium text-slate-700 dark:text-slate-200">
                    {m.roleName}
                  </td>
                  <td className="px-5 py-3">
                    <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {formatVisibilityLabel(m.visibilityScope, isTh)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Invitations */}
      {canInvite && invitations.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-xs font-bold text-slate-800 dark:text-slate-100">
            {t('projects.pendingInvites')}
          </h2>
          <div className="space-y-2">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {inv.inviteeName}
                  </span>{' '}
                  <span className="text-slate-500">({inv.inviteeEmail})</span> —{' '}
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                    {inv.roleName}
                  </span>{' '}
                  • <span className="font-mono text-[11px] text-slate-500">{inv.status}</span>
                </div>
                {inv.status === 'PENDING' && (
                  <button
                    data-testid="invite-revoke-button"
                    type="button"
                    onClick={() => void handleRevoke(inv.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('projects.revoke')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
