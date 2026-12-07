import { PolicyEvaluator } from '@boardsync/shared';
import {
  AlertTriangle,
  CalendarClock,
  Kanban,
  ListTree,
  Loader2,
  Plus,
  Trash2,
  UsersRound,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { BlurFade, MagicCard, ShimmerButton } from '../../components/magicui/index.js';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { BUG_LEVEL_GUIDES } from '../../lib/work-item-guide.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { useProjectStore, type ProjectSummary } from '../../stores/project.store.js';
import { toast } from '../../stores/toast.store.js';

interface TeamOption {
  id: string;
  name: string;
  memberCount?: number;
}

export function ProjectsListPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const policy = useAuthStore((s) => s.policy);
  const { projects, fetchProjects, setActiveProject } = useProjectStore();

  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [teamId, setTeamId] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultBugMode, setDefaultBugMode] = useState<'TASK_LEVEL' | 'STORY_LEVEL'>('TASK_LEVEL');
  const [syncTeamMembers, setSyncTeamMembers] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedTeamObj = teams.find((tm) => tm.id === teamId);

  const canCreateProject =
    PolicyEvaluator.hasPermission(policy, 'project.create') ||
    Array.from(policy.projectPolicies.values()).some((p) => p.permissions.has('project.create'));

  useEffect(() => {
    void fetchProjects();
    void apiRequest<{ teams: TeamOption[] }>('/api/v1/teams')
      .then((res) => {
        setTeams(res.teams);
        if (res.teams[0]) setTeamId(res.teams[0].id);
      })
      .catch(() => undefined);
  }, [fetchProjects]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ project?: { syncedMemberCount?: number } }>(
        '/api/v1/projects',
        {
          method: 'POST',
          body: JSON.stringify({
            teamId,
            projectKey,
            name,
            description,
            defaultBugMode,
            syncTeamMembers,
          }),
        },
      );
      setShowCreate(false);
      const syncedCount = res.project?.syncedMemberCount ?? 0;
      toast.success(
        isTh ? 'สร้างโปรเจกต์ใหม่เรียบร้อยแล้ว' : 'Project created',
        syncedCount > 0
          ? isTh
            ? `[${projectKey}] ${name} • เพิ่มสมาชิกจากทีมอัตโนมัติ ${syncedCount} คน`
            : `[${projectKey}] ${name} • Auto-synced ${syncedCount} team member(s)`
          : `[${projectKey}] ${name}`,
      );
      setProjectKey('');
      setName('');
      setDescription('');
      await fetchProjects();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to create project.';
      setError(msg);
      toast.error(isTh ? 'สร้างโปรเจกต์ไม่สำเร็จ' : 'Failed to create project', msg);
    }
  };

  const handleDeleteProject = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/v1/projects/${deleteTarget.id}`, { method: 'DELETE' });
      const deletedTitle = `[${deleteTarget.projectKey}] ${deleteTarget.name}`;
      setDeleteTarget(null);
      await fetchProjects();
      toast.success(isTh ? 'ลบโปรเจกต์เรียบร้อยแล้ว' : 'Project deleted', deletedTitle);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to delete project.';
      toast.error(isTh ? 'ลบโปรเจกต์ไม่สำเร็จ' : 'Failed to delete project', msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <BlurFade delay={20} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
            {t('projects.title')}
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            {isTh
              ? 'เลือกโปรเจกต์เพื่อเข้าสู่บอร์ด Kanban, Backlog, Sprint Capacity หรือจัดการสมาชิก'
              : 'Select a project to open its Kanban board, Backlog, Sprint Capacity, or members.'}
          </p>
        </div>
        {canCreateProject && (
          <ShimmerButton
            data-testid="project-create-open-button"
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="h-9 px-4 text-xs"
          >
            <Plus className="h-4 w-4" />
            {t('projects.createBtn')}
          </ShimmerButton>
        )}
      </BlurFade>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="surface-card space-y-4 rounded-2xl p-5"
        >
          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('projects.team')}
              </label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                required
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              >
                {teams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.name}
                    {typeof tm.memberCount === 'number'
                      ? isTh
                        ? ` (${tm.memberCount} คน)`
                        : ` (${tm.memberCount} members)`
                      : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('projects.key')}
              </label>
              <input
                data-testid="project-create-key-input"
                type="text"
                required
                value={projectKey}
                onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
                placeholder="WEB"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('projects.bugMode')}
              </label>
              <select
                value={defaultBugMode}
                onChange={(e) => setDefaultBugMode(e.target.value as 'TASK_LEVEL' | 'STORY_LEVEL')}
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              >
                <option value="TASK_LEVEL">
                  {isTh
                    ? 'TASK_LEVEL (บั๊กทั่วไป — ชั่วโมง/บอร์ด)'
                    : 'TASK_LEVEL (Standard Bug — Hours / Board)'}
                </option>
                <option value="STORY_LEVEL">
                  {isTh
                    ? 'STORY_LEVEL (บั๊กใหญ่ — Story Points/แตก Task)'
                    : 'STORY_LEVEL (Major Bug — Story Points / Split Tasks)'}
                </option>
              </select>
              <p className="mt-1 text-xs text-zinc-500">
                {isTh
                  ? BUG_LEVEL_GUIDES[defaultBugMode].descTh
                  : BUG_LEVEL_GUIDES[defaultBugMode].descEn}
              </p>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-900 dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={syncTeamMembers}
              onChange={(e) => setSyncTeamMembers(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 text-cerulean-600"
            />
            <span>
              {isTh
                ? 'ดึงสมาชิกทั้งหมดในทีมเจ้าของเข้าโปรเจกต์นี้ทันที'
                : 'Auto-add all members of the owner team to this project'}
              {selectedTeamObj && typeof selectedTeamObj.memberCount === 'number'
                ? isTh
                  ? ` (${selectedTeamObj.name}: ${selectedTeamObj.memberCount} คน)`
                  : ` (${selectedTeamObj.name}: ${selectedTeamObj.memberCount} members)`
                : ''}
            </span>
          </label>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t('projects.name')}
            </label>
            <input
              data-testid="project-create-name-input"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t('projects.description')}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-zinc-200 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {t('app.cancel')}
            </button>
            <ShimmerButton
              data-testid="project-create-submit-button"
              type="submit"
              className="px-4 py-2 text-sm"
            >
              {t('app.create')}
            </ShimmerButton>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {projects.map((p, idx) => {
          const canDeleteThisProject = PolicyEvaluator.hasPermission(
            policy,
            'project.delete',
            p.id,
          );
          return (
            <BlurFade key={p.id} delay={Math.min(idx * 45, 240)}>
              <MagicCard className="h-full p-5" gradientColor="rgba(0, 114, 206, 0.09)">
                <div className="flex h-full flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-lg bg-cerulean-600 px-2.5 py-0.5 font-mono text-xs font-bold tracking-wide text-white dark:bg-cerulean-600 dark:text-white">
                        {p.projectKey}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {p.roleName && (
                          <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            {p.roleName}
                          </span>
                        )}
                        {canDeleteThisProject && (
                          <button
                            data-testid="project-delete-open-button"
                            type="button"
                            title={isTh ? 'ลบโปรเจกต์นี้' : 'Delete this project'}
                            onClick={() => setDeleteTarget(p)}
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <h2 className="mt-3 truncate text-base font-bold tracking-[-0.015em] text-zinc-950 dark:text-white">
                      {p.name}
                    </h2>
                    <p className="mt-1 line-clamp-2 min-h-[34px] text-xs leading-relaxed text-zinc-500">
                      {p.description ||
                        (isTh ? `ทีมเจ้าของ: ${p.teamName}` : `Owner team: ${p.teamName}`)}
                    </p>
                  </div>

                  <div className="mt-4 space-y-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                    <div className="text-[11px] font-medium text-zinc-400">
                      {isTh ? `ทีม: ${p.teamName}` : `Team: ${p.teamName}`}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Link
                        to={`/projects/${p.id}/board`}
                        onClick={() => setActiveProject(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-cerulean-600 px-2.5 py-1 font-semibold text-white transition hover:bg-cerulean-700 dark:bg-cerulean-600 dark:text-white dark:hover:bg-cerulean-500"
                      >
                        <Kanban className="h-3.5 w-3.5" />
                        {isTh ? 'บอร์ด' : 'Board'}
                      </Link>
                      <Link
                        to={`/projects/${p.id}/backlog`}
                        onClick={() => setActiveProject(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                      >
                        <ListTree className="h-3.5 w-3.5" />
                        Backlog
                      </Link>
                      <Link
                        to={`/projects/${p.id}/sprints`}
                        onClick={() => setActiveProject(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        Sprint
                      </Link>
                      <Link
                        to={`/projects/${p.id}/members`}
                        onClick={() => setActiveProject(p.id)}
                        className="ml-auto inline-flex items-center gap-1 font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
                      >
                        <UsersRound className="h-3.5 w-3.5" />
                        {t('nav.members')}
                      </Link>
                    </div>
                  </div>
                </div>
              </MagicCard>
            </BlurFade>
          );
        })}
      </div>

      {/* Centered Animated Delete Project Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setDeleteTarget(null);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-pop w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="p-6">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                    {isTh ? 'ยืนยันการลบโปรเจกต์' : 'Confirm Project Deletion'}
                  </h2>
                  <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-300">
                    {isTh ? 'คุณต้องการลบโปรเจกต์ ' : 'Are you sure you want to delete '}
                    <span className="font-bold text-zinc-950 dark:text-white">
                      [{deleteTarget.projectKey}] {deleteTarget.name}
                    </span>
                    {isTh ? ' ใช่หรือไม่?' : '?'}
                  </p>
                  <p className="mt-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-500 dark:bg-zinc-800/70 dark:text-zinc-400">
                    {isTh ? (
                      <>
                        โปรเจกต์และคำเชิญที่ค้างอยู่จะถูกยกเลิกออกจากพื้นที่ทำงาน และคุณสามารถนำรหัส{' '}
                        <span className="font-mono font-semibold">{deleteTarget.projectKey}</span>{' '}
                        กลับมาสร้างใหม่ได้ทันทีหากสร้างผิด
                      </>
                    ) : (
                      <>
                        This project and pending invitations will be removed from the workspace. You
                        can reuse key{' '}
                        <span className="font-mono font-semibold">{deleteTarget.projectKey}</span>{' '}
                        immediately if needed.
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-100 bg-zinc-50/80 px-6 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/80">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                {t('app.cancel')}
              </button>
              <button
                data-testid="project-delete-confirm-button"
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteProject()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white shadow-2xs transition hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                {deleting
                  ? isTh
                    ? 'กำลังลบ...'
                    : 'Deleting...'
                  : isTh
                    ? 'ยืนยันลบโปรเจกต์'
                    : 'Delete Project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
