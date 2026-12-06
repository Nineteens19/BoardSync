import {
  AlertCircle,
  ArrowRight,
  CalendarRange,
  Eye,
  EyeOff,
  Kanban,
  Languages,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { useThemeStore } from '../../stores/theme.store.js';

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

  const isThai = i18n.language === 'th';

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
    <div className="grid min-h-screen bg-white text-slate-900 lg:grid-cols-12 dark:bg-slate-950 dark:text-slate-100">
      {/* Left Brand Showcase Panel (International Enterprise SaaS Split-Screen) */}
      <aside className="relative hidden overflow-hidden bg-slate-950 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
        {/* Crisp Architectural Glow Mesh & Subtle Kanban Grid Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-600/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-violet-600/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-500/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.2) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        {/* Top Brand Mark */}
        <div className="relative z-10 flex items-center gap-3 px-10 pt-10">
          <img
            src="/boardsync-logo.png"
            alt="BoardSync Logo"
            className="h-10 w-10 rounded-xl shadow-lg ring-1 ring-white/20"
          />
          <div>
            <div className="text-base font-bold tracking-tight text-white">BoardSync</div>
            <div className="text-[11px] font-medium text-indigo-200/80">
              Enterprise Agile Platform
            </div>
          </div>
        </div>

        {/* Center Value Proposition */}
        <div className="relative z-10 space-y-6 px-10">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-[11px] font-semibold text-indigo-200 backdrop-blur-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              {isThai ? 'ปลอดภัยระดับองค์กร • MFA & Custom RBAC' : 'Enterprise Security • MFA & Custom RBAC'}
            </span>
            <h2 className="text-3xl leading-tight font-bold tracking-tight text-white">
              {isThai
                ? 'วางแผน Sprint และบอร์ด 2 มิติ อย่างเป็นระบบในที่เดียว'
                : 'Sprint Planning & 2D Kanban, engineered for clarity.'}
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              {isThai
                ? 'ติดตามภาระงานข้ามโปรเจกต์แบบเรียลไทม์ จัดสมดุล Capacity ของทีม และคุมสิทธิ์การเข้าถึงระดับงานอย่างแม่นยำ'
                : 'Track cross-project workloads in real time, balance sprint capacity effortlessly, and enforce granular visibility controls.'}
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {[
              {
                icon: Kanban,
                title: isThai ? 'บอร์ด Kanban 2 มิติ + O(1) LexoRank' : '2D Kanban Board + O(1) LexoRank',
                desc: isThai
                  ? 'ลากวางข้ามคอลัมน์และ Swimlane พร้อมซิงค์เรียลไทม์'
                  : 'Smooth cross-column & swimlane reordering with live sync',
              },
              {
                icon: CalendarRange,
                title: isThai ? 'ตรวจจับงานซ้อนทับข้ามโปรเจกต์' : 'Cross-Project Overlap Detection',
                desc: isThai
                  ? 'แจ้งเตือนวันงานล้น Cap ส่วนตัว พร้อมปกป้องข้อมูลลับข้ามทีม'
                  : 'Automatic daily overload alerts with privacy-preserving team views',
              },
              {
                icon: ShieldCheck,
                title: isThai ? 'Custom Role Matrix & TOTP MFA' : 'Custom Role Matrix & TOTP MFA',
                desc: isThai
                  ? 'แยกขอบเขตการมองเห็น (Own / Team / All) ออกจากสิทธิ์การทำงาน'
                  : 'Decoupled visibility scopes and granular action permissions',
              },
            ].map((feat) => (
              <div
                key={feat.title}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3 backdrop-blur-xs"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300">
                  <feat.icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">{feat.title}</div>
                  <div className="text-[11px] text-slate-300/80">{feat.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Trust Strip */}
        <div className="relative z-10 flex items-center justify-between border-t border-white/10 px-10 py-6 text-[11px] text-slate-400">
          <span>Argon2id • TOTP MFA • TLS 1.3 • Audit Logs</span>
          <span className="font-mono text-slate-500">v1.1.0</span>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="relative flex flex-col justify-between px-6 py-8 sm:px-12 lg:col-span-7">
        {/* Top Utility Controls */}
        <div className="flex items-center justify-between lg:justify-end">
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src="/boardsync-logo.png"
              alt="BoardSync Logo"
              className="h-9 w-9 rounded-xl shadow-xs"
            />
            <span className="text-sm font-bold">BoardSync</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="topbar-language-toggle"
              onClick={() => void setLocale(isThai ? 'en' : 'th')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Languages className="h-3.5 w-3.5" />
              {i18n.language.toUpperCase()}
            </button>
            <button
              type="button"
              data-testid="topbar-theme-toggle"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Centered Login Card */}
        <div className="mx-auto w-full max-w-[400px] py-10">
          <div className="mb-8">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t('auth.loginTitle')}
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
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
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {t('auth.email')}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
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
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:bg-slate-900"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {t('auth.password')}
                </label>
                {capsLockOn && (
                  <span className="text-[11px] font-semibold text-amber-600">Caps Lock เปิดอยู่</span>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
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
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-10 text-sm text-slate-900 transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              data-testid="login-submit-button"
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 focus:ring-4 focus:ring-indigo-500/25 focus:outline-none disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('app.loading')}
                </>
              ) : (
                <>
                  {t('auth.signIn')}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* Enterprise Security Notice */}
          <div className="mt-7 rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            <div className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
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

        {/* Footer */}
        <div className="text-center text-[11px] text-slate-400">
          © {new Date().getFullYear()} BoardSync • Sprint Planning &amp; 2D Kanban
        </div>
      </main>
    </div>
  );
}
