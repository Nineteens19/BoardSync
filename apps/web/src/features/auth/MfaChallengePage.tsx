import { AlertCircle, Check, Copy, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  BlurFade,
  BorderBeam,
  DotPattern,
  GridPattern,
  ShimmerButton,
} from '../../components/magicui/index.js';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';

interface EnrollResponse {
  secretBase32: string;
  otpauthUrl: string;
  recoveryCodes: string[];
}

export function MfaChallengePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { mfaStep, fetchMe, logout } = useAuthStore();

  const [enrollData, setEnrollData] = useState<EnrollResponse | null>(null);
  const [code, setCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isEnroll = mfaStep === 'ENROLL_REQUIRED';
  const isThai = i18n.language === 'th';

  useEffect(() => {
    if (!isEnroll) return;
    void apiRequest<EnrollResponse>('/api/v1/auth/mfa/enroll', { method: 'POST' })
      .then(setEnrollData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to initialize MFA'));
  }, [isEnroll]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest(isEnroll ? '/api/v1/auth/mfa/confirm' : '/api/v1/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      await fetchMe();
      navigate('/my-work', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  function copyText(text: string, which: 'secret' | 'codes') {
    void navigator.clipboard?.writeText(text).then(() => {
      if (which === 'secret') {
        setCopiedSecret(true);
        setTimeout(() => setCopiedSecret(false), 2000);
      } else {
        setCopiedCodes(true);
        setTimeout(() => setCopiedCodes(false), 2000);
      }
    });
  }

  return (
    <div className="grid min-h-screen bg-zinc-50 text-zinc-950 lg:grid-cols-12 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Left Architectural Panel */}
      <aside className="relative hidden overflow-hidden border-r border-cerulean-900/40 bg-gradient-to-br from-[#050919] via-[#0a1d44] to-[#150f2e] text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-cerulean-500/20 blur-3xl"
        />
        <GridPattern
          width={42}
          height={42}
          className="[mask-image:radial-gradient(520px_circle_at_30%_45%,white,transparent)] stroke-cerulean-400/20 fill-cerulean-400/10"
        />

        <div className="relative z-10 flex items-center gap-3 px-10 pt-10">
          <img
            src={`${import.meta.env.BASE_URL}boardsync-logo.png`}
            alt="BoardSync Logo"
            className="h-10 w-10 rounded-xl shadow-lg ring-1 ring-white/20"
          />
          <div>
            <div className="text-base font-bold tracking-[-0.02em] text-white">BoardSync</div>
            <div className="text-[11px] font-medium text-cerulean-200/80">
              Two-Factor Verification
            </div>
          </div>
        </div>

        <BlurFade delay={80} className="relative z-10 space-y-4 px-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cerulean-400/35 bg-cerulean-500/15 text-cerulean-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h2 className="text-2xl font-bold leading-snug tracking-[-0.025em] text-white">
            {isThai
              ? 'ยืนยันตัวตนสองชั้นเพื่อปกป้องข้อมูลทีมของคุณ'
              : 'Verify your identity to protect your team workspace.'}
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            {isThai
              ? 'ใช้แอป Google Authenticator, 1Password หรือ Authy เพื่อสร้างรหัส 6 หลักแบบใช้ครั้งเดียว'
              : 'Use Google Authenticator, 1Password, or Authy to generate your one-time 6-digit verification code.'}
          </p>
        </BlurFade>

        <div className="relative z-10 border-t border-white/10 px-10 py-5 text-[11px] text-slate-400">
          RFC 6238 TOTP • AES-256-GCM Encrypted Secrets
        </div>
      </aside>

      {/* Right MFA Challenge Panel */}
      <main className="relative flex flex-col items-center justify-center overflow-hidden px-6 py-10 sm:px-12 lg:col-span-7">
        <DotPattern
          width={20}
          height={20}
          cr={1}
          className="[mask-image:radial-gradient(460px_circle_at_center,white,transparent)] opacity-75"
        />
        <BlurFade delay={60} className="relative z-10 w-full max-w-[460px]">
          <div className="relative overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/95 p-7 shadow-[0_2px_6px_rgba(15,23,42,0.04),0_20px_48px_-24px_rgba(0,114,206,0.18)] backdrop-blur-xl sm:p-8 dark:border-zinc-800 dark:bg-zinc-900/95">
            <BorderBeam size={160} duration={13} colorFrom="#38bdf8" colorTo="#0072ce" radius={16} />

            {/* 2-Step Progress Pill */}
            <div className="mb-6 flex items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Check className="h-3 w-3" />
                {isThai ? '1. รหัสผ่านถูกต้อง' : '1. Password Verified'}
              </span>
              <span className="text-zinc-300 dark:text-zinc-700">→</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-cerulean-600 px-2.5 py-1 text-white dark:bg-cerulean-600 dark:text-white">
                <KeyRound className="h-3 w-3" />
                {isThai ? '2. ยืนยัน TOTP MFA' : '2. TOTP Verification'}
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
              {isEnroll ? t('auth.mfaEnrollTitle') : t('auth.mfaVerifyTitle')}
            </h1>

            {isEnroll && enrollData && (
              <div className="mt-5 space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/90 p-4 text-xs dark:border-zinc-800 dark:bg-zinc-950/60">
                <div>
                  <div className="flex items-center justify-between font-semibold text-zinc-900 dark:text-zinc-200">
                    <span>TOTP Setup Key (Authenticator App)</span>
                    <button
                      type="button"
                      onClick={() => copyText(enrollData.secretBase32, 'secret')}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      {copiedSecret ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copiedSecret
                        ? isThai
                          ? 'คัดลอกแล้ว'
                          : 'Copied'
                        : isThai
                          ? 'คัดลอก Key'
                          : 'Copy Key'}
                    </button>
                  </div>
                  <code className="mt-1.5 block break-all rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold tracking-wider text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white">
                    {enrollData.secretBase32}
                  </code>
                </div>

                <div>
                  <div className="flex items-center justify-between font-semibold text-zinc-900 dark:text-zinc-200">
                    <span>{t('auth.recoveryCodesNotice')}</span>
                    <button
                      type="button"
                      onClick={() => copyText(enrollData.recoveryCodes.join('\n'), 'codes')}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      {copiedCodes ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copiedCodes
                        ? isThai
                          ? 'คัดลอกแล้ว'
                          : 'Copied'
                        : isThai
                          ? 'คัดลอกทั้งหมด'
                          : 'Copy All'}
                    </button>
                  </div>
                  <div
                    data-testid="mfa-recovery-codes-list"
                    className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-xs"
                  >
                    {enrollData.recoveryCodes.map((rc) => (
                      <span
                        key={rc}
                        className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-center font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                      >
                        {rc}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="mfa-code"
                  className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  {t('auth.mfaCodeLabel')}
                </label>
                <input
                  id="mfa-code"
                  data-testid="mfa-code-input"
                  type="text"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="000000"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-3 text-center font-mono text-xl font-bold tracking-[0.35em] text-zinc-950 transition focus:border-cerulean-600 focus:bg-white focus:ring-4 focus:ring-cerulean-600/15 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <ShimmerButton
                  data-testid="mfa-submit-button"
                  type="submit"
                  disabled={submitting}
                  className="flex-1 px-4 py-2.5 text-sm"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isEnroll ? t('auth.mfaConfirmBtn') : t('auth.mfaVerifyBtn')}
                </ShimmerButton>
                <button
                  type="button"
                  onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
                  className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {t('app.logout')}
                </button>
              </div>
            </form>
          </div>
        </BlurFade>
      </main>
    </div>
  );
}
