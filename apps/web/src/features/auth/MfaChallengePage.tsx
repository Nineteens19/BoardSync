import { AlertCircle, Check, Copy, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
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
    <div className="grid min-h-screen bg-white text-slate-900 lg:grid-cols-12 dark:bg-slate-950 dark:text-slate-100">
      {/* Left Brand Panel */}
      <aside className="relative hidden overflow-hidden bg-slate-950 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-600/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl"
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

        <div className="relative z-10 flex items-center gap-3 px-10 pt-10">
          <img
            src="/boardsync-logo.png"
            alt="BoardSync Logo"
            className="h-10 w-10 rounded-xl shadow-lg ring-1 ring-white/20"
          />
          <div>
            <div className="text-base font-bold tracking-tight text-white">BoardSync</div>
            <div className="text-[11px] font-medium text-indigo-200/80">
              Two-Factor Verification
            </div>
          </div>
        </div>

        <div className="relative z-10 space-y-4 px-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h2 className="text-2xl font-bold leading-snug text-white">
            {isThai
              ? 'ยืนยันตัวตนสองชั้นเพื่อปกป้องข้อมูลทีมของคุณ'
              : 'Verify your identity to protect your team workspace.'}
          </h2>
          <p className="text-sm text-slate-300">
            {isThai
              ? 'ใช้แอป Google Authenticator, 1Password หรือ Authy เพื่อสร้างรหัส 6 หลักแบบใช้ครั้งเดียว'
              : 'Use Google Authenticator, 1Password, or Authy to generate your one-time 6-digit verification code.'}
          </p>
        </div>

        <div className="relative z-10 border-t border-white/10 px-10 py-6 text-[11px] text-slate-400">
          RFC 6238 TOTP • AES-256-GCM Encrypted Secrets
        </div>
      </aside>

      {/* Right MFA Challenge Panel */}
      <main className="flex flex-col items-center justify-center px-6 py-10 sm:px-12 lg:col-span-7">
        <div className="w-full max-w-[460px]">
          {/* 2-Step Progress Pill */}
          <div className="mb-6 flex items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Check className="h-3 w-3" />
              {isThai ? '1. รหัสผ่านถูกต้อง' : '1. Password Verified'}
            </span>
            <span className="text-slate-300">→</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              <KeyRound className="h-3 w-3" />
              {isThai ? '2. ยืนยัน TOTP MFA' : '2. TOTP Verification'}
            </span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isEnroll ? t('auth.mfaEnrollTitle') : t('auth.mfaVerifyTitle')}
          </h1>

          {isEnroll && enrollData && (
            <div className="mt-5 space-y-4 rounded-2xl border border-indigo-200/70 bg-indigo-50/60 p-4 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/30">
              <div>
                <div className="flex items-center justify-between font-semibold text-indigo-950 dark:text-indigo-200">
                  <span>TOTP Setup Key (Authenticator App)</span>
                  <button
                    type="button"
                    onClick={() => copyText(enrollData.secretBase32, 'secret')}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-indigo-700 shadow-2xs hover:bg-indigo-50 dark:bg-slate-900 dark:text-indigo-300"
                  >
                    {copiedSecret ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedSecret ? 'คัดลอกแล้ว' : 'คัดลอก Key'}
                  </button>
                </div>
                <code className="mt-1.5 block break-all rounded-lg border border-indigo-100 bg-white px-3 py-2 font-mono text-sm font-semibold tracking-wider text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white">
                  {enrollData.secretBase32}
                </code>
              </div>

              <div>
                <div className="flex items-center justify-between font-semibold text-indigo-950 dark:text-indigo-200">
                  <span>{t('auth.recoveryCodesNotice')}</span>
                  <button
                    type="button"
                    onClick={() => copyText(enrollData.recoveryCodes.join('\n'), 'codes')}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-indigo-700 shadow-2xs hover:bg-indigo-50 dark:bg-slate-900 dark:text-indigo-300"
                  >
                    {copiedCodes ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedCodes ? 'คัดลอกแล้ว' : 'คัดลอกทั้งหมด'}
                  </button>
                </div>
                <div
                  data-testid="mfa-recovery-codes-list"
                  className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-xs"
                >
                  {enrollData.recoveryCodes.map((rc) => (
                    <span
                      key={rc}
                      className="rounded-lg border border-indigo-100 bg-white px-2.5 py-1.5 text-center font-semibold dark:border-slate-800 dark:bg-slate-950"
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
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 text-center font-mono text-xl font-bold tracking-[0.35em] text-slate-900 transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                data-testid="mfa-submit-button"
                type="submit"
                disabled={submitting}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEnroll ? t('auth.mfaConfirmBtn') : t('auth.mfaVerifyBtn')}
              </button>
              <button
                type="button"
                onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {t('app.logout')}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
