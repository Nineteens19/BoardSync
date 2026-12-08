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
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
  const [searchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const setLocale = useAuthStore((s) => s.setLocale);
  const { theme, toggleTheme } = useThemeStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);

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

  const oauthErrorCode = searchParams.get('oauthError');
  const oauthErrorMessage = oauthErrorCode
    ? t(`oauth.errors.${oauthErrorCode}`, {
        defaultValue: t('oauth.errors.generic'),
      })
    : null;
  const displayedError = error ?? oauthErrorMessage;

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
      {/* Left Architectural Showcase Panel (Retro-Futuristic Cosmic Cerulean + Violet Sky) */}
      <aside className="relative hidden overflow-hidden border-r border-cerulean-900/40 bg-gradient-to-br from-[#050919] via-[#0a1d44] to-[#150f2e] text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-cerulean-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-20 h-72 w-72 rounded-full bg-amber-400/12 blur-3xl"
        />
        <GridPattern
          width={42}
          height={42}
          className="[mask-image:radial-gradient(560px_circle_at_30%_35%,white,transparent)] stroke-cerulean-400/20 fill-cerulean-400/10"
        />

        {/* Top Brand Mark */}
        <BlurFade delay={40} className="relative z-10 flex items-center justify-between px-10 pt-10">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}boardsync-logo.png`}
              alt="BoardSync Logo"
              className="h-10 w-10 rounded-xl shadow-lg ring-1 ring-white/20"
            />
            <div>
              <div className="text-base font-bold tracking-[-0.02em] text-white">BoardSync</div>
              <div className="text-[11px] font-medium text-cerulean-200/80">
                Enterprise Agile Workspace
              </div>
            </div>
          </div>
          <span className="rounded-full border border-cerulean-400/25 bg-[#0b1533]/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-cerulean-200">
            v2.0.0
          </span>
        </BlurFade>

        {/* Center Editorial Value Proposition + Mini Bento Preview */}
        <div className="relative z-10 space-y-6 px-10">
          <BlurFade delay={90} className="space-y-3.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-cerulean-400/25 bg-[#0b1738]/80 px-3 py-1 backdrop-blur-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <AnimatedShinyText className="text-[11px] font-semibold !text-cerulean-100 dark:!via-white">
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
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              {isThai
                ? 'ติดตามภาระงานข้ามโปรเจกต์แบบเรียลไทม์ จัดสมดุล Capacity ของทีม และคุมสิทธิ์การเข้าถึงระดับงานอย่างแม่นยำ'
                : 'Track cross-project workloads in real time, balance sprint capacity effortlessly, and enforce granular visibility controls.'}
            </p>
          </BlurFade>

          {/* Compact Bento Feature Grid (MagicCard hover spotlight) */}
          <BlurFade delay={160} className="grid grid-cols-2 gap-3 pt-1">
            <MagicCard
              gradientColor="rgba(56, 189, 248, 0.14)"
              className="col-span-2 !rounded-xl !border-cerulean-300/20 !bg-[#0d1430]/80 p-4 backdrop-blur-xs hover:!border-cerulean-400/45"
            >
              <BorderBeam size={140} duration={12} colorFrom="#38bdf8" colorTo="#0072ce" radius={12} />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cerulean-400/30 bg-cerulean-500/20 text-cerulean-300">
                    <Kanban className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {isThai ? '2D Kanban + O(1) LexoRank' : '2D Kanban + O(1) LexoRank'}
                    </div>
                    <div className="text-[11px] text-slate-300/80">
                      {isThai
                        ? 'ลากวางข้ามคอลัมน์และ Swimlane พร้อมซิงค์เรียลไทม์'
                        : 'Cross-column & swimlane drag-and-drop with live sync'}
                    </div>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  LIVE
                </span>
              </div>
              <div className="mt-3.5 grid grid-cols-3 gap-2">
                {[
                  { label: 'New', count: '04', bar: 'w-1/3 bg-slate-400' },
                  { label: 'Active', count: '06', bar: 'w-3/4 bg-cerulean-400' },
                  { label: 'Done', count: '12', bar: 'w-full bg-emerald-400' },
                ].map((col) => (
                  <div
                    key={col.label}
                    className="rounded-lg border border-cerulean-400/15 bg-[#070b1d]/80 px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-300/80">
                      <span>{col.label}</span>
                      <span className="font-mono font-semibold text-white">{col.count}</span>
                    </div>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full rounded-full ${col.bar}`} />
                    </div>
                  </div>
                ))}
              </div>
            </MagicCard>

            <MagicCard
              gradientColor="rgba(245, 158, 11, 0.16)"
              className="!rounded-xl !border-cerulean-300/20 !bg-[#0d1430]/80 p-3.5 hover:!border-amber-400/40"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-500/15 text-amber-300">
                <CalendarRange className="h-3.5 w-3.5" />
              </div>
              <div className="mt-2.5 text-xs font-semibold text-white">
                {isThai ? 'Overlap Radar' : 'Overlap Radar'}
              </div>
              <div className="mt-0.5 text-[11px] leading-relaxed text-slate-300/80">
                {isThai ? 'ตรวจจับวันงานล้นข้ามโปรเจกต์อัตโนมัติ' : 'Cross-project daily capacity alerts'}
              </div>
            </MagicCard>

            <MagicCard
              gradientColor="rgba(56, 189, 248, 0.16)"
              className="!rounded-xl !border-cerulean-300/20 !bg-[#0d1430]/80 p-3.5 hover:!border-cerulean-400/40"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-cerulean-400/30 bg-cerulean-500/15 text-cerulean-300">
                <ShieldCheck className="h-3.5 w-3.5" />
              </div>
              <div className="mt-2.5 text-xs font-semibold text-white">
                {isThai ? 'Custom RBAC' : 'Custom RBAC'}
              </div>
              <div className="mt-0.5 text-[11px] leading-relaxed text-slate-300/80">
                {isThai ? 'แยกสิทธิ์ทำงานและขอบเขตการมองเห็น' : 'Decoupled action & visibility scopes'}
              </div>
            </MagicCard>
          </BlurFade>
        </div>

        {/* Bottom Trust Strip */}
        <div className="relative z-10 flex items-center justify-between border-t border-white/10 px-10 py-5 text-[11px] text-slate-400">
          <span>Argon2id • TOTP MFA • TLS 1.3 • Audit Trail</span>
          <span className="font-mono text-cerulean-300/75">BoardSync Core</span>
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
              src={`${import.meta.env.BASE_URL}boardsync-logo.png`}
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
          <div className="relative overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/95 p-7 shadow-[0_2px_6px_rgba(15,23,42,0.04),0_20px_48px_-24px_rgba(0,114,206,0.18)] backdrop-blur-xl sm:p-8 dark:border-zinc-800 dark:bg-zinc-900/95">
            <BorderBeam size={170} duration={14} colorFrom="#38bdf8" colorTo="#0072ce" radius={16} />

            <div className="mb-7">
              <h1 className="text-2xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
                {t('auth.loginTitle')}
              </h1>
              <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                {t('auth.loginDesc')}
              </p>
            </div>

            {displayedError && (
              <div
                role="alert"
                data-testid="login-error-alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{displayedError}</span>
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
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50/80 py-2.5 pl-10 pr-3.5 text-sm text-zinc-950 transition placeholder:text-zinc-400 focus:border-cerulean-600 focus:bg-white focus:ring-4 focus:ring-cerulean-600/15 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900 dark:focus:ring-cerulean-400/20"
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
                        {isThai ? 'Caps Lock เปิดอยู่' : 'Caps Lock is ON'}
                      </span>
                    )}
                    <button
                      data-testid="login-forgot-password-button"
                      type="button"
                      onClick={openForgotModal}
                      className="text-xs font-semibold text-cerulean-600 transition hover:text-cerulean-700 hover:underline dark:text-cerulean-400 dark:hover:text-cerulean-300"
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
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50/80 py-2.5 pl-10 pr-10 text-sm text-zinc-950 transition placeholder:text-zinc-400 focus:border-cerulean-600 focus:bg-white focus:ring-4 focus:ring-cerulean-600/15 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900 dark:focus:ring-cerulean-400/20"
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

            {googleEnabled && (
              <div className="mt-5">
                <div className="relative flex items-center justify-center">
                  <div className="w-full border-t border-zinc-200 dark:border-zinc-800" />
                  <span className="bg-white px-3 text-[11px] font-medium text-zinc-400 dark:bg-zinc-900">
                    {t('oauth.orContinueWith')}
                  </span>
                  <div className="w-full border-t border-zinc-200 dark:border-zinc-800" />
                </div>

                <a
                  data-testid="login-google-button"
                  href={`${import.meta.env.BASE_URL}api/v1/auth/google/start?mode=login`}
                  className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>{t('oauth.signInWithGoogle')}</span>
                </a>
              </div>
            )}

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
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-pop max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cerulean-600 text-white dark:bg-cerulean-600 dark:text-white">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                    {isThai ? 'กู้คืนรหัสผ่าน (Forgot Password)' : 'Recover Password'}
                  </h2>
                  <p className="text-xs text-zinc-500">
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
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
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
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  {t('auth.email')}
                </label>
                <input
                  data-testid="recover-email-input"
                  type="email"
                  required
                  value={recoverEmail}
                  onChange={(e) => setRecoverEmail(e.target.value)}
                  placeholder="admin@boardsync.local"
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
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
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 font-mono text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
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
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-3.5 pr-10 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRecoverPw((v) => !v)}
                      aria-label={showRecoverPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      {showRecoverPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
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
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-3.5 pr-10 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRecoverPw((v) => !v)}
                      aria-label={showRecoverPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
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
                  className="h-10 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  {t('app.cancel')}
                </button>
                <ShimmerButton
                  data-testid="recover-submit-button"
                  type="submit"
                  disabled={recovering}
                  className="h-10 px-5 text-xs"
                >
                  {recovering && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isThai ? 'ตั้งรหัสผ่านใหม่' : 'Reset Password'}
                </ShimmerButton>
              </div>
            </form>

            {/* Fallback Info for Regular Users & Emergency Server CLI Recovery */}
            <div className="border-t border-zinc-200 bg-zinc-50/80 px-6 py-4 text-xs dark:border-zinc-800 dark:bg-zinc-800/40">
              <p className="text-zinc-600 dark:text-zinc-300">
                <strong>{isThai ? 'สำหรับพนักงานทั่วไป:' : 'For team members:'}</strong>{' '}
                {isThai
                  ? 'หากยังไม่ได้เปิด MFA สามารถแจ้งผู้ดูแลระบบ (Admin) เพื่อเปลี่ยนรหัสผ่านให้ได้ทันทีที่เมนู "จัดการผู้ใช้"'
                  : 'If MFA is not enabled on your account, ask your Admin to reset your password in User Management.'}
              </p>

              <button
                type="button"
                onClick={() => setShowCliHelp((v) => !v)}
                className="mt-2.5 inline-flex items-center gap-1.5 font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
              >
                <Terminal className="h-3.5 w-3.5" />
                {isThai
                  ? showCliHelp
                    ? 'ซ่อนวิธีกู้คืนฉุกเฉินผ่าน Server CLI'
                    : 'กรณีฉุกเฉิน: Admin ทำหายทั้งรหัสผ่านและมือถือ MFA?'
                  : 'Emergency: Admin lost both password and MFA device?'}
              </button>

              {showCliHelp && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-zinc-100">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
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
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-zinc-800 px-2 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700"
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
