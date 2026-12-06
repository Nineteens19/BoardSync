import { UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { toast } from '../../stores/toast.store.js';

interface AdminUserRow {
  id: string;
  email: string;
  displayName: string;
  locale: string;
  defaultDailyHours: number;
  isActive: boolean;
  mfaEnabled: boolean;
}

export function AdminUsersPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<{ users: AdminUserRow[] }>('/api/v1/admin/users');
    setUsers(res.users);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({ email, displayName, password }),
      });
      const createdName = displayName;
      setEmail('');
      setDisplayName('');
      setPassword('');
      toast.success(
        isTh ? 'สร้างบัญชีผู้ใช้งานเรียบร้อยแล้ว' : 'User created successfully',
        createdName,
      );
      await load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to create user.';
      setError(msg);
      toast.error(isTh ? 'สร้างผู้ใช้งานไม่สำเร็จ' : 'Failed to create user', msg);
    }
  };

  const toggleActive = async (u: AdminUserRow) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      toast.success(
        !u.isActive
          ? isTh
            ? 'เปิดใช้งานบัญชีเรียบร้อยแล้ว'
            : 'User activated'
          : isTh
            ? 'ระงับบัญชีผู้ใช้งานเรียบร้อยแล้ว'
            : 'User deactivated',
        u.displayName,
      );
      await load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update status.';
      setError(msg);
      toast.error(isTh ? 'เปลี่ยนสถานะไม่สำเร็จ' : 'Failed to update status', msg);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('nav.adminUsers')}
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          {isTh
            ? 'สร้างบัญชีพนักงานใหม่ ตรวจสอบสถานะ MFA และเปิด/ปิดสิทธิ์การเข้าใช้งานระบบ'
            : 'Provision employee accounts, inspect MFA enrollment, and manage active status.'}
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
          <UserPlus className="h-4 w-4 text-indigo-600" />
          {isTh ? 'เพิ่มผู้ใช้งานใหม่' : 'Add New User'}
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 items-end gap-3.5 md:grid-cols-12">
          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isTh ? 'ชื่อที่แสดง (Display Name)' : 'Display Name'}
            </label>
            <input
              type="text"
              required
              placeholder={isTh ? 'เช่น สมชาย ใจดี' : 'e.g. Jane Doe'}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="md:col-span-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isTh ? 'อีเมล' : 'Email'}
            </label>
            <input
              type="email"
              required
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isTh ? 'รหัสผ่านเริ่มต้น (8+ ตัวอักษร)' : 'Password (8+ chars)'}
            </label>
            <input
              type="password"
              required
              minLength={8}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="h-10 w-full rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
            >
              {t('app.create')}
            </button>
          </div>
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
              <tr>
                <th className="px-5 py-3">{isTh ? 'ผู้ใช้งาน' : 'User'}</th>
                <th className="px-5 py-3">MFA</th>
                <th className="px-5 py-3">{isTh ? 'สถานะบัญชี' : 'Status'}</th>
                <th className="px-5 py-3 text-right">{isTh ? 'จัดการ' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="px-5 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {u.displayName}
                    </div>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        u.mfaEnabled
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {u.mfaEnabled
                        ? isTh
                          ? 'เปิดใช้งานแล้ว'
                          : 'Enabled'
                        : isTh
                          ? 'ยังไม่เปิด'
                          : 'Disabled'}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        u.isActive
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {u.isActive ? (isTh ? 'ใช้งานอยู่' : 'Active') : isTh ? 'ระงับแล้ว' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void toggleActive(u)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {u.isActive
                        ? isTh
                          ? 'ระงับบัญชี'
                          : 'Deactivate'
                        : isTh
                          ? 'เปิดใช้งาน'
                          : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
