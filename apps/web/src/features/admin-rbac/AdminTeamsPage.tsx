import { Building2, Plus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiRequest } from '../../lib/api-client.js';

interface TeamRow {
  id: string;
  name: string;
  description: string;
}

export function AdminTeamsPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<{ teams: TeamRow[] }>('/api/v1/teams');
    setTeams(res.teams);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/v1/teams', {
        method: 'POST',
        body: JSON.stringify({ name, description }),
      });
      setName('');
      setDescription('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create team.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('nav.adminTeams')}
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          {isTh
            ? 'สร้างและจัดกลุ่มทีมเจ้าของโปรเจกต์ภายในองค์กร'
            : 'Create and organize project owner teams across your organization.'}
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
      >
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 items-end gap-3.5 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isTh ? 'ชื่อทีม' : 'Team Name'}
            </label>
            <input
              type="text"
              required
              placeholder={isTh ? 'เช่น Web Platform, Mobile Squad' : 'e.g. Web Platform'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="md:col-span-6">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isTh ? 'รายละเอียดความรับผิดชอบ' : 'Description'}
            </label>
            <input
              type="text"
              placeholder={isTh ? 'ขอบเขตงานของทีมนี้ (ไม่บังคับ)' : 'Team scope (optional)'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('app.create')}
            </button>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {teams.map((tm) => (
          <div
            key={tm.id}
            className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                {tm.name}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {tm.description || (isTh ? 'ไม่มีคำอธิบายเพิ่มเติม' : 'No description')}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
