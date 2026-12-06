import { ShieldCheck } from 'lucide-react';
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
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { mfaStep, fetchMe, logout } = useAuthStore();

  const [enrollData, setEnrollData] = useState<EnrollResponse | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isEnroll = mfaStep === 'ENROLL_REQUIRED';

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
      navigate('/projects', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-semibold">
            {isEnroll ? t('auth.mfaEnrollTitle') : t('auth.mfaVerifyTitle')}
          </h1>
        </div>

        {isEnroll && enrollData && (
          <div className="mb-5 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-xs dark:border-indigo-900/50 dark:bg-indigo-950/30">
            <div>
              <div className="font-semibold text-indigo-900 dark:text-indigo-200">
                TOTP Setup Key (Authenticator App):
              </div>
              <code className="mt-1 block break-all rounded bg-white px-2 py-1 font-mono text-sm dark:bg-slate-950">
                {enrollData.secretBase32}
              </code>
            </div>
            <div>
              <div className="font-semibold text-indigo-900 dark:text-indigo-200">
                {t('auth.recoveryCodesNotice')}
              </div>
              <div
                data-testid="mfa-recovery-codes-list"
                className="mt-1 grid grid-cols-2 gap-1.5 font-mono"
              >
                {enrollData.recoveryCodes.map((rc) => (
                  <span key={rc} className="rounded bg-white px-2 py-1 text-center dark:bg-slate-950">
                    {rc}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">{t('auth.mfaCodeLabel')}</label>
            <input
              data-testid="mfa-code-input"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-center font-mono text-lg tracking-widest dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex gap-2">
            <button
              data-testid="mfa-submit-button"
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {isEnroll ? t('auth.mfaConfirmBtn') : t('auth.mfaVerifyBtn')}
            </button>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
            >
              {t('app.logout')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
