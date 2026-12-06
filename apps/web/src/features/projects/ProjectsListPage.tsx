import { PolicyEvaluator } from '@boardsync/shared';
import { CalendarClock, Kanban, ListTree, Plus, UsersRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { useProjectStore } from '../../stores/project.store.js';
import { toast } from '../../stores/toast.store.js';

interface TeamOption {
  id: string;
  name: string;
  memberCount?: number;
}

export function ProjectsListPage() {
  const { t } = useTranslation();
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
        'สร้างโปรเจกต์ใหม่เรียบร้อยแล้ว',
        syncedCount > 0
          ? `[${projectKey}] ${name} • เพิ่มสมาชิกจากทีมอัตโนมัติ ${syncedCount} คน`
          : `[${projectKey}] ${name}`,
      );
      setProjectKey('');
      setName('');
      setDescription('');
      await fetchProjects();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to create project.';
      setError(msg);
      toast.error('สร้างโปรเจกต์ไม่สำเร็จ', msg);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('projects.title')}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            เลือกโปรเจกต์เพื่อเข้าสู่บอร์ด Kanban, Backlog, Sprint Capacity หรือจัดการสมาชิก
          </p>
        </div>
        {canCreateProject && (
          <button
            data-testid="project-create-open-button"
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            {t('projects.createBtn')}
          </button>
        )}
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">{t('projects.team')}</label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {teams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.name}
                    {typeof tm.memberCount === 'number' ? ` (${tm.memberCount} คน)` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">{t('projects.key')}</label>
              <input
                data-testid="project-create-key-input"
                type="text"
                required
                value={projectKey}
                onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
                placeholder="WEB"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">{t('projects.bugMode')}</label>
              <select
                value={defaultBugMode}
                onChange={(e) => setDefaultBugMode(e.target.value as 'TASK_LEVEL' | 'STORY_LEVEL')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="TASK_LEVEL">TASK_LEVEL (Hours / Capacity)</option>
                <option value="STORY_LEVEL">STORY_LEVEL (Story Points)</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-xs font-medium text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-200">
            <input
              type="checkbox"
              checked={syncTeamMembers}
              onChange={(e) => setSyncTeamMembers(e.target.checked)}
              className="h-4 w-4 rounded border-indigo-300 text-indigo-600"
            />
            <span>
              ดึงสมาชิกทั้งหมดในทีมเจ้าของเข้าโปรเจกต์นี้ทันที
              {selectedTeamObj && typeof selectedTeamObj.memberCount === 'number'
                ? ` (${selectedTeamObj.name}: ${selectedTeamObj.memberCount} คน)`
                : ''}
            </span>
          </label>

          <div>
            <label className="mb-1 block text-xs font-medium">{t('projects.name')}</label>
            <input
              data-testid="project-create-name-input"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">{t('projects.description')}</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
            >
              {t('app.cancel')}
            </button>
            <button
              data-testid="project-create-submit-button"
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              {t('app.create')}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {projects.map((p) => (
          <div
            key={p.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-indigo-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {p.projectKey}
                </span>
                {p.roleName && (
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {p.roleName}
                  </span>
                )}
              </div>
              <h2 className="mt-2.5 truncate text-base font-bold text-slate-900 dark:text-white">
                {p.name}
              </h2>
              <p className="mt-1 line-clamp-2 min-h-[32px] text-xs text-slate-500">
                {p.description || `ทีมเจ้าของ: ${p.teamName}`}
              </p>
            </div>

            <div className="mt-4 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="text-[11px] text-slate-400">ทีม: {p.teamName}</div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Link
                  to={`/projects/${p.id}/board`}
                  onClick={() => setActiveProject(p.id)}
                  className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  <Kanban className="h-3.5 w-3.5" />
                  บอร์ด
                </Link>
                <Link
                  to={`/projects/${p.id}/backlog`}
                  onClick={() => setActiveProject(p.id)}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ListTree className="h-3.5 w-3.5" />
                  Backlog
                </Link>
                <Link
                  to={`/projects/${p.id}/sprints`}
                  onClick={() => setActiveProject(p.id)}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  Sprint
                </Link>
                <Link
                  to={`/projects/${p.id}/members`}
                  onClick={() => setActiveProject(p.id)}
                  className="ml-auto inline-flex items-center gap-1 font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400"
                >
                  <UsersRound className="h-3.5 w-3.5" />
                  {t('nav.members')}
                </Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
