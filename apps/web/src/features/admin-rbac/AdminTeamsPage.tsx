import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../lib/api-client.js';

interface TeamRow {
  id: string;
  name: string;
  description: string;
}

export function AdminTeamsPage() {
  const { t } = useTranslation();
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const load = useCallback(async () => {
    const res = await apiRequest<{ teams: TeamRow[] }>('/api/v1/teams');
    setTeams(res.teams);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/v1/teams', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    });
    setName('');
    setDescription('');
    await load();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-xl font-semibold">{t('nav.adminTeams')}</h1>

      <form
        onSubmit={handleCreate}
        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-3 dark:border-slate-800 dark:bg-slate-900"
      >
        <input
          type="text"
          required
          placeholder="Team Name (e.g. Web Platform)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        />
        <input
          type="text"
          placeholder="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        />
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          {t('app.create')}
        </button>
      </form>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {teams.map((tm) => (
          <div
            key={tm.id}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="font-semibold">{tm.name}</div>
            <div className="mt-1 text-xs text-slate-500">{tm.description}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
