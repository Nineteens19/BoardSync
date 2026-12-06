import { PolicyEvaluator } from '@boardsync/shared';
import { Plus, UsersRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { useProjectStore } from '../../stores/project.store.js';

interface TeamOption {
  id: string;
  name: string;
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
  const [error, setError] = useState<string | null>(null);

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
      await apiRequest('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({ teamId, projectKey, name, description, defaultBugMode }),
      });
      setShowCreate(false);
      setProjectKey('');
      setName('');
      setDescription('');
      await fetchProjects();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create project.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t('projects.title')}</h1>
        {canCreateProject && (
          <button
            data-testid="project-create-open-button"
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {projects.map((p) => (
          <div
            key={p.id}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {p.projectKey}
                </span>
                <h2 className="mt-2 text-base font-semibold">{p.name}</h2>
                <p className="mt-1 text-xs text-slate-500">{p.description || p.teamName}</p>
              </div>
              {p.roleName && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {p.roleName}
                </span>
              )}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <span className="text-slate-500">Team: {p.teamName}</span>
              <Link
                to={`/projects/${p.id}/members`}
                onClick={() => setActiveProject(p.id)}
                className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <UsersRound className="h-3.5 w-3.5" />
                {t('nav.members')}
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
