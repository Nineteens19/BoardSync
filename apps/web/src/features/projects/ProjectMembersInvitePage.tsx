import { PolicyEvaluator, type PermissionKey, type VisibilityScope } from '@boardsync/shared';
import { Send, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';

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

export function ProjectMembersInvitePage() {
  const { t } = useTranslation();
  const { projectId = '' } = useParams();
  const policy = useAuthStore((s) => s.policy);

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
    void loadData();
  }, [loadData]);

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
      setMessage('Invitation sent.');
      setSelectedUserId('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send invitation.');
    }
  };

  const handleRevoke = async (invitationId: string) => {
    await apiRequest(`/api/v1/projects/${projectId}/invitations/${invitationId}`, {
      method: 'DELETE',
    });
    await loadData();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="text-xl font-semibold">{t('projects.membersTitle')}</h1>

      {canInvite && (
        <form
          onSubmit={handleInvite}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-sm font-semibold">{t('projects.inviteTitle')}</h2>
          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              {message}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <input
                data-testid="invite-user-search-input"
                type="text"
                placeholder={t('projects.searchUser')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                required
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">-- Select User --</option>
                {directory.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.displayName} ({u.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">{t('projects.selectRole')}</label>
              <select
                data-testid="invite-role-select"
                required
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.visibilityScope})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <button
                data-testid="invite-send-button"
                type="submit"
                disabled={!selectedUserId || !selectedRoleId}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {t('projects.sendInvite')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Members Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Visibility Scope</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {members.map((m) => (
              <tr key={m.userId}>
                <td className="px-4 py-3">
                  <div className="font-medium">{m.displayName}</div>
                  <div className="text-xs text-slate-500">{m.email}</div>
                </td>
                <td className="px-4 py-3">{m.roleName}</td>
                <td className="px-4 py-3">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs dark:bg-slate-800">
                    {m.visibilityScope}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pending Invitations */}
      {canInvite && invitations.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold">{t('projects.pendingInvites')}</h2>
          <div className="space-y-2">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
              >
                <div>
                  <span className="font-semibold">{inv.inviteeName}</span> ({inv.inviteeEmail}) —{' '}
                  <span className="font-medium text-indigo-600 dark:text-indigo-400">
                    {inv.roleName}
                  </span>{' '}
                  • <span className="font-mono">{inv.status}</span>
                </div>
                {inv.status === 'PENDING' && (
                  <button
                    data-testid="invite-revoke-button"
                    type="button"
                    onClick={() => void handleRevoke(inv.id)}
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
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
