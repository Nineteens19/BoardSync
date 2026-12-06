import { Copy, Eye, EyeOff, KeyRound, Loader2, RefreshCw, UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { BlurFade, ShimmerButton } from '../../components/magicui/index.js';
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

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)]!;
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  for (let i = 0; i < 8; i += 1) {
    chars.push(pick(all));
  }
  return chars.sort(() => Math.random() - 0.5).join('');
}

export function AdminUsersPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showCreatePw, setShowCreatePw] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Admin Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPw, setShowResetPw] = useState(true);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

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

  const openResetModal = (u: AdminUserRow) => {
    setResetTarget(u);
    setResetPassword('');
    setShowResetPw(true);
    setResetError(null);
  };

  const handleResetPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget || !resetPassword) return;
    setResetError(null);
    setResetting(true);
    try {
      await apiRequest(`/api/v1/admin/users/${resetTarget.id}/password`, {
        method: 'PATCH',
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      toast.success(
        isTh ? 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' : 'Password updated',
        isTh
          ? `อัปเดตรหัสผ่านให้ ${resetTarget.displayName} (${resetTarget.email}) แล้ว`
          : `Updated password for ${resetTarget.displayName}`,
      );
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to reset password.';
      setResetError(msg);
      toast.error(isTh ? 'เปลี่ยนรหัสผ่านไม่สำเร็จ' : 'Password reset failed', msg);
    } finally {
      setResetting(false);
    }
  };

  const handleCopyPassword = async () => {
    if (!resetPassword) return;
    try {
      await navigator.clipboard.writeText(resetPassword);
      toast.info(isTh ? 'คัดลอกรหัสผ่านแล้ว' : 'Password copied');
    } catch {
      toast.warning(isTh ? 'ไม่สามารถคัดลอกอัตโนมัติได้' : 'Unable to copy automatically');
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <BlurFade delay={20}>
        <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
          {t('nav.adminUsers')}
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500">
          {isTh
            ? 'สร้างบัญชีพนักงานใหม่ เปลี่ยนรหัสผ่านให้ผู้ใช้ ตรวจสอบสถานะ MFA และเปิด/ปิดสิทธิ์การเข้าใช้งาน'
            : 'Provision employee accounts, reset user passwords, inspect MFA status, and manage access.'}
        </p>
      </BlurFade>

      <form
        onSubmit={handleCreate}
        className="surface-card space-y-4 rounded-2xl p-5"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
          <UserPlus className="h-4 w-4 text-zinc-900 dark:text-zinc-100" />
          {isTh ? 'เพิ่มผู้ใช้งานใหม่' : 'Add New User'}
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 items-end gap-3.5 md:grid-cols-12">
          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {isTh ? 'ชื่อที่แสดง (Display Name)' : 'Display Name'}
            </label>
            <input
              type="text"
              required
              placeholder={isTh ? 'เช่น สมชาย ใจดี' : 'e.g. Jane Doe'}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            />
          </div>

          <div className="md:col-span-4">
            <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {isTh ? 'อีเมล' : 'Email'}
            </label>
            <input
              type="email"
              required
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {isTh ? 'รหัสผ่านเริ่มต้น (8+ ตัวอักษร)' : 'Password (8+ chars)'}
            </label>
            <div className="relative">
              <input
                type={showCreatePw ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-3 pr-9 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              />
              <button
                type="button"
                onClick={() => setShowCreatePw((v) => !v)}
                aria-label={showCreatePw ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                {showCreatePw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="md:col-span-2">
            <ShimmerButton type="submit" className="h-10 w-full px-4 text-xs">
              {t('app.create')}
            </ShimmerButton>
          </div>
        </div>
      </form>

      <div className="surface-card overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
              <tr>
                <th className="px-5 py-3">{isTh ? 'ผู้ใช้งาน' : 'User'}</th>
                <th className="px-5 py-3">MFA</th>
                <th className="px-5 py-3">{isTh ? 'สถานะบัญชี' : 'Status'}</th>
                <th className="px-5 py-3 text-right">{isTh ? 'จัดการ' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                  <td className="px-5 py-3">
                    <div className="font-semibold text-zinc-950 dark:text-white">
                      {u.displayName}
                    </div>
                    <div className="text-[11px] text-zinc-500">{u.email}</div>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        u.mfaEnabled
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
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
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        u.isActive
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {u.isActive ? (isTh ? 'ใช้งานอยู่' : 'Active') : isTh ? 'ระงับแล้ว' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        data-testid="admin-user-reset-password-button"
                        type="button"
                        onClick={() => openResetModal(u)}
                        className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800 transition hover:border-cerulean-600 hover:bg-cerulean-50 hover:text-cerulean-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-cerulean-400 dark:hover:bg-cerulean-950/40 dark:hover:text-cerulean-300"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {isTh ? 'เปลี่ยนรหัสผ่าน' : 'Reset Password'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleActive(u)}
                        className="rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        {u.isActive
                          ? isTh
                            ? 'ระงับบัญชี'
                            : 'Deactivate'
                          : isTh
                            ? 'เปิดใช้งาน'
                            : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Centered Animated Admin Reset Password Modal */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !resetting) setResetTarget(null);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={(e) => void handleResetPasswordSubmit(e)}
            className="animate-modal-pop w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cerulean-600 text-white dark:bg-cerulean-600 dark:text-white">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
                    {isTh ? 'เปลี่ยนรหัสผ่านผู้ใช้งาน' : 'Reset User Password'}
                  </h2>
                  <p className="text-xs text-zinc-500">
                    {resetTarget.displayName} ({resetTarget.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetting}
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              {resetError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {resetError}
                </div>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                    {isTh ? 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)' : 'New Password (8+ chars)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setResetPassword(generateStrongPassword())}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-cerulean-600 hover:underline dark:text-cerulean-400"
                  >
                    <RefreshCw className="h-3 w-3" />
                    {isTh ? 'สุ่มรหัสผ่าน' : 'Generate'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      data-testid="admin-reset-password-input"
                      type={showResetPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder={isTh ? 'กรอกรหัสผ่านใหม่หรือกดสุ่ม...' : 'Enter new password...'}
                      autoFocus
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-3 pr-9 font-mono text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      {showResetPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!resetPassword}
                    onClick={() => void handleCopyPassword()}
                    title={isTh ? 'คัดลอกรหัสผ่าน' : 'Copy password'}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {isTh
                  ? 'หมายเหตุ: เพื่อความปลอดภัย ระบบจะยกเลิก Session เดิมของผู้ใช้คนนี้ทุกอุปกรณ์ เพื่อให้เข้าสู่ระบบใหม่ด้วยรหัสผ่านนี้ทันที'
                  : 'Note: Existing sessions for this user will be revoked so they sign in fresh with the new password.'}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-100 bg-zinc-50/80 px-6 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/80">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setResetTarget(null)}
                className="h-10 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                {t('app.cancel')}
              </button>
              <ShimmerButton
                data-testid="admin-reset-password-submit"
                type="submit"
                disabled={resetting || resetPassword.length < 8}
                className="h-10 px-5 text-xs"
              >
                {resetting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isTh ? 'บันทึกรหัสผ่านใหม่' : 'Update Password'}
              </ShimmerButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
