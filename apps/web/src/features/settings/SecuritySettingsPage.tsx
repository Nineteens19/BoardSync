import { Clock, KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { toast } from '../../stores/toast.store.js';

export function SecuritySettingsPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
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
      const okMsg = isTh ? 'บันทึกการตั้งค่าชั่วโมงทำงานต่อวันเรียบร้อยแล้ว' : 'Preferences saved.';
      setNotice(okMsg);
      toast.success(okMsg);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to save preferences.';
      setError(msg);
      toast.error(isTh ? 'บันทึกไม่สำเร็จ' : 'Save failed', msg);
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
      const okMsg = isTh
        ? 'เปลี่ยนรหัสผ่านสำเร็จ กรุณาเข้าสู่ระบบใหม่อีกครั้ง'
        : 'Password changed. Please sign in again.';
      setNotice(okMsg);
      toast.success(okMsg);
      await fetchMe();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Password change failed.';
      setError(msg);
      toast.error(isTh ? 'เปลี่ยนรหัสผ่านไม่สำเร็จ' : 'Password change failed', msg);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('nav.security')}
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          {isTh
            ? 'ตั้งค่าขีดจำกัดชั่วโมงทำงานส่วนตัวสำหรับการแจ้งเตือนงานชนกัน และเปลี่ยนรหัสผ่านบัญชี'
            : 'Configure your personal daily workload cap and update account credentials.'}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <form
        onSubmit={handleSavePrefs}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Clock className="h-4 w-4 text-indigo-600" />
          {isTh
            ? 'ขีดจำกัดชั่วโมงทำงานต่อวัน (Personal Capacity Cap)'
            : 'Personal Daily Capacity Cap (Overlap Alert)'}
        </div>
        <p className="text-xs text-slate-500">
          {isTh
            ? 'ใช้คำนวณแจ้งเตือนในหน้า My Work เมื่อมีงานชนกันข้ามโปรเจกต์เกินจำนวนชั่วโมงที่ตั้งไว้'
            : 'Used by My Work Overlap Timeline to flag overloaded days across multiple projects.'}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isTh ? 'ชั่วโมงทำงานปกติ (ชม./วัน)' : 'Default Daily Hours (h/day)'}
            </label>
            <input
              type="number"
              min={0.5}
              max={24}
              step={0.5}
              value={defaultDailyHours}
              onChange={(e) => setDefaultDailyHours(Number(e.target.value))}
              className="h-10 w-40 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-sm focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <button
            type="submit"
            className="h-10 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
          >
            {t('app.save')}
          </button>
        </div>
      </form>

      <form
        onSubmit={handlePasswordChange}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <KeyRound className="h-4 w-4 text-indigo-600" />
          {isTh ? 'เปลี่ยนรหัสผ่าน' : 'Change Password'}
        </div>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isTh ? 'รหัสผ่านปัจจุบัน' : 'Current Password'}
            </label>
            <input
              type="password"
              required
              placeholder="••••••••"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isTh ? 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)' : 'New Strong Password (8+ chars)'}
            </label>
            <input
              type="password"
              required
              minLength={8}
              placeholder="••••••••"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>
        <button
          type="submit"
          className="h-10 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
        >
          {isTh ? 'อัปเดตรหัสผ่าน' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}
