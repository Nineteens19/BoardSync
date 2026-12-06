import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';

export function SecuritySettingsPage() {
  const { t } = useTranslation();
  const { user, fetchMe } = useAuthStore();

  const [defaultDailyHours, setDefaultDailyHours] = useState(user?.defaultDailyHours ?? 8);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSavePrefs = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/v1/auth/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ defaultDailyHours: Number(defaultDailyHours) }),
      });
      await fetchMe();
      setNotice('Preferences saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save preferences.');
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/v1/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Password changed. Please sign in again.');
      await fetchMe();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password change failed.');
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold">{t('nav.security')}</h1>

      {error && (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <form
        onSubmit={handleSavePrefs}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-sm font-semibold">Personal Daily Capacity Cap (Overlap Alert)</h2>
        <div>
          <label className="mb-1 block text-xs font-medium">Default Daily Hours (h/day)</label>
          <input
            type="number"
            min={0.5}
            max={24}
            step={0.5}
            value={defaultDailyHours}
            onChange={(e) => setDefaultDailyHours(Number(e.target.value))}
            className="w-40 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          {t('app.save')}
        </button>
      </form>

      <form
        onSubmit={handlePasswordChange}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-sm font-semibold">Change Password</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <input
            type="password"
            required
            placeholder="Current Password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="New Strong Password (8+ chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Update Password
        </button>
      </form>
    </div>
  );
}
