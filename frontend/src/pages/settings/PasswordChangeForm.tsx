// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { usersApi } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';

const inputClass = 'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';
const KNOWN = new Set(['INVALID_CURRENT_PASSWORD', 'WEAK_PASSWORD', 'NOT_LOCAL_ACCOUNT', 'ACCOUNT_LOCKED', 'RATE_LIMITED']);

/** Self-service password change for a LOCAL account (Settings → Account). */
export default function PasswordChangeForm() {
  const { t } = useTranslation(['settings']);
  const checkAuth = useAuthStore((s) => s.checkAuth);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: () => usersApi.changeMyPassword(current, next),
    onSuccess: async () => {
      setCurrent(''); setNext(''); setConfirm(''); setError(null);
      toast.success(t('settings:account.passwordChanged'));
      await checkAuth(); // clears mustChangePassword in the store
    },
    onError: (err: { response?: { status?: number; data?: { code?: string; error?: string } } }) => {
      setCurrent('');
      const code = err.response?.status === 429 ? 'RATE_LIMITED' : err.response?.data?.code ?? '';
      setError(KNOWN.has(code) ? t(`settings:account.errors.${code}`) : t('settings:account.errors.generic'));
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (change.isPending) return;
    if (next !== confirm) { setError(t('settings:account.passwordMismatch')); return; }
    setError(null);
    change.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4 max-w-md" aria-label={t('settings:account.changePassword')}>
      <p className="text-xs text-content-muted">{t('settings:account.passwordHint')}</p>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div>
        <label htmlFor="pw-current" className="block text-xs text-content-secondary mb-1">{t('settings:account.currentPassword')}</label>
        <input id="pw-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" className={inputClass} />
      </div>
      <div>
        <label htmlFor="pw-new" className="block text-xs text-content-secondary mb-1">{t('settings:account.newPassword')}</label>
        <input id="pw-new" type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={12} autoComplete="new-password" className={inputClass} />
      </div>
      <div>
        <label htmlFor="pw-confirm" className="block text-xs text-content-secondary mb-1">{t('settings:account.confirmPassword')}</label>
        <input id="pw-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={12} autoComplete="new-password" className={inputClass} />
      </div>
      <button type="submit" disabled={change.isPending} className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50">
        {change.isPending ? t('common:saving') : t('settings:account.changePassword')}
      </button>
    </form>
  );
}
