import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Unlink,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { BlurFade, ShimmerButton } from '../../components/magicui/index.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { toast } from '../../stores/toast.store.js';

export function SecuritySettingsPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, fetchMe } = useAuthStore();

  const [defaultDailyHours, setDefaultDailyHours] = useState(user?.defaultDailyHours ?? 8);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [unlinkingGoogle, setUnlinkingGoogle] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasPassword = user?.hasPassword !== false;
  const googleLinked = Boolean(user?.googleLinked);

  useEffect(() => {
    let active = true;
    void apiRequest<{ googleEnabled: boolean }>('/api/v1/auth/providers')
      .then((res) => {
        if (active) setGoogleEnabled(Boolean(res.googleEnabled));
      })
      .catch(() => {
        if (active) setGoogleEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const linked = searchParams.get('oauthLinked');
    const oauthErr = searchParams.get('oauthError');
    if (linked === '1') {
      void fetchMe();
      const msg = t('oauth.linkedSuccess');
      setNotice(msg);
      toast.success(msg);
      setSearchParams({}, { replace: true });
    } else if (oauthErr) {
      const msg = t(`oauth.errors.${oauthErr}`, { defaultValue: t('oauth.errors.generic') });
      setError(msg);
      toast.error(t('oauth.linkFailedTitle'), msg);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, fetchMe, t]);

  const handleUnlinkGoogle = async () => {
    setError(null);
    setNotice(null);
    setUnlinkingGoogle(true);
    try {
      await apiRequest('/api/v1/auth/google/link', { method: 'DELETE' });
      await fetchMe();
      const msg = t('oauth.unlinkedSuccess');
      setNotice(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t('oauth.errors.generic');
      setError(msg);
      toast.error(t('oauth.unlinkFailedTitle'), msg);
    } finally {
      setUnlinkingGoogle(false);
    }
  };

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
    if (newPassword !== confirmNewPassword) {
      const mismatchMsg = isTh
        ? 'รหัสผ่านใหม่และยืนยันรหัสผ่านไม่ตรงกัน'
        : 'New password and confirmation do not match.';
      setError(mismatchMsg);
      toast.error(isTh ? 'เปลี่ยนรหัสผ่านไม่สำเร็จ' : 'Password change failed', mismatchMsg);
      return;
    }

    setChangingPw(true);
    try {
      if (!hasPassword) {
        await apiRequest('/api/v1/auth/set-password', {
          method: 'POST',
          body: JSON.stringify({ newPassword }),
        });
        setNewPassword('');
        setConfirmNewPassword('');
        const okMsg = t('oauth.backupPasswordSetSuccess');
        setNotice(okMsg);
        toast.success(okMsg);
        await fetchMe();
      } else {
        await apiRequest('/api/v1/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        const okMsg = isTh
          ? 'เปลี่ยนรหัสผ่านสำเร็จ กรุณาเข้าสู่ระบบใหม่อีกครั้ง'
          : 'Password changed. Please sign in again.';
        setNotice(okMsg);
        toast.success(okMsg);
        await fetchMe();
      }
    } catch (err) {
      const rawMsg = err instanceof ApiError ? err.message : 'Password change failed.';
      const friendlyMsg =
        rawMsg === 'Current password is incorrect.' && isTh
          ? 'รหัสผ่านปัจจุบันไม่ถูกต้อง (ลองกดไอคอนรูปตาเพื่อตรวจดูว่าคีย์บอร์ดเป็นภาษาอังกฤษ/Caps Lock หรือไม่)'
          : rawMsg;
      setError(friendlyMsg);
      toast.error(isTh ? 'เปลี่ยนรหัสผ่านไม่สำเร็จ' : 'Password change failed', friendlyMsg);
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <BlurFade delay={20}>
        <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
          {t('nav.security')}
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500">
          {isTh
            ? 'ตั้งค่าขีดจำกัดชั่วโมงทำงานส่วนตัวสำหรับการแจ้งเตือนงานชนกัน และเปลี่ยนรหัสผ่านบัญชี'
            : 'Configure your personal daily workload cap and update account credentials.'}
        </p>
      </BlurFade>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <form
        onSubmit={handleSavePrefs}
        className="surface-card space-y-4 rounded-2xl p-5"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
          <Clock className="h-4 w-4 text-zinc-900 dark:text-zinc-100" />
          {isTh
            ? 'ขีดจำกัดชั่วโมงทำงานต่อวัน (Personal Capacity Cap)'
            : 'Personal Daily Capacity Cap (Overlap Alert)'}
        </div>
        <p className="text-xs text-zinc-500">
          {isTh
            ? 'ใช้คำนวณแจ้งเตือนในหน้า My Work เมื่อมีงานชนกันข้ามโปรเจกต์เกินจำนวนชั่วโมงที่ตั้งไว้'
            : 'Used by My Work Overlap Timeline to flag overloaded days across multiple projects.'}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {isTh ? 'ชั่วโมงทำงานปกติ (ชม./วัน)' : 'Default Daily Hours (h/day)'}
            </label>
            <input
              type="number"
              min={0.5}
              max={24}
              step={0.5}
              value={defaultDailyHours}
              onChange={(e) => setDefaultDailyHours(Number(e.target.value))}
              className="h-10 w-40 rounded-xl border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            />
          </div>
          <ShimmerButton type="submit" className="h-10 px-5 text-xs">
            {t('app.save')}
          </ShimmerButton>
        </div>
      </form>

      {/* Connected Google Account Card (US-36) */}
      <div className="surface-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
            <Link2 className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
            <span>{t('oauth.googleCardTitle')}</span>
          </div>
          {googleLinked ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t('oauth.connectedBadge')}
            </span>
          ) : (
            <span className="inline-flex rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
              {t('oauth.notConnectedBadge')}
            </span>
          )}
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('oauth.googleCardDesc')}</p>

        {googleLinked ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-800/40">
              <div>
                <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Google / Gmail
                </div>
                <div className="font-mono text-xs text-zinc-500">{user?.googleEmail}</div>
              </div>
              <button
                data-testid="security-google-unlink-btn"
                type="button"
                disabled={!hasPassword || unlinkingGoogle}
                onClick={() => void handleUnlinkGoogle()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                {unlinkingGoogle ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Unlink className="h-3.5 w-3.5" />
                )}
                <span>{t('oauth.unlinkGoogleBtn')}</span>
              </button>
            </div>

            {!hasPassword && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{t('oauth.setBackupPasswordWarning')}</span>
              </div>
            )}
          </div>
        ) : googleEnabled ? (
          <div>
            <a
              data-testid="security-google-link-btn"
              href={`${import.meta.env.BASE_URL}api/v1/auth/google/start?mode=link`}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 shadow-2xs transition hover:border-cerulean-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-cerulean-500/40 dark:hover:bg-zinc-800"
            >
              <Link2 className="h-3.5 w-3.5 text-cerulean-600 dark:text-cerulean-400" />
              <span>{t('oauth.linkGoogleBtn')}</span>
            </a>
          </div>
        ) : (
          <div className="text-xs text-zinc-400">{t('oauth.providerNotConfiguredHint')}</div>
        )}
      </div>

      <form
        onSubmit={handlePasswordChange}
        className="surface-card space-y-4 rounded-2xl p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
            <KeyRound className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
            {!hasPassword
              ? t('oauth.setBackupPasswordTitle')
              : isTh
                ? 'เปลี่ยนรหัสผ่าน'
                : 'Change Password'}
            {user?.email && (
              <span className="font-mono text-xs font-normal text-zinc-400">({user.email})</span>
            )}
          </div>
          {capsLockOn && (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              {isTh ? 'Caps Lock เปิดอยู่' : 'Caps Lock is ON'}
            </span>
          )}
        </div>

        <div className={`grid grid-cols-1 gap-3.5 ${hasPassword ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
          {hasPassword && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                {isTh ? 'รหัสผ่านปัจจุบัน' : 'Current Password'}
              </label>
              <div className="relative">
                <input
                  data-testid="security-current-password-input"
                  type={showCurrentPw ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-3 pr-10 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw((v) => !v)}
                  aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 transition hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {isTh ? 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)' : 'New Strong Password (8+ chars)'}
            </label>
            <div className="relative">
              <input
                data-testid="security-new-password-input"
                type={showNewPw ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="••••••••"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-3 pr-10 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              />
              <button
                type="button"
                onClick={() => setShowNewPw((v) => !v)}
                aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 transition hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {isTh ? 'ยืนยันรหัสผ่านใหม่' : 'Confirm New Password'}
            </label>
            <div className="relative">
              <input
                data-testid="security-confirm-password-input"
                type={showConfirmPw ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-3 pr-10 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPw((v) => !v)}
                aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 transition hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                {showConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        <ShimmerButton
          data-testid="security-save-password-btn"
          type="submit"
          disabled={changingPw}
          className="h-10 px-5 text-xs"
        >
          {changingPw && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {!hasPassword
            ? t('oauth.setBackupPasswordBtn')
            : isTh
              ? 'อัปเดตรหัสผ่าน'
              : 'Update Password'}
        </ShimmerButton>
      </form>
    </div>
  );
}
