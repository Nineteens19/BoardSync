import {
  Building2,
  CheckCircle2,
  FolderKanban,
  Pencil,
  Plus,
  Save,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { toast } from '../../stores/toast.store.js';

interface TeamRow {
  id: string;
  name: string;
  description: string;
  memberCount?: number;
  projectCount?: number;
}

interface TeamMemberRow {
  userId: string;
  displayName: string;
  email: string;
  roleId: string;
  roleName: string;
  joinedAt: string;
}

interface DirectoryUser {
  id: string;
  displayName: string;
  email: string;
}

interface RoleOption {
  id: string;
  name: string;
  scopeType: 'GLOBAL' | 'PROJECT';
}

export function AdminTeamsPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';

  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [teamMembers, setTeamMembers] = useState<TeamMemberRow[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);

  // Create Team modal/form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');

  // Edit Selected Team state
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add Member to Team state
  const [addUserId, setAddUserId] = useState('');
  const [addRoleId, setAddRoleId] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedTeam = teams.find((tm) => tm.id === selectedTeamId) ?? null;

  const loadTeams = useCallback(
    async (preferredTeamId?: string) => {
      const res = await apiRequest<{ teams: TeamRow[] }>('/api/v1/teams');
      setTeams(res.teams);
      const nextId =
        preferredTeamId && res.teams.some((tm) => tm.id === preferredTeamId)
          ? preferredTeamId
          : selectedTeamId && res.teams.some((tm) => tm.id === selectedTeamId)
            ? selectedTeamId
            : (res.teams[0]?.id ?? '');
      setSelectedTeamId(nextId);
    },
    [selectedTeamId],
  );

  const loadTeamMembers = useCallback(async (teamId: string) => {
    if (!teamId) {
      setTeamMembers([]);
      return;
    }
    try {
      const res = await apiRequest<{ members: TeamMemberRow[] }>(
        `/api/v1/teams/${teamId}/members`,
      );
      setTeamMembers(res.members);
    } catch {
      setTeamMembers([]);
    }
  }, []);

  useEffect(() => {
    void loadTeams();
    void Promise.all([
      apiRequest<{ users: DirectoryUser[] }>('/api/v1/users/directory?q='),
      apiRequest<{ roles: RoleOption[] }>('/api/v1/roles'),
    ])
      .then(([uRes, rRes]) => {
        setDirectoryUsers(uRes.users);
        const projectRoles = rRes.roles.filter((r) => r.scopeType === 'PROJECT');
        const list = projectRoles.length > 0 ? projectRoles : rRes.roles;
        setRoles(list);
        if (list[0]) setAddRoleId(list[0].id);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedTeam) {
      setEditName(selectedTeam.name);
      setEditDescription(selectedTeam.description ?? '');
      setConfirmDeleteId(null);
      void loadTeamMembers(selectedTeam.id);
    } else {
      setEditName('');
      setEditDescription('');
      setTeamMembers([]);
    }
  }, [selectedTeam, loadTeamMembers]);

  const handleCreateTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ team: TeamRow }>('/api/v1/teams', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim(), description: newDescription.trim() }),
      });
      setNewName('');
      setNewDescription('');
      setShowCreateForm(false);
      const okMsg = isTh
        ? `สร้างทีม "${res.team.name}" เรียบร้อยแล้ว`
        : `Team "${res.team.name}" created.`;
      setNotice(okMsg);
      toast.success(okMsg);
      await loadTeams(res.team.id);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to create team.';
      setError(msg);
      toast.error(isTh ? 'สร้างทีมไม่สำเร็จ' : 'Failed to create team', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !editName.trim()) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/teams/${selectedTeam.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          description: editDescription.trim(),
        }),
      });
      const okMsg = isTh
        ? `บันทึกการแก้ไขทีม "${editName.trim()}" เรียบร้อยแล้ว`
        : `Team "${editName.trim()}" updated.`;
      setNotice(okMsg);
      toast.success(okMsg);
      await loadTeams(selectedTeam.id);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update team.';
      setError(msg);
      toast.error(isTh ? 'บันทึกไม่สำเร็จ' : 'Failed to update team', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTeam = async (teamId: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/teams/${teamId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      const okMsg = isTh ? 'ลบทีมเรียบร้อยแล้ว' : 'Team deleted.';
      setNotice(okMsg);
      toast.success(okMsg);
      await loadTeams('');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to delete team.';
      setError(msg);
      toast.error(isTh ? 'ลบทีมไม่สำเร็จ' : 'Failed to delete team', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !addUserId || !addRoleId) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/teams/${selectedTeam.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId: addUserId, roleId: addRoleId }),
      });
      setAddUserId('');
      const okMsg = isTh ? 'เพิ่ม/อัปเดตสมาชิกในทีมเรียบร้อยแล้ว' : 'Team member assigned.';
      setNotice(okMsg);
      toast.success(okMsg);
      await Promise.all([loadTeamMembers(selectedTeam.id), loadTeams(selectedTeam.id)]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to assign member.';
      setError(msg);
      toast.error(isTh ? 'เพิ่มสมาชิกไม่สำเร็จ' : 'Failed to assign member', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!selectedTeam) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/teams/${selectedTeam.id}/members/${userId}`, {
        method: 'DELETE',
      });
      const okMsg = isTh ? 'นำสมาชิกออกจากทีมเรียบร้อยแล้ว' : 'Member removed from team.';
      setNotice(okMsg);
      toast.success(okMsg);
      await Promise.all([loadTeamMembers(selectedTeam.id), loadTeams(selectedTeam.id)]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to remove member.';
      setError(msg);
      toast.error(isTh ? 'นำสมาชิกออกไม่สำเร็จ' : 'Failed to remove member', msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('nav.adminTeams')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isTh
              ? 'สร้าง แก้ไข ลบทีม และเพิ่ม/ลดสมาชิกในแต่ละทีมได้จากหน้านี้'
              : 'Create, edit, remove teams, and manage team members from one workspace.'}
          </p>
        </div>

        <button
          data-testid="team-create-open-button"
          type="button"
          onClick={() => {
            setShowCreateForm((v) => !v);
            setError(null);
            setNotice(null);
          }}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
        >
          {showCreateForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showCreateForm
            ? isTh
              ? 'ปิดฟอร์มสร้างทีม'
              : 'Close Form'
            : isTh
              ? 'เพิ่มทีมใหม่'
              : 'Add New Team'}
        </button>
      </div>

      {/* Feedback Alerts */}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}

      {/* Collapsible Create New Team Form */}
      {showCreateForm && (
        <form
          onSubmit={(e) => void handleCreateTeam(e)}
          className="space-y-4 rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm dark:border-indigo-900 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <Building2 className="h-5 w-5 text-indigo-600" />
            {isTh ? 'สร้างทีมใหม่' : 'Create a New Team'}
          </div>

          <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-12">
            <div className="md:col-span-4">
              <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                {isTh ? 'ชื่อทีม *' : 'Team Name *'}
              </label>
              <input
                data-testid="team-create-name-input"
                type="text"
                required
                minLength={2}
                placeholder={isTh ? 'เช่น Web Platform, Mobile Squad' : 'e.g. Web Platform'}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="md:col-span-6">
              <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                {isTh ? 'คำอธิบายหน้าที่ของทีม' : 'Description'}
              </label>
              <input
                type="text"
                placeholder={
                  isTh ? 'ขอบเขตงานหรือโปรเจกต์ที่ทีมนี้ดูแล (ไม่บังคับ)' : 'Team scope (optional)'
                }
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="md:col-span-2">
              <button
                data-testid="team-create-submit-button"
                type="submit"
                disabled={busy}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {t('app.create')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Master-Detail 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Team List (5 cols) */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>
              {isTh ? `รายชื่อทีมทั้งหมด (${teams.length})` : `All Teams (${teams.length})`}
            </span>
            <span>{isTh ? 'คลิกเพื่อแก้ไข' : 'Click to manage'}</span>
          </div>

          {teams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              {isTh
                ? 'ยังไม่มีทีมในระบบ กดปุ่ม "+ เพิ่มทีมใหม่" ด้านบนเพื่อเริ่มต้น'
                : 'No teams yet. Click "Add New Team" above to create one.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {teams.map((tm) => {
                const isSelected = tm.id === selectedTeamId;
                return (
                  <button
                    key={tm.id}
                    type="button"
                    onClick={() => {
                      setSelectedTeamId(tm.id);
                      setError(null);
                      setNotice(null);
                    }}
                    className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/60 shadow-2xs ring-1 ring-indigo-500/20 dark:border-indigo-500 dark:bg-indigo-950/40'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`mt-0.5 rounded-lg p-2.5 ${
                        isSelected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                      }`}
                    >
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-base font-bold text-slate-900 dark:text-white">
                        {tm.name}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                        {tm.description || (isTh ? 'ยังไม่มีคำอธิบายทีม' : 'No description')}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                          <Users className="h-3.5 w-3.5 text-indigo-500" />
                          {tm.memberCount ?? 0} {isTh ? 'คน' : 'members'}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                          <FolderKanban className="h-3.5 w-3.5 text-emerald-500" />
                          {tm.projectCount ?? 0} {isTh ? 'โปรเจกต์' : 'projects'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Edit Team & Manage Members (7 cols) */}
        <div className="space-y-5 lg:col-span-7">
          {selectedTeam ? (
            <>
              {/* Section 1: Edit Team Details & Delete Team */}
              <form
                onSubmit={(e) => void handleUpdateTeam(e)}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                    <Pencil className="h-4 w-4 text-indigo-600" />
                    {isTh ? 'แก้ไขข้อมูลทีม' : 'Edit Team Details'}
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {selectedTeam.projectCount ?? 0} {isTh ? 'โปรเจกต์ในทีมนี้' : 'active projects'}
                  </span>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {isTh ? 'ชื่อทีม' : 'Team Name'}
                    </label>
                    <input
                      data-testid="team-edit-name-input"
                      type="text"
                      required
                      minLength={2}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {isTh ? 'รายละเอียดความรับผิดชอบ' : 'Description'}
                    </label>
                    <textarea
                      rows={3}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder={
                        isTh ? 'อธิบายหน้าที่หรือกลุ่มงานของทีมนี้...' : 'Describe this team...'
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  {confirmDeleteId === selectedTeam.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {isTh ? 'ยืนยันการลบทีมนี้?' : 'Confirm deleting this team?'}
                      </span>
                      <button
                        data-testid="team-delete-confirm-button"
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteTeam(selectedTeam.id)}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        {isTh ? 'ยืนยันลบ' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        {t('app.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      data-testid="team-delete-button"
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedTeam.id)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-rose-200 px-3.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                      {isTh ? 'ลบทีมนี้' : 'Delete Team'}
                    </button>
                  )}

                  <button
                    data-testid="team-edit-save-button"
                    type="submit"
                    disabled={busy}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    {isTh ? 'บันทึกการแก้ไข' : t('app.save')}
                  </button>
                </div>
              </form>

              {/* Section 2: Team Members (Add / Remove) */}
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                    <Users className="h-5 w-5 text-indigo-600" />
                    {isTh
                      ? `สมาชิกในทีม (${teamMembers.length} คน)`
                      : `Team Members (${teamMembers.length})`}
                  </div>
                </div>

                {/* Add Member to Team Form */}
                <form
                  onSubmit={(e) => void handleAddMember(e)}
                  className="grid grid-cols-1 items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="sm:col-span-5">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {isTh ? 'เลือกพนักงานเพื่อเพิ่มเข้าทีม' : 'Select User'}
                    </label>
                    <select
                      required
                      value={addUserId}
                      onChange={(e) => setAddUserId(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="">
                        {isTh ? '— เลือกรายชื่อพนักงาน —' : '— Select User —'}
                      </option>
                      {directoryUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.displayName} ({u.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {isTh ? 'บทบาทในทีม' : 'Role'}
                    </label>
                    <select
                      required
                      value={addRoleId}
                      onChange={(e) => setAddRoleId(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      disabled={busy || !addUserId || !addRoleId}
                      className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <UserPlus className="h-4 w-4" />
                      {isTh ? 'เพิ่มคนเข้าทีม' : 'Add Member'}
                    </button>
                  </div>
                </form>

                {/* Member Rows */}
                {teamMembers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400 dark:border-slate-800">
                    {isTh
                      ? 'ยังไม่มีสมาชิกในทีมนี้ เลือกพนักงานด้านบนเพื่อเพิ่มเข้าทีมได้เลย'
                      : 'No members in this team yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {teamMembers.map((m) => (
                      <div
                        key={m.userId}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {m.displayName}
                          </div>
                          <div className="text-xs text-slate-500">{m.email}</div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="rounded-full bg-indigo-50 px-3 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {m.roleName}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRemoveMember(m.userId)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            {isTh ? 'นำออก' : 'Remove'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              <Building2 className="h-8 w-8 text-slate-300" />
              {isTh
                ? 'เลือกทีมทางด้านซ้ายเพื่อแก้ไขข้อมูล ลบทีม หรือจัดการสมาชิก'
                : 'Select a team on the left to edit details, delete it, or manage members.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
