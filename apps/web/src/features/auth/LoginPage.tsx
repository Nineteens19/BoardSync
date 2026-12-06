import {
  AlertCircle,
  ArrowRight,
  CalendarRange,
  Copy,
  Eye,
  EyeOff,
  Kanban,
  KeyRound,
  Languages,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  AnimatedShinyText,
  BlurFade,
  BorderBeam,
  DotPattern,
  GridPattern,
  MagicCard,
  ShimmerButton,
} from '../../components/magicui/index.js';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { useThemeStore } from '../../stores/theme.store.js';
import { toast } from '../../stores/toast.store.js';

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  const setLocale = useAuthStore((s) => s.setLocale);
  const { theme, toggleTheme } = useThemeStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Forgot Password / Admin Recovery Modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverMfaCode, setRecoverMfaCode] = useState('');
  const [recoverNewPassword, setRecoverNewPassword] = useState('');
  const [recoverConfirmPassword, setRecoverConfirmPassword] = useState('');
  const [showRecoverPw, setShowRecoverPw] = useState(false);
  const [recoverError, setRecoverError] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [showCliHelp, setShowCliHelp] = useState(false);

  const isThai = i18n.language === 'th';

  const openForgotModal = () => {
    setRecoverEmail(email);
    setRecoverMfaCode('');
    setRecoverNewPassword('');
    setRecoverConfirmPassword('');
    setRecoverError(null);
    setShowCliHelp(false);
    setShowForgotModal(true);
  };

  const handleRecoverSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setRecoverError(null);
    if (recoverNewPassword !== recoverConfirmPassword) {
      setRecoverError(
        isThai ? 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน' : 'New passwords do not match.',
      );
      return;
    }
    setRecovering(true);
    try {
      await apiRequest('/api/v1/auth/recover-password', {
        method: 'POST',
        body: JSON.stringify({
          email: recoverEmail.trim(),
          mfaCode: recoverMfaCode.trim(),
          newPassword: recoverNewPassword,
        }),
      });
      setEmail(recoverEmail.trim());
      setPassword('');
      setShowForgotModal(false);
      toast.success(
        isThai ? 'ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว' : 'Password reset successfully',
        isThai
          ? 'คุณสามารถเข้าสู่ระบบด้วยรหัสผ่านใหม่ได้ทันที'
          : 'You can now sign in with your new password.',
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to recover password.';
      setRecoverError(msg);
    } finally {
      setRecovering(false);
    }
  };

  const cliRecoveryCmd = `docker compose exec api node apps/api/dist/reset-admin-password.js ${
    recoverEmail.trim() || 'admin@boardsync.local'
  } 'NewStrongPass#2026' --reset-mfa`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const status = await login(email, password);
      if (status === 'AUTHENTICATED') {
        navigate('/my-work', { replace: true });
      } else {
        navigate('/mfa', { replace: true });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-zinc-50 text-zinc-950 lg:grid-cols-12 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Left Architectural Showcase Panel (Magic UI GridPattern + Bento Preview) */}
      <aside className="relative hidden overflow-hidden border-r border-zinc-800/80 bg-zinc-950 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
        <GridPattern
          width={42}
          height={42}
          className="[mask-image:radial-gradient(560px_circle_at_30%_35%,white,transparent)] stroke-zinc-700/35 fill-sky-400/10"
        />

        {/* Top Brand Mark */}
        <BlurFade delay={40} className="relative z-10 flex items-center justify-between px-10 pt-10">
          <div className="flex items-center gap-3">
            <img
              src="/boardsync-logo.png"
              alt="BoardSync Logo"
              className="h-10 w-10 rounded-xl shadow-lg ring-1 ring-white/15"
            />
            <div>
              <div className="text-base font-bold tracking-[-0.02em] text-white">BoardSync</div>
              <div className="text-[11px] font-medium text-zinc-400">
                Enterprise Agile Workspace
              </div>
            </div>
          </div>
          <span className="rounded-full border border-zinc-800 bg-zinc-900/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-400">
            v1.1.0
          </span>
        </BlurFade>

        {/* Center Editorial Value Proposition + Mini Bento Preview */}
        <div className="relative z-10 space-y-6 px-10">
          <BlurFade delay={90} className="space-y-3.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/80 px-3 py-1 backdrop-blur-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <AnimatedShinyText className="text-[11px] font-semibold text-zinc-200/90">
                {isThai
                  ? 'ปลอดภัยระดับองค์กร • TOTP MFA & Custom RBAC'
                  : 'Enterprise Security • TOTP MFA & Custom RBAC'}
              </AnimatedShinyText>
            </div>
            <h2 className="text-3xl leading-[1.18] font-bold tracking-[-0.03em] text-white">
              {isThai
                ? 'วางแผน Sprint และบอร์ด 2 มิติ อย่างเป็นระบบในที่เดียว'
                : 'Sprint Planning & 2D Kanban, engineered for clarity.'}
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-zinc-400">
              {isThai
                ? 'ติดตามภาระงานข้ามโปรเจกต์แบบเรียลไทม์ จัดสมดุล Capacity ของทีม และคุมสิทธิ์การเข้าถึงระดับงานอย่างแม่นยำ'
                : 'Track cross-project workloads in real time, balance sprint capacity effortlessly, and enforce granular visibility controls.'}
            </p>
          </BlurFade>

          {/* Compact Bento Feature Grid (MagicCard hover spotlight) */}
          <BlurFade delay={160} className="grid grid-cols-2 gap-3 pt-1">
            <MagicCard
              gradientColor="rgba(56, 189, 248, 0.14)"
              className="col-span-2 !rounded-xl !border-zinc-800/90 !bg-zinc-900/75 p-4 backdrop-blur-xs hover:!border-zinc-700"
            >
              <BorderBeam size={140} duration={12} colorFrom="#38bdf8" colorTo="#27272a" radius={12} />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-800 text-sky-400">
                    <Kanban className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {isThai ? '2D Kanban + O(1) LexoRank' : '2D Kanban + O(1) LexoRank'}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {isThai
                        ? 'ลากวางข้ามคอลัมน์และ Swimlane พร้อมซิงค์เรียลไทม์'
                        : 'Cross-column & swimlane drag-and-drop with live sync'}
                    </div>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  LIVE
                </span>
              </div>
              <div className="mt-3.5 grid grid-cols-3 gap-2">
                {[
                  { label: 'New', count: '04', bar: 'w-1/3 bg-zinc-500' },
                  { label: 'Active', count: '06', bar: 'w-3/4 bg-sky-400' },
                  { label: 'Done', count: '12', bar: 'w-full bg-emerald-400' },
                ].map((col) => (
                  <div
                    key={col.label}
                    className="rounded-lg border border-zinc-800/90 bg-zinc-950/70 px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between text-[10px] text-zinc-400">
                      <span>{col.label}</span>
                      <span className="font-mono font-semibold text-zinc-200">{col.count}</span>
                    </div>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div className={`h-full rounded-full ${col.bar}`} />
                    </div>
                  </div>
                ))}
              </div>
            </MagicCard>

            <MagicCard
              gradientColor="rgba(245, 158, 11, 0.14)"
              className="!rounded-xl !border-zinc-800/90 !bg-zinc-900/75 p-3.5 hover:!border-zinc-700"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-800 text-amber-400">
                <CalendarRange className="h-3.5 w-3.5" />
              </div>
              <div className="mt-2.5 text-xs font-semibold text-white">
                {isThai ? 'Overlap Radar' : 'Overlap Radar'}
              </div>
              <div className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                {isThai ? 'ตรวจจับวันงานล้นข้ามโปรเจกต์อัตโนมัติ' : 'Cross-project daily capacity alerts'}
              </div>
            </MagicCard>

            <MagicCard
              gradientColor="rgba(16, 185, 129, 0.14)"
              className="!rounded-xl !border-zinc-800/90 !bg-zinc-900/75 p-3.5 hover:!border-zinc-700"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-800 text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
              </div>
              <div className="mt-2.5 text-xs font-semibold text-white">
                {isThai ? 'Custom RBAC' : 'Custom RBAC'}
              </div>
              <div className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                {isThai ? 'แยกสิทธิ์ทำงานและขอบเขตการมองเห็น' : 'Decoupled action & visibility scopes'}
              </div>
            </MagicCard>
          </BlurFade>
        </div>

        {/* Bottom Trust Strip */}
        <div className="relative z-10 flex items-center justify-between border-t border-zinc-800/80 px-10 py-5 text-[11px] text-zinc-500">
          <span>Argon2id • TOTP MFA • TLS 1.3 • Audit Trail</span>
          <span className="font-mono text-zinc-600">BoardSync Core</span>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="relative flex flex-col justify-between overflow-hidden px-6 py-8 sm:px-12 lg:col-span-7">
        <DotPattern
          width={20}
          height={20}
          cr={1}
          className="[mask-image:radial-gradient(480px_circle_at_center,white,transparent)] opacity-75"
        />

        {/* Top Utility Controls */}
        <div className="relative z-10 flex items-center justify-between lg:justify-end">
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src="/boardsync-logo.png"
              alt="BoardSync Logo"
              className="h-9 w-9 rounded-xl shadow-xs"
            />
            <span className="text-sm font-bold tracking-tight">BoardSync</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="topbar-language-toggle"
              onClick={() => void setLocale(isThai ? 'en' : 'th')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white/90 px-3 py-1.5 text-xs font-semibold text-zinc-700 shadow-2xs backdrop-blur-xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Languages className="h-3.5 w-3.5" />
              {i18n.language.toUpperCase()}
            </button>
            <button
              type="button"
              data-testid="topbar-theme-toggle"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl border border-zinc-200/90 bg-white/90 p-1.5 text-zinc-700 shadow-2xs backdrop-blur-xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Centered Login Card with Magic UI BorderBeam */}
        <BlurFade delay={60} className="relative z-10 mx-auto w-full max-w-[420px] py-8">
          <div className="relative overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/95 p-7 shadow-[0_2px_6px_rgba(24,24,27,0.04),0_20px_48px_-24px_rgba(24,24,27,0.18)] backdrop-blur-xl sm:p-8 dark:border-zinc-800 dark:bg-zinc-900/95">
            <BorderBeam size={170} duration={14} colorFrom="#0ea5e9" colorTo="#71717a" radius={16} />

            <div className="mb-7">
              <h1 className="text-2xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
                {t('auth.loginTitle')}
              </h1>
              <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                {t('auth.loginDesc')}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                data-testid="login-error-alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  {t('auth.email')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    id="login-email"
                    data-testid="login-email-input"
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50/80 py-2.5 pl-10 pr-3.5 text-sm text-zinc-950 transition placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:ring-4 focus:ring-zinc-900/10 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-zinc-400 dark:focus:ring-white/10"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    {t('auth.password')}
                  </label>
                  <div className="flex items-center gap-3">
                    {capsLockOn && (
                      <span className="text-[11px] font-semibold text-amber-600">
                        Caps Lock เปิดอยู่
                      </span>
                    )}
                    <button
                      data-testid="login-forgot-password-button"
                      type="button"
                      onClick={openForgotModal}
                      className="text-xs font-semibold text-zinc-600 transition hover:text-zinc-950 hover:underline dark:text-zinc-400 dark:hover:text-white"
                    >
                      {isThai ? 'ลืมรหัสผ่าน?' : 'Forgot password?'}
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    id="login-password"
                    data-testid="login-password-input"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="current-password"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50/80 py-2.5 pl-10 pr-10 text-sm text-zinc-950 transition placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:ring-4 focus:ring-zinc-900/10 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-zinc-400 dark:focus:ring-white/10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 transition hover:text-zinc-700 dark:hover:text-zinc-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <ShimmerButton
                data-testid="login-submit-button"
                type="submit"
                disabled={submitting}
                className="w-full px-4 py-2.5 text-sm"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('app.loading')}
                  </>
                ) : (
                  <>
                    {t('auth.signIn')}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </ShimmerButton>
            </form>

            {/* Enterprise Security Notice */}
            <div className="mt-6 rounded-xl border border-zinc-200/80 bg-zinc-50/80 px-4 py-3 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
              <div className="flex items-center gap-2 font-semibold text-zinc-800 dark:text-zinc-200">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                {isThai ? 'การเข้าสู่ระบบที่ปลอดภัย' : 'Protected Workspace Access'}
              </div>
              <p className="mt-1 leading-relaxed">
                {isThai
                  ? 'บัญชีผู้ใช้ได้รับการจัดการโดยผู้ดูแลระบบองค์กร และรองรับการยืนยันตัวตนสองชั้น (TOTP MFA) เพื่อความปลอดภัยสูงสุด'
                  : 'Workspace accounts are provisioned by your organization administrator with Two-Factor Authentication (TOTP MFA) protection.'}
              </p>
            </div>
          </div>
        </BlurFade>

        {/* Footer */}
        <div className="relative z-10 text-center text-[11px] text-zinc-400">
          © {new Date().getFullYear()} BoardSync • Sprint Planning &amp; 2D Kanban
        </div>
      </main>

      {/* Centered Animated Forgot Password / Admin Recovery Modal */}
      {showForgotModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !recovering) setShowForgotModal(false);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-pop max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {isThai ? 'กู้คืนรหัสผ่าน (Forgot Password)' : 'Recover Password'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isThai
                      ? 'สำหรับ Admin หรือผู้ใช้ที่เปิด TOTP MFA — ยืนยันตัวตนด้วย Authenticator / Recovery Code'
                      : 'Verify identity with your TOTP Authenticator or one-time Recovery Code.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={recovering}
                onClick={() => setShowForgotModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleRecoverSubmit(e)} className="space-y-4 px-6 py-5">
              {recoverError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{recoverError}</span>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t('auth.email')}
                </label>
                <input
                  data-testid="recover-email-input"
                  type="email"
                  required
                  value={recoverEmail}
                  onChange={(e) => setRecoverEmail(e.target.value)}
                  placeholder="admin@boardsync.local"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-sm focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isThai
                    ? 'รหัสยืนยัน 6 หลักจาก Authenticator App หรือ Recovery Code'
                    : '6-digit Authenticator Code or Recovery Code'}
                </label>
                <input
                  data-testid="recover-mfa-input"
                  type="text"
                  required
                  minLength={6}
                  value={recoverMfaCode}
                  onChange={(e) => setRecoverMfaCode(e.target.value)}
                  placeholder={isThai ? 'เช่น 123456 หรือ ABCD-EFGH' : 'e.g. 123456 or ABCD-EFGH'}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {isThai ? 'รหัสผ่านใหม่ (8+ ตัวอักษร)' : 'New Password (8+ chars)'}
                  </label>
                  <div className="relative">
                    <input
                      data-testid="recover-new-password-input"
                      type={showRecoverPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={recoverNewPassword}
                      onChange={(e) => setRecoverNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-3.5 pr-10 text-sm focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRecoverPw((v) => !v)}
                      aria-label={showRecoverPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showRecoverPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {isThai ? 'ยืนยันรหัสผ่านใหม่' : 'Confirm New Password'}
                  </label>
                  <div className="relative">
                    <input
                      data-testid="recover-confirm-password-input"
                      type={showRecoverPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={recoverConfirmPassword}
                      onChange={(e) => setRecoverConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-3.5 pr-10 text-sm focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRecoverPw((v) => !v)}
                      aria-label={showRecoverPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showRecoverPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={recovering}
                  onClick={() => setShowForgotModal(false)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {t('app.cancel')}
                </button>
                <button
                  data-testid="recover-submit-button"
                  type="submit"
                  disabled={recovering}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  {recovering && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isThai ? 'ตั้งรหัสผ่านใหม่' : 'Reset Password'}
                </button>
              </div>
            </form>

            {/* Fallback Info for Regular Users & Emergency Server CLI Recovery */}
            <div className="border-t border-slate-200 bg-slate-50/80 px-6 py-4 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-slate-600 dark:text-slate-300">
                <strong>{isThai ? 'สำหรับพนักงานทั่วไป:' : 'For team members:'}</strong>{' '}
                {isThai
                  ? 'หากยังไม่ได้เปิด MFA สามารถแจ้งผู้ดูแลระบบ (Admin) เพื่อเปลี่ยนรหัสผ่านให้ได้ทันทีที่เมนู "จัดการผู้ใช้"'
                  : 'If MFA is not enabled on your account, ask your Admin to reset your password in User Management.'}
              </p>

              <button
                type="button"
                onClick={() => setShowCliHelp((v) => !v)}
                className="mt-2.5 inline-flex items-center gap-1.5 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <Terminal className="h-3.5 w-3.5" />
                {isThai
                  ? showCliHelp
                    ? 'ซ่อนวิธีกู้คืนฉุกเฉินผ่าน Server CLI'
                    : 'กรณีฉุกเฉิน: Admin ทำหายทั้งรหัสผ่านและมือถือ MFA?'
                  : 'Emergency: Admin lost both password and MFA device?'}
              </button>

              {showCliHelp && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200 bg-slate-900 p-3 text-slate-100 dark:border-slate-700">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      {isThai
                        ? 'รันคำสั่งนี้บนเครื่อง Server (Docker) เพื่อรีเซ็ตรหัสผ่านและปลดล็อก MFA ฉุกเฉิน:'
                        : 'Run this command on your Docker host to reset Admin password & MFA:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(cliRecoveryCmd);
                        toast.info(isThai ? 'คัดลอกคำสั่ง CLI แล้ว' : 'CLI command copied');
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-indigo-300 hover:bg-slate-700"
                    >
                      <Copy className="h-3 w-3" />
                      Copy
                    </button>
                  </div>
                  <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] text-emerald-300">
                    {cliRecoveryCmd}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
