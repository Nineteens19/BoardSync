import { PolicyEvaluator, type PermissionKey, type VisibilityScope } from '@boardsync/shared';
import { Building2, Search, Send, Trash2, UserCheck, Users, UsersRound } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { BlurFade, ShimmerButton } from '../../components/magicui/index.js';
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

interface TeamOption {
  id: string;
  name: string;
  memberCount?: number;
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
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [teamOverrideRoleId, setTeamOverrideRoleId] = useState('');
  const [addingTeam, setAddingTeam] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canInvite = PolicyEvaluator.hasPermission(policy, 'project.invite_member', projectId);

  const loadData = useCallback(async () => {
    if (!projectId) return;
    const [mRes, rRes, tRes] = await Promise.all([
      apiRequest<{ members: ProjectMemberRow[] }>(`/api/v1/projects/${projectId}/members`),
      apiRequest<{ roles: RoleItem[] }>('/api/v1/roles'),
      apiRequest<{ teams: TeamOption[] }>('/api/v1/teams').catch(() => ({ teams: [] })),
    ]);
    setMembers(mRes.members);
    setTeams(tRes.teams);
    if (tRes.teams[0] && !selectedTeamId) setSelectedTeamId(tRes.teams[0].id);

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
  }, [projectId, policy, canInvite, selectedRoleId, selectedTeamId]);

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

  const handleAddTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTeamId) return;
    setError(null);
    setMessage(null);
    setAddingTeam(true);
    try {
      const res = await apiRequest<{
        teamName: string;
        addedCount: number;
        skippedCount: number;
        totalTeamMembers: number;
      }>(`/api/v1/projects/${projectId}/members/team`, {
        method: 'POST',
        body: JSON.stringify({
          teamId: selectedTeamId,
          ...(teamOverrideRoleId ? { roleId: teamOverrideRoleId } : {}),
        }),
      });

      if (res.totalTeamMembers === 0) {
        const warnMsg = isTh
          ? `ทีม "${res.teamName}" ยังไม่มีสมาชิก — กรุณาเพิ่มสมาชิกที่หน้าจัดการทีมก่อน`
          : `Team "${res.teamName}" has no members yet.`;
        setError(warnMsg);
        toast.warning(isTh ? 'ทีมนี้ยังไม่มีสมาชิก' : 'Team has no members', warnMsg);
      } else if (res.addedCount === 0) {
        const infoMsg = isTh
          ? `สมาชิกทั้งหมดของทีม "${res.teamName}" (${res.skippedCount} คน) อยู่ในโปรเจกต์นี้แล้ว`
          : `All ${res.skippedCount} members of "${res.teamName}" are already in this project.`;
        setMessage(infoMsg);
        toast.info(isTh ? 'สมาชิกครบแล้ว' : 'Already members', infoMsg);
      } else {
        const okDetail = isTh
          ? `เพิ่มใหม่ ${res.addedCount} คน${res.skippedCount > 0 ? ` (อยู่ในโปรเจกต์แล้ว ${res.skippedCount} คน)` : ''}`
          : `Added ${res.addedCount} member(s)${res.skippedCount > 0 ? ` (${res.skippedCount} already present)` : ''}`;
        setMessage(
          isTh
            ? `เพิ่มสมาชิกจากทีม "${res.teamName}" เรียบร้อยแล้ว — ${okDetail}`
            : `Added team "${res.teamName}" — ${okDetail}`,
        );
        toast.success(
          isTh ? `เพิ่มสมาชิกยกทีม "${res.teamName}" เรียบร้อยแล้ว` : `Added team "${res.teamName}"`,
          okDetail,
        );
      }
      await loadData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to add team members.';
      setError(msg);
      toast.error(isTh ? 'เพิ่มสมาชิกยกทีมไม่สำเร็จ' : 'Failed to add team', msg);
    } finally {
      setAddingTeam(false);
    }
  };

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
      <BlurFade delay={20}>
        <div className="flex items-center gap-2">
          {activeProject && (
            <span className="rounded-lg bg-cerulean-600 px-2.5 py-0.5 font-mono text-xs font-bold text-white dark:bg-cerulean-600 dark:text-white">
              {activeProject.projectKey}
            </span>
          )}
          <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
            {t('projects.membersTitle')}
          </h1>
        </div>
        <p className="mt-0.5 text-xs text-zinc-500">
          {isTh
            ? 'จัดการรายชื่อสมาชิก บทบาท และส่งคำเชิญพนักงานเข้ามาร่วมงานในโปรเจกต์นี้'
            : 'Manage project members, assigned roles, and pending invitations.'}
        </p>
      </BlurFade>

      {canInvite && (
        <div className="space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              {message}
            </div>
          )}

          {/* Card 1: Add Entire Team at once */}
          <form
            onSubmit={(e) => void handleAddTeam(e)}
            className="surface-card space-y-4 rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
                <Building2 className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
                {isTh ? 'เพิ่มสมาชิกยกทีมเข้าโปรเจกต์ (Add Entire Team)' : 'Add Entire Team'}
              </div>
              <span className="text-xs text-zinc-500">
                {isTh
                  ? 'ดึงพนักงานทุกคนในทีมที่เลือกเข้าโปรเจกต์ทันทีในคลิกเดียว'
                  : 'Add all active members of a team to this project in one click.'}
              </span>
            </div>

            <div className="grid grid-cols-1 items-end gap-3.5 md:grid-cols-12">
              <div className="md:col-span-5">
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  {isTh ? 'เลือกทีม' : 'Select Team'}
                </label>
                <select
                  data-testid="invite-team-select"
                  required
                  value={selectedTeamId}
                  onChange={(e) => setSelectedTeamId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                >
                  {teams.length === 0 ? (
                    <option value="">{isTh ? '— ยังไม่มีทีมในระบบ —' : '— No teams —'}</option>
                  ) : (
                    teams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name} ({tm.memberCount ?? 0} {isTh ? 'คน' : 'members'})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  {isTh ? 'บทบาทในโปรเจกต์นี้' : 'Project Role'}
                </label>
                <select
                  value={teamOverrideRoleId}
                  onChange={(e) => setTeamOverrideRoleId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                >
                  <option value="">
                    {isTh
                      ? '— ใช้บทบาทเดิมของแต่ละคนในทีม (แนะนำ) —'
                      : '— Keep each member’s Team Role (Recommended) —'}
                  </option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({formatVisibilityLabel(r.visibilityScope, isTh)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <ShimmerButton
                  data-testid="invite-team-submit-button"
                  type="submit"
                  disabled={addingTeam || !selectedTeamId}
                  className="h-10 w-full px-4 text-xs"
                >
                  <Users className="h-4 w-4" />
                  {addingTeam
                    ? isTh
                      ? 'กำลังเพิ่ม...'
                      : 'Adding...'
                    : isTh
                      ? 'เพิ่มยกทีมเข้าโปรเจกต์'
                      : 'Add Whole Team'}
                </ShimmerButton>
              </div>
            </div>
          </form>

          {/* Card 2: Invite Individual Member (for cross-team / ad-hoc collaborators) */}
          <form
            onSubmit={handleInvite}
            className="surface-card space-y-4 rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
                <UsersRound className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
                {t('projects.inviteTitle')}
              </div>
              <span className="text-xs text-zinc-400">
                {isTh
                  ? 'สำหรับเชิญพนักงานนอกทีมหรือผู้ช่วยเฉพาะกิจเป็นรายคน'
                  : 'For inviting individual cross-team collaborators'}
              </span>
            </div>

            {/* Evenly aligned 12-column grid with matching labels and h-10 controls */}
            <div className="grid grid-cols-1 items-end gap-3.5 md:grid-cols-12">
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {isTh ? 'ค้นหาพนักงาน' : 'Filter Directory'}
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    data-testid="invite-user-search-input"
                    type="text"
                    placeholder={t('projects.searchUser')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-9 pr-3 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                  />
                </div>
              </div>

              <div className="md:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {isTh ? 'เลือกผู้ใช้งานที่จะเชิญ' : 'Select User'}
                </label>
                <select
                  required
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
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
                <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t('projects.selectRole')}
                </label>
                <select
                  data-testid="invite-role-select"
                  required
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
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
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-cerulean-600 bg-white px-4 text-xs font-semibold text-cerulean-700 shadow-2xs transition hover:bg-cerulean-50 disabled:opacity-50 dark:border-cerulean-400 dark:bg-zinc-900 dark:text-cerulean-300 dark:hover:bg-cerulean-950/40"
                >
                  <Send className="h-3.5 w-3.5" />
                  {t('projects.sendInvite')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Members Table */}
      <div className="surface-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs font-bold text-zinc-800 dark:text-zinc-100">
            <UserCheck className="h-4 w-4 text-emerald-600" />
            {isTh ? `สมาชิกปัจจุบัน (${members.length} คน)` : `Active Members (${members.length})`}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
              <tr>
                <th className="px-5 py-3">{isTh ? 'สมาชิก' : 'Member'}</th>
                <th className="px-5 py-3">{isTh ? 'บทบาท (Role)' : 'Role'}</th>
                <th className="px-5 py-3">{isTh ? 'ขอบเขตการมองเห็น' : 'Visibility Scope'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {members.map((m) => (
                <tr key={m.userId} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                  <td className="px-5 py-3">
                    <div className="font-semibold text-zinc-950 dark:text-white">
                      {m.displayName}
                    </div>
                    <div className="text-[11px] text-zinc-500">{m.email}</div>
                  </td>
                  <td className="px-5 py-3 font-medium text-zinc-700 dark:text-zinc-200">
                    {m.roleName}
                  </td>
                  <td className="px-5 py-3">
                    <span className="inline-flex rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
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
        <div className="surface-card rounded-2xl p-5">
          <h2 className="mb-3 text-xs font-bold text-zinc-800 dark:text-zinc-100">
            {t('projects.pendingInvites')}
          </h2>
          <div className="space-y-2">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 px-3.5 py-2.5 text-xs dark:border-zinc-800"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-zinc-950 dark:text-white">
                    {inv.inviteeName}
                  </span>{' '}
                  <span className="text-zinc-500">({inv.inviteeEmail})</span> —{' '}
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {inv.roleName}
                  </span>{' '}
                  • <span className="font-mono text-[11px] text-zinc-500">{inv.status}</span>
                </div>
                {inv.status === 'PENDING' && (
                  <button
                    data-testid="invite-revoke-button"
                    type="button"
                    onClick={() => void handleRevoke(inv.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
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
